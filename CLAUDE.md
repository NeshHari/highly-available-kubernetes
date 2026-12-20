# Working on highly-available-kubernetes

A company login service that keeps working when a machine dies. High availability comes first.
Keep every part simple enough to explain in plain words.

## Loop

1. Change the Ansible or Bash.
2. `./lab check`, then `./lab provision`, then `./lab verify`.
3. Run `./lab provision` again: a second run should change nothing beyond the K3s install script, which always reports a change.
4. For anything that affects availability, run `./lab failover lb haproxy leader follower database directory`. Run nothing else while it measures.
5. For anything that affects backups, run `./lab disaster database --yes` and `./lab disaster cluster --yes`. Keep the Mac awake.
6. Update `docs/decisions.md` if the design changed, in plain words. New times go in `tests/measurements.md` only: the website and README say what happens, not how long it took on one computer.
7. Pictures come from `docs/pictures/draw.py`. Never edit an SVG by hand. `./lab docs` builds the website.

`./lab help` lists every command. Generated files and logs are in `~/.local/state/highly-available-kubernetes`.

## Rules

- Configure machines only through Ansible, never by hand over SSH.
- Everything in the cluster comes from `gitops/`. Argo CD installs the branch that is checked out, once it is pushed.
- Every other secret in the state folder is just as private as the ones named below.
- Never print, copy or commit `private.env`, `k3s-token` or `kubeconfig`.
- Never publish RHEL images or packages, and keep to 16 RHEL machines or fewer. Those are the free subscription's terms.
- RHEL packages come from the DVD. Machines are never registered with Red Hat, so nothing here needs an org ID or activation key.
- Scan results describe an OpenSCAP scan. Never claim CIS compliance or copy CIS benchmark text.
- Publish only results measured by the tests, including bad ones. Don't edit `tests/results` by hand.
- Use public documentation only.
- Write in British English. Anything new from someone else, a font or a program, gets a line in `docs/credits.md`.
- Ask before downloading anything new, pushing to GitHub or deleting the VMs.

## Next

1. Build the offline lab with all eight machines in one go, and time it. Use `LAB_PREFIX`, `LAB_VIP`
   and `LAB_STATE_DIR` for a second lab beside the first.
2. Argo CD ships an old HAProxy with known critical holes. Try a newer one.
