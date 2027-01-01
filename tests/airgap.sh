#!/usr/bin/env bash
# Rehearses a delivery to a site without internet: builds all eight machines from a signed bundle and the
# RHEL DVD, hardens them, breaks them, then updates them from a second bundle. It stops at the first
# problem, so a finished run needed no help. Every step and its time goes to tests/results/airgap.jsonl.
#   bash tests/airgap.sh FIRST_BUNDLE SECOND_BUNDLE TRUSTED_SIGNERS
# It needs its own lab, so set LAB_PREFIX, LAB_VIP and LAB_STATE_DIR first (see lab.env).
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
die() { printf 'error: %s\n' "$*" >&2; exit 1; }
[[ $# == 3 ]] || die "usage: bash tests/airgap.sh FIRST_BUNDLE SECOND_BUNDLE TRUSTED_SIGNERS"
: "${LAB_PREFIX:?}" "${LAB_VIP:?}" "${LAB_STATE_DIR:?}"
export LAB_OFFLINE=yes SCAN_PROFILE=cis FAILOVER_LABEL="offline, hardened" LAB_TRUSTED_SIGNERS=$3
lab=$here/lab
run=$(date -u +%Y-%m-%dT%H:%M:%SZ)
[[ $("$lab" status | wc -l) -le 1 ]] || die "there are machines called $LAB_PREFIX already; this has to start from nothing"
[[ ! -e $LAB_STATE_DIR/offline ]] || die "$LAB_STATE_DIR has opened a bundle before"

step() { # step NAME COMMAND...
  local name=$1 began=$SECONDS result=passed; shift
  printf '\n%s ##### %s\n' "$(date -u +%H:%M:%S)" "$name"
  "$@" || result=failed
  printf '{"run":"%s","step":"%s","result":"%s","seconds":%d}\n' "$run" "$name" "$result" $((SECONDS - began)) |
    tee -a "$here/tests/results/airgap.jsonl"
  [[ $result == passed ]] || die "$name failed"
}

versions() { # what runs in the cluster now
  # Quoted twice, because the command also passes through a shell on the server.
  "$lab" kubectl get pods --all-namespaces -o "'jsonpath={range .items[*]}{range .spec.containers[*]}{.image}{\"\n\"}{end}{range .spec.initContainers[*]}{.image}{\"\n\"}{end}{end}'" | sort -u
}
locked() { # locked BUNDLE: every image that runs is one that the bundle's lock file pinned
  local image lock; lock=$(tar -xOf "$1" ./lock.txt)
  versions | while read -r image; do
    [[ $lock == *"${image#docker.io/} "* ]] || { echo "$image is not in $1"; exit 1; }
  done
}
nothing_left() { # Each machine's firewall counts what it stopped from leaving. curl to 1.1.1.1 must be refused.
  local node
  for node in lb1 lb2 cp1 cp2 cp3 backup dc1 dc2; do
    # shellcheck disable=SC2016 # expands on the machine
    "$lab" ssh "$node" 'rc=0; curl -s --max-time 5 https://1.1.1.1 || rc=$?; [[ $rc == 7 ]] && echo "$HOSTNAME: refused, $(sudo nft list counter inet offline refused | grep -o "packets [0-9]*") in all"' || return 1
  done
}
second_bundle() { mv "$LAB_STATE_DIR/offline" "$LAB_STATE_DIR/offline-first"; export LAB_BUNDLE=$second; "$lab" provision; }
goes_back() { # the first bundle again, which is older than what is installed now
  local message
  if message=$("$AIRGAP/open-bundle" "$first" "$LAB_TRUSTED_SIGNERS" "$LAB_STATE_DIR/again" 2>&1); then return 1; fi
  echo "$message"; [[ $message == *"older than one"* ]]
}

first=$1 second=$2 AIRGAP=${AIRGAP_BUNDLE:-$here/../airgap-bundle}
export LAB_BUNDLE=$first
step "Create eight machines" "$lab" up
step "Build everything from the first bundle" "$lab" provision
step "Make the first backup" "$lab" backup
step "Check that all of it works" "$lab" verify
step "Every image comes from the bundle" locked "$first"
step "Scan for CIS Level 2" "$lab" scan airgap-before
step "Harden, one machine at a time" "$lab" harden airgap-before
step "Scan again" "$lab" scan airgap-after
step "Switch off the active load balancer" "$lab" failover lb
step "Switch off the main database" "$lab" failover database
step "Cut the main database off from the network" "$lab" failover split
versions >"$LAB_STATE_DIR/versions-before"
step "Update from the second bundle" second_bundle
step "Check that all of it works after the update" "$lab" verify
step "Every image comes from the second bundle" locked "$second"
versions | diff "$LAB_STATE_DIR/versions-before" - || true
step "Refuse to go back to the first bundle" goes_back
step "No machine can reach the internet" nothing_left
echo "finished without help"
