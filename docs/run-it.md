# Run it yourself

The lab runs on one Apple Silicon Mac. After a one-time setup, `./lab up` creates the eight machines and `./lab provision` configures
them.

## What you need

- 34 GiB of memory for the eight machines, on top of what macOS uses
- About 50 GB of free disk space. The virtual disks add up to 240 GiB but take only the space that is in use
- [Lima](https://lima-vm.io) 2.0 or newer
- [uv](https://docs.astral.sh/uv/), which installs the pinned Python tools
- [gh](https://cli.github.com), signed in to GitHub
- The RHEL 10.3 ARM DVD, free with a [Red Hat Developer](https://developers.redhat.com/register) account

**Without a Red Hat account**, use Rocky Linux. Put `LAB_OS=rocky` before every command and skip steps 3 and 5. `./lab scan` and `./lab harden`
don't work there, because they use the guide on the RHEL DVD. All the published results are from RHEL.

## Set it up

**1. Fork and clone the repository.** Argo CD deploys from GitHub, so it needs a repository that you control.

```bash
gh repo fork --clone \
  NeshHari/highly-available-kubernetes
cd highly-available-kubernetes
```

In [lab.env](../lab.env), replace `NeshHari` in the `GITOPS_REPO` line with your GitHub name. Commit and push the change.

**2. Install the tools and create the secrets.** Both go to `~/.local/state/highly-available-kubernetes`, the state directory.

```bash
./lab setup
```

**3. Set the path of the DVD.** In `private.env` in the state directory, write the full path in quotes:

```bash
RHEL_ISO="/Users/you/Downloads/rhel-10.3-aarch64-dvd.iso"
```

**4. Register Argo CD's key.** This adds a read-only deploy key to your fork.

```bash
./lab gitkey
```

**5. Build the disk image.** RHEL installs itself unattended from a kickstart file. This is needed only once.

```bash
./lab image
```

**6. Create and configure the machines.**

```bash
./lab up
./lab provision
```

**7. Make the first backup and run the health check.**

```bash
./lab backup
./lab verify
```

`./lab verify` has passed if the command succeeds and its last lines show `unreachable=0` and `failed=0` for all eight machines. By then a local and a
staff account have logged in through the virtual IP, both PostgreSQL replicas are streaming, all three servers are voting in etcd, and backups
exist. [All checks](../ansible/playbooks/verify.yml)

The virtual IP is on Lima's internal network, so a browser on the Mac can't open it directly. To see an answer from Keycloak yourself, request the
`demo` realm's public details from one of the machines. This only shows that Keycloak can be reached:

```bash
./lab ssh lb1 curl -sk \
  --resolve login.hap.test:443:192.168.104.250 \
  https://login.hap.test/realms/demo
```

## Run the failure tests

`./lab failover` takes one or more targets and runs a full health check before each:

| Target | What fails |
|---|---|
| `lb` | The load balancer that holds the virtual IP |
| `haproxy` | Only the HAProxy process on it |
| `directory` | A directory server |
| `follower` | A server that is neither the etcd leader nor the PostgreSQL primary's |
| `leader` | The server that leads etcd |
| `database` | The server with the PostgreSQL primary |
| `split` | The network of the server with the primary. The server keeps running |
| `backup` | The backup server |

```bash
./lab failover lb database split
```

If a target's role has moved to another machine since the last test, the test follows it. Every result is appended to
[tests/results/failover.jsonl](../tests/results/failover.jsonl). Don't use the Mac for other heavy work during a test, and don't let it
sleep.

Two more tests [destroy data and restore it](backups.md#restore-tests) from the backup server:

```bash
./lab disaster database --yes
./lab disaster cluster --yes
```

## Harden the machines

`./lab scan` saves its results under a name of your choice, and `./lab harden` applies the fixes for what that scan found. For CIS Level 2:

```bash
export SCAN_PROFILE=cis
./lab scan before
./lab harden before
./lab scan after
```

Without `SCAN_PROFILE`, the scans use the STIG profile. Hardening all eight machines took 49 minutes in [a timed
run](offline.md#a-delivery-from-start-to-finish).

## Everyday commands

| Command | What it does |
|---|---|
| `./lab status` | Lists the machines |
| `./lab ssh cp1` | Opens a shell on one of them |
| `./lab kubectl get pods --all-namespaces` | Runs kubectl on `cp1` |
| `./lab stop` | Shuts the machines down. `./lab up` starts them again |
| `./lab down --yes` | Deletes the machines and their data |
| `./lab help` | Lists every command |

## Troubleshooting

| Symptom | What to do |
|---|---|
| `./lab provision` stopped with an error | Look for the first line that starts with `fatal:`, which names the machine, and the `TASK` line above it. After a fix, the same command can be run again |
| Argo CD can't read Git in an offline lab | Check the `git` account in [this incident](lessons.md#an-offline-install-could-never-finish), and the ApplicationSet with `./lab kubectl describe applicationset platform --namespace=argocd` |
| `./lab verify` fails just after a start | Wait a minute and repeat it. Keycloak is usually the last to become ready |
| A change under `gitops` has no effect | Check that it is pushed. Argo CD reads GitHub, from the branch that was checked out during `./lab provision` |
| Certificate errors after the Mac slept | The machines' clocks may be behind. Run `./lab ssh cp1 chronyc tracking`, and the same for the other seven machines, and wait until each shows `Leap status : Normal` |
| A Keycloak update doesn't finish | Follow [these steps](decisions.md#if-a-keycloak-update-gets-stuck) |

## Publish the website

`./lab docs` builds this website and prints the folder with the result, a set of static files that load nothing from other sites. The
[website workflow](../.github/workflows/website.yml) publishes it to GitHub Pages when you start it by hand. For another address, change
`site_url` in [zensical.toml](../zensical.toml) first.
