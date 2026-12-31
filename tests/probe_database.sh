#!/usr/bin/env bash
# Runs as root on every server while one of them is cut off. Asks that server's own copy of the login
# database, over and over, whether it takes writes, and tries to write to it. It goes straight to the
# copy, so it still works on a server that nobody else can reach. Prints a line per attempt:
# "<epoch ms before> <epoch ms after> role primary|replica|down"
# "<epoch ms before> <epoch ms after> write ok|fail|refused ROW"
set -u
max_seconds=$1
stop=/run/split-stop # tests/failover.sh creates this when it has seen enough
end=$(($(date +%s) + max_seconds))
rm -f "$stop"

# This part runs inside the database's container. A write that isn't confirmed within 2 seconds is
# given up from outside. Letting PostgreSQL itself cancel it would report success for a write that
# only this copy has.
read -r -d '' inside <<'SCRIPT'
kind=$1 end=$2
db() { timeout "$1" psql --no-psqlrc --quiet --tuples-only --no-align --command="$2" keycloak 2>&1; }
while (($(date +%s) < end)); do
  before=$(date +%s%3N)
  if [[ $kind == role ]]; then
    case $(db 1 'select pg_is_in_recovery()') in f) result=primary ;; t) result=replica ;; *) result=down ;; esac
  else
    row=$HOSTNAME-$before
    if answer=$(db 2 "insert into split_test values ('$row')") && [[ -z $answer ]]; then result="ok $row"
    elif [[ $answer == *read-only* ]]; then result="refused $row"
    else result="fail $row"; fi
  fi
  echo "$before $(date +%s%3N) $kind $result"
  sleep 0.05
done
SCRIPT

watch() {
  local id now
  while (($(date +%s) < end)) && [[ ! -e $stop ]]; do
    id=$(/usr/local/bin/k3s crictl ps --quiet --name '^postgres$' --label io.kubernetes.pod.namespace=keycloak | head -n 1)
    # The container goes away when its database shuts down, and this carries on with the next one.
    [[ -z $id ]] || /usr/local/bin/k3s crictl exec "$id" bash -c "$inside" probe "$1" "$end" 2>/dev/null
    now=$(date +%s%3N)
    [[ $1 == write ]] || echo "$now $now role down"
    sleep 0.2
  done
}

watch role &
watch write &
while [[ ! -e $stop ]] && (($(date +%s) < end)); do sleep 0.5; done
touch "$stop"
pkill -f "probe (role|write) $end" # also inside the container, where they would otherwise go on
wait
