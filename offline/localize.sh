#!/usr/bin/env bash
# Makes the copy of this repository that the offline lab installs from: every file that the gitops
# folder would download is put next to the list that names it, and Argo CD is told which machines to
# trust as its Git server.
#   localize.sh OPENED_BUNDLE BRANCH KNOWN_HOSTS OUTPUT_FOLDER
set -euo pipefail
bundle=$1 branch=$2 known_hosts=$3 output=$4

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
repo=$work/repository
git clone --quiet --branch "$branch" "$bundle/git/highly-available-kubernetes.bundle" "$repo"

for list in "$repo"/gitops/*/kustomization.yaml; do
  folder=$(dirname "$list")
  while read -r address; do
    name=$(basename "$address")
    cp "$bundle/files/$name" "$folder/$name"
  done < <(grep -oE 'https://[^ ]+\.ya?ml$' "$list" || true)
  sed -E 's#^( *- )https://.*/([^/ ]+\.ya?ml)$#\1\2#' "$list" >"$work/list"
  cp "$work/list" "$list"
done

{
  printf '  - target: {kind: ConfigMap, name: argocd-ssh-known-hosts-cm}\n    patch: |-\n'
  printf '      - op: replace\n        path: /data/ssh_known_hosts\n        value: |\n'
  sed 's/^/          /' "$known_hosts"
} >>"$repo/gitops/argocd/kustomization.yaml"

# The same input always gives the same commit, so running this again changes nothing.
date=$(git -C "$repo" log -1 --format=%cI)
git -C "$repo" add --all
GIT_AUTHOR_DATE=$date GIT_COMMITTER_DATE=$date git -C "$repo" -c user.name=offline -c user.email=offline@localhost \
  -c commit.gpgsign=false commit --quiet --message='Use local copies of everything'
commit=$(git -C "$repo" rev-parse HEAD)
if [[ -f $output/commit && $(cat "$output/commit") == "$commit" ]]; then exit; fi

mkdir -p "$output/definition"
git -C "$repo" bundle create --quiet "$output/repository.bundle" "refs/heads/$branch"
cp -R "$repo/gitops/argocd" "$output/definition/"
echo "$commit" >"$output/commit"
echo changed
