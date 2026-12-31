# shellcheck shell=bash
# Sourced by ./lab. Breaks one part without warning and measures the outage.

PROBES="api dns web login session directory"

vip_holder() {
  local node
  for node in $LBS; do
    if on "$node" ip -4 -o addr show 2>/dev/null | grep -qF " $LAB_VIP/"; then echo "$node"; return; fi
  done
  return 1
}

wait_until() { # wait_until SECONDS DESCRIPTION COMMAND...
  local end=$((SECONDS + $1)) what=$2; shift 2
  until "$@" >/dev/null 2>&1; do
    ((SECONDS < end)) || die "timed out waiting for $what"
    sleep 1
  done
}

probes_started() { # every probe has made ten good requests
  local kind
  for kind in $PROBES; do [[ $(grep -c ' ok' "$1.$kind") -ge 10 ]] || return 1; done
}

# The longest time without a good request, counting one that was still failing at the end.
# Users (column 3) count separately, so one who is stuck shows up even if the others are fine.
worst_gap() {
  awk '
    $2 == "ok" { if (last[$3] && $1 - last[$3] > worst) worst = $1 - last[$3]; last[$3] = $1 }
    $2 == "fail" || $2 == "ok" { end[$3] = $1 }
    END {
      for (user in end) {
        if (!last[user]) exit 1
        if (end[user] - last[user] > worst) worst = end[user] - last[user]
      }
      print worst
    }' "$1"
}

node_recovered() {
  case $1 in
    lb*) on "$1" systemctl is-active haproxy keepalived ;;
    dc*) on "$1" systemctl is-active directory ;;
    backup) on "$1" systemctl is-active seaweedfs ;;
    *) on "$1" sudo /usr/local/bin/k3s kubectl --server=https://127.0.0.1:6443 get --raw /readyz ;;
  esac
}

# K3s serves etcd's own numbers on this port, to the machine itself only.
is_etcd_leader() { on "$1" "curl -s http://127.0.0.1:2381/metrics | grep -q '^etcd_server_is_leader 1'"; }

server_by_role() { # server_by_role leader|follower; a follower has no special job at all
  local node database
  database=$(database_server cp1)
  for node in $CPS; do
    if is_etcd_leader "$node"; then
      if [[ $1 == leader ]]; then echo "$node"; return; fi
    elif [[ $1 == follower && $node != "$database" ]]; then
      echo "$node"; return
    fi
  done
  return 1
}

# The server whose copy of the login database takes the writes.
database_server() {
  local host
  host=$(on "$1" sudo /usr/local/bin/k3s kubectl --namespace=keycloak get pods \
    --selector=cnpg.io/cluster=login-db,cnpg.io/instanceRole=primary --output=jsonpath='{.items[0].spec.nodeName}')
  echo "${host#"lima-$LAB_PREFIX-"}"
}

# Cuts a server off from every other machine. It keeps running and doesn't know why nobody answers.
# Only SSH still gets in, so the test can watch it. Prints the server's own time in ms.
cut_off() {
  on "$1" sudo bash -s -- "$2" <<'EOF'
set -e
card=$(ip -4 route show default | awk '{ print $5; exit }')
nft -f - <<RULES
table inet split {
  chain arriving {
    type filter hook prerouting priority raw
    iifname "$card" meta l4proto != tcp drop
    iifname "$card" tcp dport != 22 drop
  }
  chain leaving {
    type filter hook postrouting priority 300
    oifname "$card" meta l4proto != tcp drop
    oifname "$card" tcp sport != 22 drop
  }
}
RULES
date +%s%3N
# Heals by itself if the test dies halfway.
systemd-run --quiet --collect --unit=split-heal --on-active="$1" nft delete table inet split
EOF
}

reconnect() { on "$1" 'sudo systemctl stop split-heal.timer; sudo nft delete table inet split'; }

# Compares what the copies of the database said about themselves while one of them was cut off.
# Prints how long after the cut, in ms, the old main copy still called itself that and when the next
# one first did, then how many writes the old one confirmed after that, and how many that it was asked for
# after the cut. Every attempt has a start and an end. This uses the end for the old copy and the start for
# the new, so doubt counts as overlap.
two_primaries() { # two_primaries CUT_AT HEALED_AT OLD_LOG OTHER_LOG...
  awk -v cut="$1" -v healed="$2" '
    FNR == 1 { file++ }
    file == 1 && $3 == "role" && $4 == "primary" && $1 < healed { old = $2 }
    file == 1 && $3 == "write" && $4 == "ok" { confirmed[$2]++; if ($1 > cut && $1 < healed) alone++ }
    file > 1 && $3 == "role" && $4 == "primary" && $1 > cut && (!new || $1 < new) { new = $1 }
    END {
      if (!old || !new) exit 1
      for (at in confirmed) if (at + 0 >= new) both += confirmed[at]
      print old - cut, new - cut, both + 0, alone + 0
    }' "${@:3}"
}

# Puts the logs of all three copies together, in ms before and after the cut, for tests/results/split.
split_log() { # split_log CUT_AT HEALED_AT RAW
  local node
  echo "# start end server what result, in ms after the cut. The network was repaired at $(($2 - $1))."
  for node in $CPS; do sed "s/^[0-9]* [0-9]*/& $node/" "$3.database.$node"; done |
    awk -v cut="$1" -v healed="$2" '$2 > cut - 5000 && $1 < healed + 10000 { $1 -= cut; $2 -= cut; print }' | sort -n
}

# Runs SQL from stdin on the main copy of the login database.
sql() {
  on "${1:-cp1}" sudo /usr/local/bin/k3s kubectl --namespace=keycloak exec --stdin service/login-db-rw \
    --container=postgres -- psql --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 keycloak
}

run_failover() {
  local target=$1 what=$1 observer=cp1 leader=false database=false recovered=true crashed=false
  local raw kind probe probes='' gaps='' api dns web login session directory address counts numbers
  local max_seconds=${FAILOVER_MAX_SECONDS:-180}
  local split=false node others='' watchers='' cut_at healed_at old_until new_from both alone split_numbers=''
  if [[ $target == split ]]; then split=true target=database; fi
  if [[ $target == lb || $target == haproxy ]]; then
    target=$(vip_holder) || die "no load balancer holds $LAB_VIP"
  fi
  if [[ $target == leader || $target == follower ]]; then
    target=$(server_by_role "$target") || die "found no etcd $what"
  fi
  if [[ $target == database ]]; then target=$(database_server cp1); fi
  if [[ $target == directory ]]; then target=dc1; fi # both do the same work
  case $what in haproxy) what="haproxy on $target" ;; split) what="network of $target" ;; *) what=$target ;; esac
  if [[ $target == cp* ]] && is_etcd_leader "$target"; then leader=true; fi
  if [[ $target == cp* && $(database_server cp1) == "$target" ]]; then database=true; fi
  if [[ $target == cp1 ]]; then observer=cp2; fi
  mkdir -p "$STATE/logs" "$ROOT/tests/results"
  raw=$STATE/logs/failover-$target-$(date +%Y%m%dT%H%M%S)

  say "Writing to the cluster, looking up names, loading a web page and using logins from $observer"
  on "$observer" sudo rm -f /run/failover-killed
  on "$observer" sudo bash -s -- "$LAB_VIP" "$max_seconds" <"$ROOT/tests/probe.sh" >"$raw.api" &
  probes=$!
  for kind in dns web login session directory; do
    if [[ $kind == dns ]]; then address=$CLUSTER_DNS; else address=$LAB_VIP; fi
    on "$observer" sudo python3 - "$kind" "$address" "$max_seconds" <"$ROOT/tests/probe_net.py" >"$raw.$kind" &
    probes="$probes $!"
  done
  wait_until 30 "the probes" probes_started "$raw"
  if [[ $split == true ]]; then
    say "Asking every copy of the database, on its own server, whether it takes writes"
    sql "$observer" <<<'drop table if exists split_test; create table split_test (id text primary key)'
    for node in $CPS; do
      on "$node" sudo bash -s -- $((max_seconds + 180)) <"$ROOT/tests/probe_database.sh" >"$raw.database.$node" &
      watchers="$watchers $!"
      [[ $node == "$target" ]] || others="$others $raw.database.$node"
    done
    wait_until 30 "a write to the database" grep -q ' write ok ' "$raw.database.$target"
    sleep 8 # so that the log also shows how it looks when nothing is wrong
  fi

  say "Killing $what"
  if [[ $split == true ]]; then
    cut_at=$(cut_off "$target" $((max_seconds + 60))) || die "could not cut $target off"
  elif [[ $what == haproxy* ]]; then
    on "$target" sudo systemctl kill --signal=KILL haproxy \; sudo systemctl stop haproxy
  else
    limactl stop --force "$(vm "$target")" >/dev/null 2>&1
  fi
  on "$observer" sudo touch /run/failover-killed
  for probe in $probes; do wait "$probe" || crashed=true; done

  say "Bringing $what back"
  if [[ $split == true ]]; then
    healed_at=$(on "$target" date +%s%3N)
    reconnect "$target"
  elif [[ $what == haproxy* ]]; then
    on "$target" sudo systemctl start haproxy
  else
    limactl start --tty=false "$(vm "$target")" >/dev/null 2>&1
  fi
  wait_until 300 "$target to recover" node_recovered "$target"
  [[ $crashed == false ]] || die "a probe stopped early; see $raw.*"
  if [[ $split == true ]]; then
    sleep "${SPLIT_SETTLE:-30}" # the old main copy must also behave once it is back
    for node in $CPS; do on "$node" sudo touch /run/split-stop; done
    for probe in $watchers; do wait "$probe" || die "a database probe stopped early; see $raw.*"; done
    # shellcheck disable=SC2086 # a list of files
    read -r old_until new_from both alone < <(two_primaries "$cut_at" "$healed_at" "$raw.database.$target" $others) ||
      die "no other copy took over; see $raw.database.*"
    awk '$3 == "write" && $4 == "ok" { print $5 }' "$raw.database."* | LC_ALL=C sort >"$raw.confirmed"
    sql "$observer" <<<'select id from split_test' | LC_ALL=C sort >"$raw.kept"
    split_numbers=$(printf ',"old_primary_until_ms":%d,"new_primary_from_ms":%d,"writes_confirmed_by_both":%d,"writes_confirmed_after_cut":%d,"confirmed_database_writes":%d,"lost_database_writes":%d' \
      "$old_until" "$new_from" "$both" "$alone" "$(wc -l <"$raw.confirmed")" "$(LC_ALL=C comm -23 "$raw.confirmed" "$raw.kept" | wc -l)")
    sql "$observer" <<<'drop table split_test'
    mkdir -p "$ROOT/tests/results/split"
    split_log "$cut_at" "$healed_at" "$raw" >"$ROOT/tests/results/split/$(date -u +%Y%m%dT%H%M%SZ)-$target.txt"
  fi

  for kind in $PROBES; do [[ $(grep -E ' (ok|fail)' "$raw.$kind" | tail -n 1) == *" ok"* ]] || recovered=false; done
  for kind in $PROBES; do
    gaps="$gaps$(worst_gap "$raw.$kind") " || die "no usable measurements in $raw.$kind"
  done
  read -r api dns web login session directory <<<"$gaps"
  counts=$(awk '{ n[$2]++ } END { printf "\"failed_writes\":%d,\"lost_writes\":%d", n["fail"], n["lost"] }' "$raw.api")
  counts="$counts,$(awk '{ n[$2]++ } END { printf "\"failed_logins\":%d,\"lost_logins\":%d,\"unchecked_logins\":%d", n["fail"], n["lost"], n["unchecked"] }' "$raw.login")"
  counts="$counts,$(awk '{ n[$2]++ } END { printf "\"failed_directory_logins\":%d,\"lost_directory_logins\":%d,\"unchecked_directory_logins\":%d", n["fail"], n["lost"], n["unchecked"] }' "$raw.directory")"
  numbers="\"outage_ms_max\":$api,\"dns_outage_ms_max\":$dns,\"web_outage_ms_max\":$web,\"login_outage_ms_max\":$login,\"session_outage_ms_max\":$session,\"directory_outage_ms_max\":$directory,\"recovered\":$recovered,$counts$split_numbers"
  printf '{"date":"%s","killed":"%s","etcd_leader":%s,"database_primary":%s,"settings":"%s","os":"%s","k3s":"%s",%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$what" "$leader" "$database" "${FAILOVER_LABEL:-}" "$LAB_OS" "$K3S_VERSION" "$numbers" |
    tee -a "$ROOT/tests/results/failover.jsonl"
  [[ $split_numbers != *'"writes_confirmed_by_both":'[1-9]* && $split_numbers != *'"writes_confirmed_after_cut":'[1-9]* && $split_numbers != *'"lost_database_writes":'[1-9]* ]] ||
    die "the two sides disagreed about a write; see $raw.*"
  [[ $recovered == true ]] || die "something was still failing when the test ended; see $raw.*"
}
