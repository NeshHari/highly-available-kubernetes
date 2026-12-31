# Failover results

On the finished system, losing the server with the PostgreSQL primary interrupted logins for 39 to 66 seconds. No other failure interrupted
them for more than 2.3 seconds.

## Results by failure { #what-takes-over }

These are the 24 runs on the finished, hardened system. Local logins use an account stored in Keycloak, and staff logins one from the
directory.

Each figure is the longest time between two successful requests in one run, or the range over several runs. "None" means up to 0.33
seconds, which also occurs when nothing is wrong.

| Failure | What takes over | Local logins | Staff logins | Session refreshes | Runs |
|---|---|---|---|---|---|
| <span id="primary-off"></span>Server with the PostgreSQL primary off | A promoted replica | 44–64&nbsp;s | 44–66&nbsp;s | 44–66&nbsp;s | [78](../tests/results/failover.jsonl#L78), [79](../tests/results/failover.jsonl#L79), [85](../tests/results/failover.jsonl#L85), [87](../tests/results/failover.jsonl#L87), [94](../tests/results/failover.jsonl#L94), [96](../tests/results/failover.jsonl#L96) |
| <span id="network-cut"></span>[The same server cut off from the network](#when-the-network-splits) | A promoted replica | 39–64&nbsp;s | 39–64&nbsp;s | 39–63&nbsp;s | [89](../tests/results/failover.jsonl#L89), [90](../tests/results/failover.jsonl#L90), [91](../tests/results/failover.jsonl#L91), [97](../tests/results/failover.jsonl#L97), [98](../tests/results/failover.jsonl#L98), [99](../tests/results/failover.jsonl#L99), [100](../tests/results/failover.jsonl#L100) |
| <span id="balancer-off"></span>Active load balancer off | The standby, with the virtual IP | 1.0–1.9&nbsp;s | 1.2–2.3&nbsp;s | 1.3–2.5&nbsp;s | [75](../tests/results/failover.jsonl#L75), [83](../tests/results/failover.jsonl#L83), [95](../tests/results/failover.jsonl#L95) |
| <span id="haproxy-killed"></span>HAProxy killed on the active load balancer | The standby, with the virtual IP | 1.2–1.3&nbsp;s | 1.6&nbsp;s | 1.3–1.4&nbsp;s | [76](../tests/results/failover.jsonl#L76), [84](../tests/results/failover.jsonl#L84) |
| <span id="replica-off"></span>Server with a PostgreSQL replica off | The other two servers | up to 0.6&nbsp;s | up to 0.7&nbsp;s | 0.7–2.3&nbsp;s | [77](../tests/results/failover.jsonl#L77), [86](../tests/results/failover.jsonl#L86) |
| <span id="directory-off"></span>Directory server off | The other directory server | None | 1.2–2.3&nbsp;s | None | [74](../tests/results/failover.jsonl#L74), [88](../tests/results/failover.jsonl#L88), [92](../tests/results/failover.jsonl#L92) |
| <span id="backup-off"></span>Backup server off | Nothing. New backups wait | None | None | None | [93](../tests/results/failover.jsonl#L93) |

The lab was hardened for STIG in runs 74 to 79, and for CIS Level 2 as well in runs 83 to 94, whose `settings` field is empty. Runs 95 to 100
used a second lab, [installed offline](offline.md) and hardened for CIS Level 2 only.

Writes to the Kubernetes API have their own column in [the measurements](../tests/measurements.md#the-whole-system-at-once). When the lost
server also led etcd, their longest gap was 1.2 to 1.8 seconds. When it didn't, it was at most 0.6.

## How it is measured

`./lab failover` stops a virtual machine at once, without a shutdown. Six clients on a surviving machine then keep repeating their
requests and log the time and result of each one:

- raise a counter in a Kubernetes ConfigMap
- look up one name in the cluster's DNS
- load one web page through the virtual IP
- log in with a local account
- log in with a staff account
- refresh 12 sessions of the local account, in parallel

The login clients send a username and password straight to Keycloak's token endpoint. No browser or login page is involved.

![Six strips of staff login attempts, one for each run. The gaps are 1.2 s for a directory server, 2.1 s for the active load balancer, 1.6 s for HAProxy only, 44 s and 60 s for the PostgreSQL primary, and none for a server with a replica](pictures/logins.svg)

*Staff logins in runs 74 to 79, drawn from [their recorded times](../docs/pictures/logins.jsonl).*

### Checks for lost data { #checks-for-lost-data }

| Data | Check | Result |
|---|---|---|
| Logins | Once the clients have finished, the refresh token of every successful login is used, with retries for up to a minute | None rejected or unchecked in runs 61 to 100. 27 of the 40 included staff logins |
| Database writes | Every insert that PostgreSQL confirmed during a network test is looked up at the end | All 6,938 found, in 7 runs |
| Kubernetes writes | After a failed update, the client tries to read the counter back | No counter had gone back. Updates failed in 16 of the 100 runs, but the test doesn't record how many reads got an answer |

Four of the first 21 login tests reported 19 lost logins in total. The test counted a check without an answer as a loss at that time, so I can't
tell how many were real. [The measurements](../tests/measurements.md#notes-on-single-runs) list those runs.

## Why losing the primary takes a minute { #why-the-database-waits }

![Timeline of a 60-second outage, with the three waits for a missing machine marked](pictures/takeover.svg)

These times are from run [79](../tests/results/failover.jsonl#L79), counted from the power cut. I
[transcribed them](../tests/measurements.md#where-the-minute-goes) from the logs of the components.

| Time | Event |
|---|---|
| 19&nbsp;s | A new Kubernetes controller manager becomes leader. The old one ran on the lost server |
| 30&nbsp;s | The node is marked `NotReady` |
| 33&nbsp;s | CloudNativePG starts the failover and picks a replica |
| 49&nbsp;s | The replica acquires the lease that the old primary held |
| 50&nbsp;s | It is promoted and accepts connections |
| 55&nbsp;s | The other replica follows it, so synchronous commits can complete |
| 60&nbsp;s | First successful login |

In run [78](../tests/results/failover.jsonl#L78) the controller manager ran on a surviving server. The node was marked `NotReady` after 8
seconds, and the gap was 44 seconds. I haven't analysed the logs of the other runs.

Shorter lease settings brought the gap down to 29 to 39 seconds. With them, [a healthy primary shut down](lessons.md#a-healthy-database-shut-itself-down)
in a later test, so I went back to CloudNativePG's defaults.

### How CloudNativePG avoids two primaries { #what-prevents-two-primaries }

From the outside, a server without power looks the same as one that has only lost its network. Four mechanisms deal with that:

- **Lease.** The primary keeps renewing a lease in Kubernetes. After a failure, a replica has to see the lease unchanged for 15 seconds before it
  can be promoted. After a clean shutdown the primary releases the lease, and there is no wait.
- **Isolation check.** If a primary can't renew its lease for 10 seconds and at least one other instance is unreachable, CloudNativePG shuts it down.
- **Synchronous commit.** A primary that is cut off can still accept a statement, but it can't confirm the commit without a replica.
- **Failover quorum.** CloudNativePG promotes a replica only if enough instances answer to show that one of them has every confirmed write.

The first two depend on timing and on a working instance manager, CloudNativePG's process beside PostgreSQL. Its documentation says that
[two primaries are possible](https://cloudnative-pg.io/docs/1.31/failover/#promoting-while-the-instance-manager-of-the-primary-is-stuck) if that
process hangs.

If only one of the three PostgreSQL instances is left, commits wait for a replica and logins stop.

## When the network splits

A primary that has only lost its network keeps running, and could go on acting as the primary after a replica has replaced it. That is
called split-brain.

`./lab failover split` drops all traffic between the primary's server and the other machines, except SSH. On each Kubernetes server, a program
then asks the local PostgreSQL whether it is the primary and tries to insert rows. In seven runs:

- The old primary confirmed none of the inserts that began after the cut.
- Its last answer as the primary came 10 to 11 seconds after the cut, and the new primary's first answer 20 to 46 seconds after that.
- The test never saw two instances answer as the primary at the same time.
- After the repair, all 6,938 inserts that had been confirmed during the runs were in the database.

**What the test can't see.** The program reaches PostgreSQL through K3s, which stops answering on an isolated server after about 11 seconds.
In the three runs in which I also watched the process, PostgreSQL exited after about 13.
[The measurements](../tests/measurements.md#a-server-cut-off-from-the-network) have the times of each run.

<video controls playsinline preload="none" poster="../pictures/split.jpg" aria-label="A recording of ./lab failover split"><source src="pictures/split.mp4" type="video/mp4"></video>

*Run 100, the shortest of the seven, in which logins returned after 39 seconds. The [video](pictures/split.mp4) takes a minute and shows its speed
in the corner. The [unedited recording](../tests/results/split/20261231T114633Z.cast) plays with `asciinema play`.*

### No fencing

Fencing forces an unreachable server off, usually through its power supply or its storage, before another one takes over. This lab has
none. It relies on the old primary shutting itself down. If that fails, only synchronous commit still protects confirmed writes.

## What changed because of the tests

| Failure | Longest gap before | After | Change |
|---|---|---|---|
| etcd leader lost | API 5.2–7.6&nbsp;s | 1.0–1.7&nbsp;s | Shorter etcd election timeout |
| Another server lost | API 2.1&nbsp;s | 0.6&nbsp;s | HAProxy gives up on a dead server sooner |
| Active load balancer lost | API 3.2–4.2&nbsp;s | 1.1–2.1&nbsp;s | VRRP announcements every 0.3&nbsp;s |
| Server with the only CoreDNS lost | DNS 6&nbsp;min 3&nbsp;s | None | CoreDNS on every server |
| Server with the only Traefik lost | Web 6&nbsp;min 12&nbsp;s | 0.5&nbsp;s | Traefik on every server, behind HAProxy |
| Server with a Keycloak instance lost | Session refreshes 47&nbsp;s | 0.7–2.5&nbsp;s | Sessions stored only in PostgreSQL |
| Primary lost just before a connection check | Local logins more than 3&nbsp;min | 35–39&nbsp;s | A read timeout on every database connection |

[The measurements](../tests/measurements.md#what-testing-improved) name the runs behind each row, and [Faults and fixes](lessons.md) has the causes.

## Limits of these tests

All eight machines shared one laptop's power, disk and network, and most failures were tested one to three times. I didn't test failing disks,
packet loss, clock drift or heavy load.
