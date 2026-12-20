# shellcheck shell=bash
# Sourced by ./lab. Destroys every copy of something on purpose, restores it from the backup
# machine, and measures how long that took and how much was lost.

now_ms() { python3 -c 'import time; print(int(time.time() * 1000))'; }

# Two clocks, because only the first keeps counting while the Mac sleeps.
start_timer() { read -r WALL AWAKE < <(python3 -c 'import time; print(int(time.time() * 1000), int(time.monotonic() * 1000))'); }
stop_timer() { # sets ELAPSED, unless the Mac slept and the result means nothing
  local wall=$WALL awake=$AWAKE
  start_timer
  ELAPSED=$((AWAKE - awake))
  ((WALL - wall - ELAPSED < 2000)) || die "the Mac slept during the test, so there is no result; run it again"
}

# Runs SQL from stdin on the main copy of the login database.
sql() {
  on "${1:-cp1}" sudo /usr/local/bin/k3s kubectl --namespace=keycloak exec --stdin service/login-db-rw \
    --container=postgres -- psql --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 keycloak
}

# Reads all the output before judging it. "grep -q" would stop at the first good login, and cutting
# the test off like that counts as a failure.
login_works() {
  local output
  output=$(on cp1 sudo python3 - login "$LAB_VIP" 1 <"$ROOT/tests/probe_net.py") || return 1
  grep -q ' ok$' <<<"$output"
}

# Adds a row with the current time, over and over, and prints the time of each one that was saved.
write_rows() {
  local at
  while [[ -e $1 ]]; do
    at=$(now_ms)
    if sql cp1 <<<"insert into restore_test values ($at)" 2>/dev/null; then echo "$at"; fi
    sleep 0.2
  done
}

# PostgreSQL has sent changes to the backup machine since $1 (in ms).
backed_up_since() {
  [[ $(sql cp1 <<<"select coalesce(extract(epoch from last_archived_time) * 1000 > $1, false) from pg_stat_archiver") == t ]]
}

# A server that has just joined etcd only copies the data at first, and can't replace a lost one yet.
# Ask etcd itself, because Kubernetes' own view was restored from the backup and may be old.
votes_in_etcd() {
  local numbers
  numbers=$(on "$1" curl -s http://127.0.0.1:2381/metrics) || return 1
  grep -q '^etcd_server_has_leader 1$' <<<"$numbers" && grep -q '^etcd_server_is_learner 0$' <<<"$numbers"
}

destroy_database() { # every copy at once, without giving PostgreSQL a chance to finish anything
  local node pids='' pid
  for node in $CPS; do
    on "$node" sudo bash -s <<'EOF' &
# PostgreSQL is started again at once and may write new files, so repeat until nothing is left.
for _ in {1..50}; do
  pkill -KILL -x postgres
  rm -rf /var/lib/rancher/k3s/storage/pvc-*_keycloak_login-db-* 2>/dev/null && exit
done
exit 1
EOF
    pids="$pids $!"
  done
  for pid in $pids; do wait "$pid" || die "could not destroy a copy of the database"; done
}

disaster_database() {
  local raw running writer started last_saved last_kept restored_ms lost_ms
  mkdir -p "$STATE/logs" "$ROOT/tests/results"
  raw=$STATE/logs/disaster-database-$(date +%Y%m%dT%H%M%S)
  running=$raw.running

  say "Writing to the database until the backup machine has some of it"
  sql cp1 <<<'drop table if exists restore_test; create table restore_test (at bigint)'
  touch "$running"
  # shellcheck disable=SC2064 # the name is only known here
  trap "rm -f '$running'" EXIT # stops the writer, even if the test fails
  write_rows "$running" >"$raw.rows" &
  writer=$!
  wait_until 60 "the first row" test -s "$raw.rows"
  wait_until 300 "a backup of the new rows" backed_up_since "$(head -n 1 "$raw.rows")"
  sleep $((RANDOM % 60)) # changes leave once a minute, so a disaster can come at any point in between

  say "Destroying all three copies of the database"
  destroy_database
  start_timer
  started=$WALL
  rm "$running"
  wait "$writer" || true
  last_saved=$(awk -v t="$started" '$1 < t' "$raw.rows" | tail -n 1)
  [[ -n $last_saved ]] || die "nothing was written before the disaster; see $raw.rows"

  say "Restoring it from the backup machine"
  cmd_restore database
  wait_until 600 "a login" login_works
  stop_timer
  restored_ms=$ELAPSED

  last_kept=$(sql cp1 <<<'select coalesce(max(at), 0) from restore_test')
  lost_ms=$((last_saved - last_kept))
  sql cp1 <<<'drop table restore_test'
  printf '{"date":"%s","destroyed":"database","restore_ms":%d,"lost_ms":%d,"os":"%s","k3s":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$restored_ms" "$lost_ms" "$LAB_OS" "$K3S_VERSION" |
    tee -a "$ROOT/tests/results/restore.jsonl"
}

disaster_cluster() {
  local node marker restored_ms kept=true
  marker=restore-test-$(date +%s)
  mkdir -p "$ROOT/tests/results"

  say "Saving a marker in the cluster, then copying the cluster to the backup machine"
  on cp1 sudo /usr/local/bin/k3s kubectl create configmap "$marker"
  on cp1 sudo /usr/local/bin/k3s etcd-snapshot save --name=etcd-snapshot >/dev/null 2>&1

  say "Destroying etcd on all three servers"
  for node in $CPS; do
    on "$node" sudo bash -s <<'EOF'
systemctl kill --signal=KILL k3s
systemctl stop k3s
rm -rf /var/lib/rancher/k3s/server/db
EOF
  done
  start_timer

  say "Restoring it from the backup machine"
  cmd_restore cluster
  # Running programs outlive Kubernetes for a while, so a login alone would prove nothing.
  for node in $CPS; do
    wait_until 900 "$node to recover" node_recovered "$node"
    wait_until 900 "$node to vote in etcd" votes_in_etcd "$node"
  done
  wait_until 900 "a login" login_works
  stop_timer
  restored_ms=$ELAPSED

  on cp1 sudo /usr/local/bin/k3s kubectl delete configmap "$marker" >/dev/null || kept=false
  printf '{"date":"%s","destroyed":"cluster","restore_ms":%d,"marker_kept":%s,"os":"%s","k3s":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$restored_ms" "$kept" "$LAB_OS" "$K3S_VERSION" |
    tee -a "$ROOT/tests/results/restore.jsonl"
}
