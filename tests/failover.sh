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

run_failover() {
  local target=$1 what=$1 observer=cp1 leader=false database=false recovered=true crashed=false
  local raw kind probe probes='' gaps='' api dns web login session directory address counts numbers
  local max_seconds=${FAILOVER_MAX_SECONDS:-180}
  if [[ $target == lb || $target == haproxy ]]; then
    target=$(vip_holder) || die "no load balancer holds $LAB_VIP"
  fi
  if [[ $target == leader || $target == follower ]]; then
    target=$(server_by_role "$target") || die "found no etcd $what"
  fi
  if [[ $target == database ]]; then target=$(database_server cp1); fi
  if [[ $target == directory ]]; then target=dc1; fi # both do the same work
  if [[ $what == haproxy ]]; then what="haproxy on $target"; else what=$target; fi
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

  say "Killing $what"
  if [[ $what == haproxy* ]]; then
    on "$target" sudo systemctl kill --signal=KILL haproxy \; sudo systemctl stop haproxy
  else
    limactl stop --force "$(vm "$target")" >/dev/null 2>&1
  fi
  on "$observer" sudo touch /run/failover-killed
  for probe in $probes; do wait "$probe" || crashed=true; done

  say "Bringing $what back"
  if [[ $what == haproxy* ]]; then
    on "$target" sudo systemctl start haproxy
  else
    limactl start --tty=false "$(vm "$target")" >/dev/null 2>&1
  fi
  wait_until 300 "$target to recover" node_recovered "$target"
  [[ $crashed == false ]] || die "a probe stopped early; see $raw.*"

  for kind in $PROBES; do [[ $(grep -E ' (ok|fail)' "$raw.$kind" | tail -n 1) == *" ok"* ]] || recovered=false; done
  for kind in $PROBES; do
    gaps="$gaps$(worst_gap "$raw.$kind") " || die "no usable measurements in $raw.$kind"
  done
  read -r api dns web login session directory <<<"$gaps"
  counts=$(awk '{ n[$2]++ } END { printf "\"failed_writes\":%d,\"lost_writes\":%d", n["fail"], n["lost"] }' "$raw.api")
  counts="$counts,$(awk '{ n[$2]++ } END { printf "\"failed_logins\":%d,\"lost_logins\":%d,\"unchecked_logins\":%d", n["fail"], n["lost"], n["unchecked"] }' "$raw.login")"
  counts="$counts,$(awk '{ n[$2]++ } END { printf "\"failed_directory_logins\":%d,\"lost_directory_logins\":%d,\"unchecked_directory_logins\":%d", n["fail"], n["lost"], n["unchecked"] }' "$raw.directory")"
  numbers="\"outage_ms_max\":$api,\"dns_outage_ms_max\":$dns,\"web_outage_ms_max\":$web,\"login_outage_ms_max\":$login,\"session_outage_ms_max\":$session,\"directory_outage_ms_max\":$directory,\"recovered\":$recovered,$counts"
  printf '{"date":"%s","killed":"%s","etcd_leader":%s,"database_primary":%s,"settings":"%s","os":"%s","k3s":"%s",%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$what" "$leader" "$database" "${FAILOVER_LABEL:-}" "$LAB_OS" "$K3S_VERSION" "$numbers" |
    tee -a "$ROOT/tests/results/failover.jsonl"
  [[ $recovered == true ]] || die "something was still failing when the test ended; see $raw.*"
}
