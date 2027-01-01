# Highly available Keycloak on Kubernetes

I built a login service on eight hardened RHEL 10 virtual machines, all on one Mac. Then I cut the power to each of them while two test
clients kept logging in, one with a local Keycloak account and the other with a staff account from a separate directory. These are the
longest gaps between two successful logins, over 15 power cuts:

| Machine powered off | Local account | Staff account |
|---|---|---|
| The server with the PostgreSQL primary | 44 to 64&nbsp;s | 44 to 66&nbsp;s |
| Any other machine | up to 1.9&nbsp;s | up to 2.3&nbsp;s |

Across 40 runs, on several versions of the lab and with other kinds of failure too, each client finished by trying the refresh token of
every login that had succeeded. Every token worked. All 40 runs tested local logins, and 27 also tested staff logins.

Built with K3s, Ansible and Bash by [Nesh Hari](https://github.com/NeshHari).

**[Website](https://neshhari.github.io/highly-available-kubernetes/)** · [Results](#results) ·
[How failover works](#why-losing-the-primary-takes-a-minute) · [Run it](#run-it)

<p align="center">
  <a href="https://neshhari.github.io/highly-available-kubernetes/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/website-dark.gif">
      <img src=".github/website-light.gif" width="720" alt="The website's 3D model of the eight machines. The server with the PostgreSQL primary is switched off, logins fail, a replica takes over, and logins return.">
    </picture>
  </a>
  <br>
  <sub>A simulation, with time compressed. <a href="https://neshhari.github.io/highly-available-kubernetes/">Open the interactive model</a> to switch off any of the machines.</sub>
</p>

## Results

These are the 24 runs on the finished, hardened lab. For every client, a run records the longest gap between two successful requests, and
the table shows the range over the runs. A gap can come from one slow answer or from many failed ones. Some gap is always there. Before the
failures in runs 74 to 79, successful staff logins were [up to 0.33 seconds apart](docs/pictures/logins.jsonl).

| Failure | Local logins | Staff logins | Session refreshes | Runs |
|---|---|---|---|---|
| Server with the PostgreSQL primary powered off | 44–64&nbsp;s | 44–66&nbsp;s | 44–66&nbsp;s | [78](tests/results/failover.jsonl#L78), [79](tests/results/failover.jsonl#L79), [85](tests/results/failover.jsonl#L85), [87](tests/results/failover.jsonl#L87), [94](tests/results/failover.jsonl#L94), [96](tests/results/failover.jsonl#L96) |
| The same server cut off from the network | 39–64&nbsp;s | 39–64&nbsp;s | 39–63&nbsp;s | [89 to 91](tests/results/failover.jsonl#L89-L91), [97 to 100](tests/results/failover.jsonl#L97-L100) |
| Active load balancer powered off | 1.0–1.9&nbsp;s | 1.2–2.3&nbsp;s | 1.3–2.5&nbsp;s | [75](tests/results/failover.jsonl#L75), [83](tests/results/failover.jsonl#L83), [95](tests/results/failover.jsonl#L95) |
| HAProxy killed on the active load balancer | 1.2–1.3&nbsp;s | 1.6&nbsp;s | 1.3–1.4&nbsp;s | [76](tests/results/failover.jsonl#L76), [84](tests/results/failover.jsonl#L84) |
| One directory server powered off | 0.15&nbsp;s | 1.2–2.3&nbsp;s | 0.29–0.32&nbsp;s | [74](tests/results/failover.jsonl#L74), [88](tests/results/failover.jsonl#L88), [92](tests/results/failover.jsonl#L92) |
| Server with a PostgreSQL replica powered off | 0.15–0.59&nbsp;s | 0.31–0.71&nbsp;s | 0.71–2.3&nbsp;s | [77](tests/results/failover.jsonl#L77), [86](tests/results/failover.jsonl#L86) |
| Backup server powered off | 0.14&nbsp;s | 0.32&nbsp;s | 0.32&nbsp;s | [93](tests/results/failover.jsonl#L93) |

The two login clients request tokens from Keycloak over HTTPS in a loop, without a browser. A staff login counts only if the token also
names the account's group in the directory. Twelve more loops each refresh a session of the local account, and the table shows the worst of
the twelve.

The lab was hardened for STIG in runs 74 to 79, and for CIS Level 2 as well in runs 83 to 94, whose `settings` field is empty. Runs 95 to
100 used a second lab, installed without internet and hardened for CIS Level 2 only.

**Logins.** When a login client stops, it tries the refresh tokens of its successful logins for up to a minute. In runs 61 to 100 it got
through all of them in time, and every one worked. Those runs span several versions of the lab. Four of the 21 earlier runs that checked
logins reported losses: 3 in run [40](tests/results/failover.jsonl#L40), 2 in [44](tests/results/failover.jsonl#L44), 1 in
[45](tests/results/failover.jsonl#L45) and 13 in [60](tests/results/failover.jsonl#L60). That version of the test also counted a check
without an answer as a loss, so I can't tell how many were real. In run 40 Keycloak could still report a login as successful before
PostgreSQL had stored it on a second server. From run 41 on, [`async-commit` is `false`](gitops/keycloak/keycloak.yaml#L59-L62).

**Database writes.** In the seven runs with a network cut, the test also inserted rows with unique IDs. PostgreSQL confirmed 6,938 of them,
counting the time before and after the cut, and [all were in the table at the end](tests/failover.sh#L200-L213).

**Restores.** I deleted all three PostgreSQL instances at once, five times. During the first restore the Mac went to sleep, so it isn't
counted. The other four ([2 to 4](tests/results/restore.jsonl#L2-L4) and [11](tests/results/restore.jsonl#L11)) took 67 to 142 seconds. That
is the time from the deletion until three instances were running, a new full backup was made and a login succeeded. The newest test row that
came back was 10 to 27 seconds older than the last one confirmed. PostgreSQL closes its write-ahead log file at least once a minute
while there are changes, and only a file that has reached the backup server can be restored.

[Method and excluded runs](tests/measurements.md)

## Why losing the primary takes a minute

Run [79](tests/results/failover.jsonl#L79) had 60 seconds between two logins. I [transcribed the
times](tests/measurements.md#where-the-minute-goes) in this table, and those of run 78 below it, from the component logs. The logs aren't
in the repository, so only the gap between logins can be checked there. The table counts from the power cut, and the gap from the last
login before it. Both come to about 60 seconds.

| After the power cut | Event |
|---|---|
| 19 s | A new Kubernetes controller manager becomes leader, because the old one ran on the lost server |
| 30 s | The node is marked `NotReady` |
| 33 s | CloudNativePG starts the failover and picks a replica |
| 49 s | The replica has seen the primary's lease go unrenewed for 15 seconds since the failover started, and takes it |
| 50 s | It is promoted and accepts connections |
| 55 s | The other replica follows it, so synchronous commits can complete again |
| 60 s | First successful login |

In run [78](tests/results/failover.jsonl#L78) the leading controller manager was on a surviving server. The node was marked `NotReady` after
8 seconds, and logins were back after 44.

### If the old primary is still running

If the server has only lost its network, its PostgreSQL could go on accepting writes after a replica has been promoted. CloudNativePG
and synchronous replication limit that risk:

- CloudNativePG starts to shut down a primary [10 to 13 seconds](https://cloudnative-pg.io/docs/1.31/instance_manager/#primary-isolation)
  after it last renewed its lease, if at least one of the other instances doesn't answer it either.
- A commit is confirmed only once a replica has it, so a primary that is cut off can't confirm new writes.
- With three instances, a replica is promoted only if both replicas can be reached. One of them is then sure to have every confirmed write.

The lab has no fencing to power off an isolated server.

To look for split-brain, I [cut the primary's server off from the network](tests/measurements.md#a-server-cut-off-from-the-network) seven
times and left it running. The old primary confirmed none of the inserts that began while it was cut off. The first query that found a new
primary began 20 to 46 seconds after the old one's last answer as the primary.

That last answer came 10 to 11 seconds after the cut, and the test can't tell what happened after it. For runs 89 to 91 I know from other
sources that the process ended at about 13 seconds: from the system log in run 89, and from a list of the server's processes, taken
repeatedly, in runs 90 and 91. [Neither shows what made it stop](tests/measurements.md#a-server-cut-off-from-the-network).

<p align="center">
  <img src=".github/split.gif" width="400" alt="A recording of the test. Server 1 loses its network and stops confirming writes. Server 2 takes over after 30 seconds and logins return after 39. Afterwards all 1,059 confirmed writes are still there.">
  <br>
  <sub>Run 100, with a 39-second gap between logins.
  <a href="https://neshhari.github.io/highly-available-kubernetes/failures/#when-the-network-splits">Watch the video with controls</a></sub>
</p>

### Shorter lease settings

On an earlier version of the lab, I lowered the limit for a renewal from 10 seconds to 6. The results don't say what the replica's 15-second
wait was set to at that time. When I then powered off the primary's server, the gap was 29 to 39 seconds (runs [40 to
42](tests/results/failover.jsonl#L40-L42) and [46](tests/results/failover.jsonl#L46)). But in run [45](tests/results/failover.jsonl#L45)
logins stopped for 22 seconds, although the server that I powered off didn't host the primary. By my notes, an etcd election had delayed a
renewal by 7 seconds, and [the healthy primary shut itself
down](https://neshhari.github.io/highly-available-kubernetes/lessons/#a-healthy-database-shut-itself-down). I went back to the defaults.

## Installing without internet

The eight machines can be installed without internet access. [airgap-bundle](https://github.com/NeshHari/airgap-bundle) packs the container
images, binaries and Git repository into one tar file with a detached signature, and RHEL's packages come from the DVD. Building the bundle
takes internet access and a [running directory server](lab#L220-L235), because the Samba image is exported from there. The Mac that installs
the machines needs the internet once, for its own tools.
[Offline transfer checklist](https://neshhari.github.io/highly-available-kubernetes/offline/#install-it-on-the-offline-side)

[tests/airgap.sh](tests/airgap.sh) installed all eight machines from a bundle, hardened them and repeated three of the failures. It then
provisioned them again from a newer bundle and checked that the older one was rejected. The first two attempts
[stopped early](tests/results/airgap.jsonl#L1-L8), one because [Argo CD couldn't fetch
Git](https://neshhari.github.io/highly-available-kubernetes/lessons/#an-offline-install-could-never-finish), and the other, by my notes,
because the script compared image names wrongly. The third took [72 minutes](tests/results/airgap.jsonl#L9-L24), including [49 for
hardening](https://neshhari.github.io/highly-available-kubernetes/offline/#a-delivery-from-start-to-finish).

From the first provisioning step on, a firewall rule on each machine rejects traffic to the internet. At the end, an HTTPS request to one
outside address had to fail on all eight.

## How it's built

![The eight machines and what runs on each](docs/pictures/machines.svg)

[Lima](https://lima-vm.io) runs the machines, and Ansible and Bash configure them.

| Component | Configuration |
|---|---|
| HAProxy | Forwards TLS without decrypting it, and checks each server every 500 ms |
| Keepalived | Moves a virtual IP between the two load balancers. The active one announces itself every 0.3 seconds. If its HAProxy process ends, it gives the address up and the standby takes it, which left gaps of 1.2 to 1.6 seconds between logins |
| K3s with embedded etcd | Three servers, all of them etcd members. The election timeout is one second, which risks needless elections on a slow disk or network |
| Traefik | One per server, terminating TLS |
| Keycloak | Three stateless instances. Any of them can serve any session, but every refresh needs PostgreSQL |
| PostgreSQL on CloudNativePG | One primary and two replicas. A commit waits for one replica |
| Samba | Two Active Directory-compatible domain controllers. Keycloak checks staff passwords against them over LDAPS |
| Argo CD | Reconciles the applications under [gitops](gitops) and corrects drift in the fields it manages |
| SeaweedFS | S3 storage for archived WAL, nightly database backups and hourly etcd snapshots |

The directory and the backups are outside Kubernetes, so that both are still there if the cluster has to be rebuilt. Samba runs in a Fedora
container, because RHEL's packages leave out the domain controller.
[All design decisions](https://neshhari.github.io/highly-available-kubernetes/decisions/)

### Hardening

`./lab harden` applies the fixes from RHEL's own security guide to one machine at a time, and runs the full health check before it moves to
the next. These are the OpenSCAP results per machine:

| Scan | Before | After |
|---|---|---|
| CIS Level 2, server profile, in the second lab | [197 to 201](tests/results/hardening.jsonl#L58-L65) of 397 checks passed | [368 to 378](tests/results/hardening.jsonl#L66-L73) (93 to 95%) |
| STIG, in the first lab | 161 to 167 of 405 checks passed (lines [1 to 5](tests/results/hardening.jsonl#L1-L5), [18](tests/results/hardening.jsonl#L18), [28 and 29](tests/results/hardening.jsonl#L28-L29)) | [349 to 355](tests/results/hardening.jsonl#L50-L57) (86 to 88%), after hardening for both profiles. These lines hold only the counts |

These counts don't establish compliance with CIS or STIG. [The exceptions](hardening/exceptions.txt) list each rule that is skipped, with
the reason.

## Run it

You need:

- an Apple Silicon Mac with 34 GiB of memory and about 50 GB of disk to spare
- [Lima](https://lima-vm.io) 2.0 or newer, [uv](https://docs.astral.sh/uv/), and [gh](https://cli.github.com) signed in to GitHub
- a fork of this repository, because Argo CD installs from GitHub
- the RHEL 10.3 ARM DVD, which is free with a Red Hat developer account

Rocky Linux works without the DVD and the account, but not with the security scans. To use it, run `export LAB_OS=rocky` first and skip the
two steps marked "RHEL only".

In a clone of your fork, change `NeshHari` to your GitHub name in the `GITOPS_REPO` line of [lab.env](lab.env), then commit and push.
Install the pinned tools and create the keys and passwords:

```bash
./lab setup
```

RHEL only: that also creates `~/.local/state/highly-available-kubernetes/private.env`. Write the path of the DVD into it, in quotes:

```bash
RHEL_ISO="/Users/you/Downloads/rhel-10.3-aarch64-dvd.iso"
```

Then build the lab:

```bash
./lab gitkey      # give Argo CD a read-only key to your fork
./lab image       # RHEL only: build a VM disk from the DVD
./lab up          # start the eight VMs
./lab provision   # configure them with Ansible
./lab backup      # make the first backup
./lab verify      # check health, redundancy and backups
```

The machines aren't hardened yet, but those in the [results table](#results) were. These commands apply the same CIS Level 2 fixes that the
machines in runs 95 to 100 had, although those were also [installed offline](#installing-without-internet). The hardening took 49 minutes
there:

```bash
export SCAN_PROFILE=cis
./lab scan before
./lab harden before
./lab scan after
```

Then power off the active load balancer and the server with the primary, and cut the new primary's server off from the network:

```bash
./lab failover lb database split
```

[Full instructions and troubleshooting](https://neshhari.github.io/highly-available-kubernetes/run-it/)

## Limits

- All eight VMs share one laptop's power, disk and network. I didn't test failing hardware, slow disks, packet loss or heavy load, and most
  failures ran one to three times.
- There is no fencing. If CloudNativePG's own process hung on a server that was cut off, PostgreSQL could keep running there. Confirmed
  writes would then depend on synchronous commit and on the rule that both replicas must be reachable.
- There is one backup server, and the backups are not encrypted on its disk.
- The machines get no RHEL security updates until a newer DVD is used.
- [Remaining security risks](https://neshhari.github.io/highly-available-kubernetes/security/#remaining-risks)

## Where to look

| To check | Open |
|---|---|
| How a failure is caused and timed | [tests/failover.sh](tests/failover.sh), and its clients [probe_net.py](tests/probe_net.py), [probe.sh](tests/probe.sh) and, for network cuts, [probe_database.sh](tests/probe_database.sh) |
| What was recorded | [tests/results](tests/results), explained in [measurements.md](tests/measurements.md) |
| How the machines are configured | [ansible/playbooks/site.yml](ansible/playbooks/site.yml) |
| What runs in the cluster | [gitops](gitops) |
| Which hardening rules are skipped, and why | [hardening/exceptions.txt](hardening/exceptions.txt) |
| What an offline bundle contains | [offline/list](offline/list). `cmd_bundle` in [lab](lab#L220-L235) adds the Samba image and the Git commit |
| What every command does | [lab](lab), one Bash function per command |
| What went wrong along the way | [Eleven faults and their fixes](https://neshhari.github.io/highly-available-kubernetes/lessons/) |

## Licence

[MIT](LICENSE), © 2026 Nesh Hari. The programs it installs, the fonts and the icons keep
[their own licences](https://neshhari.github.io/highly-available-kubernetes/credits/).
