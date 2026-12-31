#!/usr/bin/env bash
# Checks the scripts with simulated machines. Touches no real VM.
set -euo pipefail
# shellcheck source=lab
source "$(dirname "${BASH_SOURCE[0]}")/../lab"
# shellcheck source=tests/failover.sh
source "$ROOT/tests/failover.sh"

sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
mkdir -p "$sandbox/tests/results"
cp "$ROOT"/tests/probe* "$sandbox/tests/"
REPO=$ROOT ROOT=$sandbox STATE=$sandbox

fail() { echo "FAILED: $*"; exit 1; }

if command -v limactl >/dev/null && [[ $(uname -m) == arm64 ]]; then
  for os in rocky rhel; do
    LAB_OS=$os RHEL_DISK=$sandbox/rhel.raw
    for node in lb1 cp1 backup; do
      limactl validate "$(render_vm "$node")" >/dev/null 2>&1 || fail "Lima rejects the $os $node file"
    done
  done
fi

# The offline copy of Git must not download anything, must trust only the given machines, and must
# come out the same every time.
offline=$sandbox/offline-test branch=main
mkdir -p "$offline/files" "$offline/git" "$offline/source/gitops/argocd"
printf 'resources:\n  - namespace.yaml\n  - https://example.com/v1/install.yaml\npatches:\n  - target: {kind: Deployment}\n' \
  >"$offline/source/gitops/argocd/kustomization.yaml"
echo 'kind: Deployment' >"$offline/files/install.yaml"
echo '192.0.2.1 ssh-ed25519 AAAA' >"$offline/known_hosts"
git init --quiet --initial-branch=$branch "$offline/source"
git -C "$offline/source" add --all
git -C "$offline/source" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false commit --quiet --message=Test
git -C "$offline/source" bundle create --quiet "$offline/git/highly-available-kubernetes.bundle" $branch
localize() { "$REPO/offline/localize.sh" "$offline" $branch "$offline/known_hosts" "$offline/out"; }
[[ $(localize) == changed ]] || fail "made no offline copy of Git"
[[ -z $(localize) ]] || fail "the offline copy of Git differs between two runs"
git clone --quiet --branch=$branch "$offline/out/repository.bundle" "$offline/copy" 2>/dev/null || fail "can't read the offline copy of Git"
if grep -rq 'https://' "$offline/copy/gitops"; then fail "the offline copy of Git still downloads something"; fi
[[ $(cat "$offline/copy/gitops/argocd/install.yaml") == 'kind: Deployment' ]] || fail "a file is missing from the offline copy of Git"
grep -q '^          192.0.2.1 ssh-ed25519 AAAA$' "$offline/out/definition/argocd/kustomization.yaml" || fail "Argo CD trusts nobody offline"

# Simulate an outage: writes every 200 ms, a 2,400 ms gap, one lost write. DNS never fails,
# and the web never comes back, so its gap must count up to the last attempt. One login gets lost
# and one can't be checked; finding that out after the test must not count as an outage. One signed-in
# user is stuck.
limactl() { :; }
vip_holder() { echo lb1; }
on() {
  shift
  [[ $* == *"bash -s"* || $* == *python3* ]] || return 0
  cat >/dev/null
  local t=1000 i
  if [[ $* == *python3* ]]; then
    for ((i = 0; i < 20; i++)); do echo "$t ok"; t=$((t + 50)); done
    if [[ $* == *session* ]]; then echo "1000 ok 1"; echo "4000 ok 1"; echo "4000 ok 2"; fi
    if [[ $* == *login* ]]; then echo "$((t + 1500)) ok"; echo "$((t + 9000)) lost"; echo "$((t + 9000)) unchecked"; fi
    if [[ $* == *web* ]]; then echo "$((t + 1000)) fail"; echo "$((t + 5000)) fail"; fi
    return
  fi
  for ((i = 0; i < 20; i++)); do echo "$t ok"; t=$((t + 200)); done
  echo "$t fail"; t=$((t + 2200)); echo "$t lost"
  for ((i = 0; i < 50; i++)); do echo "$t ok"; t=$((t + 200)); done
}
if result=$(run_failover lb 2>/dev/null); then fail "a service that never came back passed the test"; fi
for want in '"killed":"lb1"' '"outage_ms_max":2400' '"dns_outage_ms_max":50' '"web_outage_ms_max":5050' '"recovered":false' '"failed_writes":1' '"lost_writes":1' '"login_outage_ms_max":1550' '"lost_logins":1' '"unchecked_logins":1' '"session_outage_ms_max":3000' '"directory_outage_ms_max":50' '"failed_directory_logins":0'; do
  [[ $result == *"$want"* ]] || fail "expected $want in: $result"
done
[[ $(wc -l <"$sandbox/tests/results/failover.jsonl") -eq 1 ]] || fail "the result was not recorded once"
# While a server is cut off, the next main copy may only start once the old one has stopped. Here it
# starts 300 ms too early, and the old one confirms a write after that. What the old one says after
# the network is back doesn't count as an overlap.
printf '%s\n' '900 950 role primary' '1000 1050 write ok a' '1900 2000 role primary' '2000 2050 write ok b' \
  '9500 9600 role replica' >"$sandbox/old"
printf '%s\n' '900 950 role replica' '1700 1750 role primary' >"$sandbox/next"
printf '%s\n' '900 950 role replica' '1800 1850 role replica' >"$sandbox/other"
[[ $(two_primaries 1000 9000 "$sandbox/old" "$sandbox/other" "$sandbox/next") == '1000 700 1 1' ]] || fail "missed two main copies at once"
for node in $CPS; do cp "$sandbox/old" "$sandbox/raw.database.$node"; done
[[ $(split_log 1000 9000 "$sandbox/raw") == *$'\n-100 -50 cp1 role primary\n'*$'\n1000 1050 cp3 write ok b\n'* ]] || fail "put the logs together wrongly"
if two_primaries 1000 9000 "$sandbox/old" "$sandbox/other" >/dev/null; then fail "saw a takeover that never happened"; fi

# Fix only what failed, and respect the exceptions for each kind of machine.
mkdir -p "$sandbox/hardening" "$sandbox/scans/test"
printf '%s\n' '# reason' 'all skip_everywhere' 'servers skip_servers' 'containers skip_containers' >"$sandbox/hardening/exceptions.txt"
for rule in fixable:fail skip_everywhere:fail skip_servers:fail skip_containers:fail fine:pass other:fail; do
  printf 'Title\r\tx\nRule\r\txccdf_org.ssgproject.content_rule_%s\nResult\r\t%s\n\n' "${rule%:*}" "${rule#*:}"
done | tee "$sandbox/scans/test/hap-cp1.txt" "$sandbox/scans/test/hap-dc1.txt" >"$sandbox/scans/test/hap-lb1.txt"
[[ $(rules_to_fix cp1 test) == fixable,other ]] || fail "wrong rules for a server: $(rules_to_fix cp1 test)"
[[ $(rules_to_fix dc1 test) == fixable,skip_servers,other ]] || fail "wrong rules for a directory server: $(rules_to_fix dc1 test)"
[[ $(rules_to_fix lb1 test) == fixable,skip_servers,skip_containers,other ]] || fail "wrong rules for a load balancer: $(rules_to_fix lb1 test)"
[[ $(unexplained cp1 test) == 'fixable other' ]] || fail "wrong list of rules without a reason: $(unexplained cp1 test)"
echo "all self-tests passed"
