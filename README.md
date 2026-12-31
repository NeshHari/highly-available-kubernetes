# Highly available Kubernetes

I built a Keycloak login service with K3s, Ansible and Bash on eight hardened RHEL 10 virtual machines, all on one Mac. Then I cut the power
to each of them while two test clients kept logging in, one with a local Keycloak account and the other with a staff account from a separate
directory. These are the longest gaps between two successful logins, over 15 power cuts:

| Machine powered off | Local account | Staff account |
|---|---|---|
| The server with the PostgreSQL primary | 44 to 64&nbsp;s | 44 to 66&nbsp;s |
| Any other machine | up to 1.9&nbsp;s | up to 2.3&nbsp;s |

After each of the last 40 test runs, every login that had succeeded could still be used.

**[Website](https://neshhari.github.io/highly-available-kubernetes/)** · [Results](#results) ·
[How failover works](#why-losing-the-primary-takes-a-minute) · [Run it](#run-it) · By [Nesh Hari](https://github.com/NeshHari)

<p align="center">
  <a href="https://neshhari.github.io/highly-available-kubernetes/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/website-dark.gif">
      <img src=".github/website-light.gif" width="720" alt="The website's 3D model of the eight machines. The server with the PostgreSQL primary is switched off, logins fail, a replica takes over, and logins return.">
    </picture>
  </a>
  <br>
  <sub>A simulation from the website, with time compressed. You can switch off any of the machines there.</sub>
</p>

## Results

These are the 24 runs on the finished, hardened lab. For every client, a run records the longest gap between two successful requests, and
the table shows the range over the runs. A gap can come from one slow answer or from many failed ones. The clients normally succeed about
every 0.3 seconds, and "none" means that no gap was longer than 0.33.

| Failure | Local logins | Staff logins | Session refreshes | Runs |
|---|---|---|---|---|
| Server with the PostgreSQL primary powered off | 44–64&nbsp;s | 44–66&nbsp;s | 44–66&nbsp;s | [78](tests/results/failover.jsonl#L78), [79](tests/results/failover.jsonl#L79), [85](tests/results/failover.jsonl#L85), [87](tests/results/failover.jsonl#L87), [94](tests/results/failover.jsonl#L94), [96](tests/results/failover.jsonl#L96) |
| The same server cut off from the network | 39–64&nbsp;s | 39–64&nbsp;s | 39–63&nbsp;s | [89 to 91](tests/results/failover.jsonl#L89-L91), [97 to 100](tests/results/failover.jsonl#L97-L100) |
| Active load balancer powered off | 1.0–1.9&nbsp;s | 1.2–2.3&nbsp;s | 1.3–2.5&nbsp;s | [75](tests/results/failover.jsonl#L75), [83](tests/results/failover.jsonl#L83), [95](tests/results/failover.jsonl#L95) |
| HAProxy killed on the active load balancer | 1.2–1.3&nbsp;s | 1.6&nbsp;s | 1.3–1.4&nbsp;s | [76](tests/results/failover.jsonl#L76), [84](tests/results/failover.jsonl#L84) |
| One directory server powered off | None | 1.2–2.3&nbsp;s | None | [74](tests/results/failover.jsonl#L74), [88](tests/results/failover.jsonl#L88), [92](tests/results/failover.jsonl#L92) |
| Server with a PostgreSQL replica powered off | up to 0.6&nbsp;s | up to 0.7&nbsp;s | 0.7–2.3&nbsp;s | [77](tests/results/failover.jsonl#L77), [86](tests/results/failover.jsonl#L86) |
| Backup server powered off | None | None | None | [93](tests/results/failover.jsonl#L93) |

The two login clients request tokens from Keycloak over HTTPS in a loop, without a browser. Twelve more loops each refresh a session of the
local account, and the table shows the worst of the twelve.

The lab was hardened for STIG in runs 74 to 79, and for CIS Level 2 as well in runs 83 to 94, whose `settings` field is empty. Runs 95 to
100 used a second lab, installed without internet and hardened for CIS Level 2 only.

**Logins.** At the end of a run, the test uses the refresh token of every login that succeeded. In runs 61 to 100 all of them worked. All 40
runs checked local accounts and 27 checked staff accounts. Four of the 21 earlier runs that checked logins reported losses: 3 in run
[40](tests/results/failover.jsonl#L40), 2 in [44](tests/results/failover.jsonl#L44), 1 in [45](tests/results/failover.jsonl#L45) and 13 in
[60](tests/results/failover.jsonl#L60). That version of the test also counted a check without an answer as a loss, so I can't tell how many
were real. In run 40 Keycloak still committed sessions asynchronously, which can lose the newest ones. I turned that off before run 41.

**Database writes.** During the seven network cuts, the test also inserted rows with unique IDs. PostgreSQL confirmed 6,938 of them,
counting the time before and after the cut, and all were in the table at the end.

**Restores.** I deleted all three PostgreSQL instances at once, four times ([2 to 4](tests/results/restore.jsonl#L2-L4) and
[11](tests/results/restore.jsonl#L11)). Restoring from the backup server took 67 to 142 seconds, up to a successful login. The newest test
row that came back was 10 to 27 seconds older than the last one confirmed. PostgreSQL closes its write-ahead log file at least once a minute
while there are changes, and only a file that has reached the backup server can be restored.

[Method and excluded runs](tests/measurements.md)

## Why losing the primary takes a minute

Run [79](tests/results/failover.jsonl#L79), with 60 seconds between two logins,
[transcribed from the component logs](tests/measurements.md#where-the-minute-goes):

| After the power cut | Event |
|---|---|
| 19 s | A new Kubernetes controller manager becomes leader, because the old one ran on the lost server |
| 30 s | The node is marked `NotReady` |
| 33 s | CloudNativePG starts the failover and picks a replica |
| 49 s | The replica acquires the primary's lease |
| 50 s | It is promoted and accepts connections |
| 55 s | The other replica follows it, so synchronous commits can complete again |
| 60 s | First successful login |

In run [78](tests/results/failover.jsonl#L78) the leading controller manager was on a surviving server. The node was marked `NotReady` after
8 seconds, and logins were back after 44.

CloudNativePG and PostgreSQL limit what an old primary can do if it is still running somewhere:

- After a crash or a power cut, a replica waits until the old primary's lease has gone unrenewed for 15 seconds before it is promoted.
- A primary that can't renew its lease for 10 seconds, and can't reach one of the other instances either, shuts itself down.
- A commit is confirmed only once a replica has it, so a primary that is cut off can't confirm new writes. Logins need those writes, and
  they stop when both replicas are down.
- A replica is promoted only if enough instances are reachable to show that it has every confirmed write.

None of this can switch an unreachable server off. That would need fencing, which the lab doesn't have.

Shorter lease settings cut the gap to between 29 and 39 seconds (runs [40 to 42](tests/results/failover.jsonl#L40-L42) and
[46](tests/results/failover.jsonl#L46)). But in run [45](tests/results/failover.jsonl#L45), logins stopped for 22 seconds when I powered off
a server that didn't host the primary. According to my notes, an etcd election had delayed a lease renewal by 7 seconds, over my limit of 6,
and
[the healthy primary shut itself down](https://neshhari.github.io/highly-available-kubernetes/lessons/#a-healthy-database-shut-itself-down).
I went back to the defaults.

To look for split-brain, I [cut the primary's server off from the network](tests/measurements.md#a-server-cut-off-from-the-network) seven
times and left it running. The old primary confirmed none of the inserts that the test sent it after the cut. The new one first answered as
the primary 20 to 46 seconds after the old one's last answer. In three runs I also watched the process: the last insert was sent at about 8
seconds, and PostgreSQL exited at about 13.

<p align="center">
  <img src=".github/split.gif" width="400" alt="A recording of the test. Server 1 loses its network and stops confirming writes. Server 2 takes over after 30 seconds and logins return after 39. Afterwards all 1,059 confirmed writes are still there.">
  <br>
  <sub>Run 100: a 39-second gap in new logins. The playback speed is shown on screen.</sub>
</p>

## Installing without internet

The eight machines can be installed without internet access. [airgap-bundle](https://github.com/NeshHari/airgap-bundle) packs the container
images, binaries and Git repository into one tar file with a detached signature, and RHEL's packages come from the DVD. The Mac needs the
internet beforehand, to install its own tools and build the bundle. This is
[what has to be carried across](https://neshhari.github.io/highly-available-kubernetes/offline/#install-it-on-the-offline-side).

[tests/airgap.sh](tests/airgap.sh) installed all eight machines from a bundle, hardened them and repeated three of the failures. It then
provisioned them again from a newer bundle and checked that the older one was rejected. The third attempt was the first to finish, in 72
minutes, of which hardening took 49 ([log](tests/results/airgap.jsonl#L9-L24),
[each step](https://neshhari.github.io/highly-available-kubernetes/offline/#a-delivery-from-start-to-finish)). From the first provisioning
step on, a firewall rule on each machine rejects traffic to the internet, and the test checks that with one outside address.

## How it's built

![The eight machines and what runs on each](docs/pictures/machines.svg)

[Lima](https://lima-vm.io) runs the machines, and Ansible and Bash configure them.

| Component | Configuration |
|---|---|
| HAProxy | Forwards TLS without decrypting it, and checks each server every 500 ms |
| Keepalived | Moves a virtual IP between the two load balancers |
| K3s with embedded etcd | Three servers, all of them etcd members. The election timeout is one second, which risks needless elections on a slow disk or network |
| Traefik | One per server, terminating TLS |
| Keycloak | Three stateless instances. Any of them can serve any session, but every refresh needs PostgreSQL |
| PostgreSQL on CloudNativePG | One primary and two replicas. A commit waits for one replica |
| Samba | Two Active Directory-compatible domain controllers. Keycloak checks staff passwords against them over LDAPS |
| Argo CD | Reconciles the applications under [gitops](gitops) and corrects drift in the fields it manages |
| SeaweedFS | S3 storage for archived WAL, nightly database backups and hourly etcd snapshots |

The directory and the backups are outside Kubernetes, so that both are still there if the cluster has to be rebuilt. Samba runs in a Fedora
container, because RHEL's packages leave out the domain controller. The website has more
[design decisions and trade-offs](https://neshhari.github.io/highly-available-kubernetes/decisions/).

### Hardening

`./lab harden` applies the fixes from RHEL's own security guide to one machine at a time, and runs the full health check before it moves to
the next. These are the OpenSCAP results per machine:

| Scan | Before | After |
|---|---|---|
| CIS Level 2, server profile, in the second lab | [197 to 201](tests/results/hardening.jsonl#L58-L65) of 397 checks passed | [368 to 378](tests/results/hardening.jsonl#L66-L73) (93 to 95%) |
| STIG, in the first lab | 161 to 167 of 405 checks passed (lines [1 to 5](tests/results/hardening.jsonl#L1-L5), [18](tests/results/hardening.jsonl#L18), [28 and 29](tests/results/hardening.jsonl#L28-L29)) | [349 to 355](tests/results/hardening.jsonl#L50-L57) (86 to 88%), after hardening for both profiles. These lines hold only the counts |

They are scan results and don't certify anything. [The exceptions](hardening/exceptions.txt) list each rule that is skipped, with the
reason.

## Run it

You need:

- an Apple Silicon Mac with 34 GiB of memory and about 50 GB of disk to spare
- [Lima](https://lima-vm.io) 2.0 or newer, [uv](https://docs.astral.sh/uv/), and [gh](https://cli.github.com) signed in to GitHub
- the RHEL 10.3 ARM DVD, which is free with a Red Hat developer account
- a fork of this repository, because Argo CD installs from GitHub

In a clone of your fork, set `GITOPS_REPO` in [lab.env](lab.env) to the fork's name, then commit and push. The rest is:

```bash
./lab setup       # install pinned tools, create keys and passwords
# Put the path of the DVD after RHEL_ISO= in ~/.local/state/highly-available-kubernetes/private.env
./lab gitkey      # give Argo CD a read-only key to your fork
./lab image       # build a VM disk from the DVD
./lab up          # start the eight VMs
./lab provision   # configure them with Ansible
./lab backup      # make the first backup
./lab verify      # check health, redundancy and backups
./lab failover lb database split
```

Rocky Linux needs no account or DVD: put `LAB_OS=rocky` before each command and skip `./lab image`. The security scans work only on RHEL.
The website has [detailed instructions](https://neshhari.github.io/highly-available-kubernetes/run-it/) and troubleshooting.

## Limits

- All eight VMs share one laptop's power, disk and network. I didn't test failing hardware, slow disks, packet loss or heavy load, and most
  failures ran one to three times.
- There is no fencing. If a primary that was cut off hung instead of shutting down, only synchronous replication would still protect the
  data.
- There is one backup server, and the backups are not encrypted on its disk.
- The machines get no RHEL security updates until a newer DVD is used.
- [Remaining security risks](https://neshhari.github.io/highly-available-kubernetes/security/#remaining-risks)

## Where to look

| To check | Open |
|---|---|
| How a failure is caused and timed | [tests/failover.sh](tests/failover.sh), and its clients [probe_net.py](tests/probe_net.py) and [probe.sh](tests/probe.sh) |
| What was recorded | [tests/results](tests/results), explained in [measurements.md](tests/measurements.md) |
| How the machines are configured | [ansible/playbooks/site.yml](ansible/playbooks/site.yml) |
| What runs in the cluster | [gitops](gitops) |
| Which hardening rules are skipped, and why | [hardening/exceptions.txt](hardening/exceptions.txt) |
| What an offline bundle contains | [offline/list](offline/list) |
| What every command does | [lab](lab), one Bash function per command |
| What went wrong along the way | [Eleven faults and their fixes](https://neshhari.github.io/highly-available-kubernetes/lessons/) |

## Licence

[MIT](LICENSE), © 2026 Nesh Hari. The programs it installs, the fonts and the icons keep
[their own licences](https://neshhari.github.io/highly-available-kubernetes/credits/).
