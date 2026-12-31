#!/usr/bin/env bash
# Runs as root inside a surviving node. Writes to the cluster through the
# virtual IP over and over, and prints one line per attempt: "<epoch ms> <result>".
# A write needs etcd quorum, so this tests the whole control plane, not just a port.
set -u
vip=$1
max_seconds=$2
killed=/run/failover-killed # tests/failover.sh creates this once the kill is done
api=(timeout 3 /usr/local/bin/k3s kubectl --kubeconfig=/etc/rancher/k3s/k3s.yaml
  --server="https://$vip:6443" --request-timeout=2s -n default)

"${api[@]}" create configmap failover-probe --from-literal=n=0 >/dev/null 2>&1
"${api[@]}" patch configmap failover-probe -p '{"data":{"n":"0"}}' >/dev/null || exit 1

n=0 last_ok=0 killed_at=0 streak=0 previous=ok
end=$((SECONDS + max_seconds))
while ((SECONDS < end)); do
  # After an outage, confirm the last acknowledged write survived.
  if [[ $previous == fail ]]; then
    stored=$("${api[@]}" get configmap failover-probe -o 'jsonpath={.data.n}' 2>/dev/null)
    if [[ -n $stored ]] && ((stored < last_ok)); then echo "$(date +%s%3N) lost"; fi
  fi
  n=$((n + 1))
  if "${api[@]}" patch configmap failover-probe -p "{\"data\":{\"n\":\"$n\"}}" >/dev/null 2>&1; then
    previous=ok last_ok=$n streak=$((streak + 1))
  else
    previous=fail streak=0
  fi
  echo "$(date +%s%3N) $previous"
  # Stop early once it is stable. A short outage only delays a write, so don't wait for a
  # failed one: allow 30 seconds after the kill, because some limits only run out later.
  if ((killed_at == 0)) && [[ -e $killed ]]; then killed_at=$SECONDS; fi
  if ((killed_at && SECONDS - killed_at > 30 && streak >= 50)); then break; fi
done
