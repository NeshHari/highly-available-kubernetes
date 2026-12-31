# Run it yourself

## What you need

- A Mac with an Apple chip. The machines use 34 GB of memory together, and about 50 GB of disk.
- [Lima](https://lima-vm.io), which runs the virtual machines.
- [uv](https://docs.astral.sh/uv/), which installs the pinned Python tools.
- [gh](https://cli.github.com), signed in to GitHub, so that Argo CD can get its key.
- The RHEL 10.3 ARM DVD. It is free with a [Red Hat Developer](https://developers.redhat.com/register) account.

The machines are never registered with Red Hat. Every RHEL package comes from the DVD.

Without an account, put `LAB_OS=rocky` before each command to use Rocky Linux, a free rebuild of RHEL. The security
scan only works on RHEL itself.

## Set it up

**1. Make it yours.** Argo CD installs what it finds on GitHub, so it needs a repository it can read. Fork this one and put
your fork's name in `GITOPS_REPO` in [lab.env](../lab.env).

**2. Install the tools.** This also creates every key and password, in `~/.local/state/highly-available-kubernetes`.

```bash
./lab setup
```

**3. Say where the DVD is.** Put its full path after `RHEL_ISO=` in `private.env`, in that same folder.

**4. Give Argo CD its key.** It can read your fork and nothing else.

```bash
./lab gitkey
```

**5. Turn the DVD into a disk.** RHEL installs itself without asking anything. This is needed only once.

```bash
./lab image
```

**6. Start the machines and build everything.**

```bash
./lab up
./lab provision
```

**7. Make the first backup, then check the result.** The check fails on anything that isn't healthy, redundant or backed up.

```bash
./lab backup
./lab verify
```

## Break it

```bash
./lab failover lb          # the load balancer that holds the address
./lab failover haproxy     # only the HAProxy program on it
./lab failover directory   # a directory server
./lab failover follower    # a server with no special job
./lab failover leader      # the server that leads etcd
./lab failover database    # the server hosting the PostgreSQL primary
./lab failover split       # the same server, cut off from the network but still running
./lab failover backup      # the backup server
```

If you give several names, they run one after the other, with a full check in between. Each result is added to
[tests/results/failover.jsonl](../tests/results/failover.jsonl). Leave the Mac alone while a test runs, because anything else
it does affects the times.

To destroy all copies of something and get it back:

```bash
./lab disaster database --yes
./lab disaster cluster --yes
```

## Harden it

```bash
./lab scan before     # what would the security guide say?
./lab harden before   # fix what that scan found, one machine at a time
./lab scan after
```

That uses the guide's STIG profile. To do the same for CIS Level 2, name the profile when scanning:

```bash
SCAN_PROFILE=cis ./lab scan cis-before
./lab harden cis-before
SCAN_PROFILE=cis ./lab scan cis-after
```

## Look around

```bash
./lab status            # which machines are running
./lab ssh cp1           # a shell on one of them
./lab kubectl get pods --all-namespaces
./lab help              # every command
```

## Stop

```bash
./lab stop         # switch off, and continue later with ./lab up
./lab down --yes   # delete the machines
```

## When something goes wrong

| What you see | What to do |
|---|---|
| `./lab provision` stopped halfway | Run it again. It continues where something is missing |
| `./lab verify` fails right after starting | Give it a minute. Keycloak needs longer than the rest |
| A change in `gitops/` doesn't arrive | Push it. Argo CD reads the branch on GitHub, not your folder |
| Certificate errors after the Mac slept | Wait a moment for the clocks to catch up, then try again |
| A Keycloak update hangs | Delete the unhealthy pod. [Why this happens](decisions.md#if-a-keycloak-update-gets-stuck) |

## Putting the website online

`./lab docs` prints the folder it wrote. It holds plain files that any web server can serve, also below a sub-folder, as
GitHub and GitLab Pages do. Nothing is loaded from other sites. The 3D model is drawn by the visitor's browser, and a drawing
takes its place where that isn't possible.

- **GitHub Pages:** start the [website workflow](../.github/workflows/website.yml) by hand.
- **GitLab Pages:** publish the same folder under the name `public`.
