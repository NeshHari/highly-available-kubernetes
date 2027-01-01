# Failover results

On the finished system, the longest gap between two successful logins was 39 to 66 seconds when the server with the PostgreSQL primary
failed. For every other failure it was at most 2.3 seconds.

## Results by failure { #what-takes-over }

These are the 24 runs on the finished, hardened system. The local account is stored in Keycloak, and the staff account in the Samba
directory.

Each figure is the longest time between two successful requests in one run, or the range over several runs. A gap can also come from one
slow answer, without any failed request. Some gap is always there: before the failures in runs 74 to 79, successful staff logins were
[up to 0.33 seconds apart](../docs/pictures/logins.jsonl).

| Failure | What takes over | Local logins | Staff logins | Session refreshes | Runs |
|---|---|---|---|---|---|
| <span id="primary-off"></span>Server with the PostgreSQL primary off | A promoted replica | 44–64&nbsp;s | 44–66&nbsp;s | 44–66&nbsp;s | [78](../tests/results/failover.jsonl#L78), [79](../tests/results/failover.jsonl#L79), [85](../tests/results/failover.jsonl#L85), [87](../tests/results/failover.jsonl#L87), [94](../tests/results/failover.jsonl#L94), [96](../tests/results/failover.jsonl#L96) |
| <span id="network-cut"></span>[The same server cut off from the network](#when-the-network-splits) | A promoted replica | 39–64&nbsp;s | 39–64&nbsp;s | 39–63&nbsp;s | [89](../tests/results/failover.jsonl#L89), [90](../tests/results/failover.jsonl#L90), [91](../tests/results/failover.jsonl#L91), [97](../tests/results/failover.jsonl#L97), [98](../tests/results/failover.jsonl#L98), [99](../tests/results/failover.jsonl#L99), [100](../tests/results/failover.jsonl#L100) |
| <span id="balancer-off"></span>Active load balancer off | The standby, with the virtual IP | 1.0–1.9&nbsp;s | 1.2–2.3&nbsp;s | 1.3–2.5&nbsp;s | [75](../tests/results/failover.jsonl#L75), [83](../tests/results/failover.jsonl#L83), [95](../tests/results/failover.jsonl#L95) |
| <span id="haproxy-killed"></span>HAProxy killed on the active load balancer | The standby, with the virtual IP | 1.2–1.3&nbsp;s | 1.6&nbsp;s | 1.3–1.4&nbsp;s | [76](../tests/results/failover.jsonl#L76), [84](../tests/results/failover.jsonl#L84) |
| <span id="replica-off"></span>Server with a PostgreSQL replica off | The other two servers | 0.15–0.59&nbsp;s | 0.31–0.71&nbsp;s | 0.71–2.3&nbsp;s | [77](../tests/results/failover.jsonl#L77), [86](../tests/results/failover.jsonl#L86) |
| <span id="directory-off"></span>Directory server off | The other directory server | 0.15&nbsp;s | 1.2–2.3&nbsp;s | 0.29–0.32&nbsp;s | [74](../tests/results/failover.jsonl#L74), [88](../tests/results/failover.jsonl#L88), [92](../tests/results/failover.jsonl#L92) |
| <span id="backup-off"></span>Backup server off | Nothing. New backups wait | 0.14&nbsp;s | 0.32&nbsp;s | 0.32&nbsp;s | [93](../tests/results/failover.jsonl#L93) |

The lab was hardened for STIG in runs 74 to 79, and for CIS Level 2 as well in runs 83 to 94, whose `settings` field is empty. Runs 95 to 100
used a second lab, [installed offline](offline.md) and hardened for CIS Level 2 only.

Writes to the Kubernetes API have their own column in [the measurements](../tests/measurements.md#the-whole-system-at-once). When one of the
three Kubernetes servers was lost, their longest gap was 1.2 to 1.8 seconds if it led etcd and at most 0.6 if it didn't.

## How it is measured

Six clients on a surviving machine keep repeating their requests and log the time and result of each one. When each log has ten successes,
`./lab failover` causes the failure. In 15 of these runs it forced a virtual machine off without a shutdown, in seven it cut the network of
the server with the primary, and in two it killed only HAProxy. The clients:

- raise a counter in a Kubernetes ConfigMap
- look up one name in the cluster's DNS
- request `/` over HTTP through the virtual IP, and expect Traefik's 404
- log in with a local account
- log in with a staff account, and check that the token names the group `engineers`
- refresh 12 sessions of the local account, in parallel

The login clients send a username and password straight to Keycloak's token endpoint. No browser or login page is involved.

![Six strips of staff login attempts, one for each run. The gaps are 1.2 s for a directory server, 2.1 s for the active load balancer, 1.6 s for HAProxy only, 44 s and 60 s for the PostgreSQL primary, and 0.31 s for a server with a replica](pictures/logins.svg)

*Staff logins in runs 74 to 79, drawn from [their recorded times](../docs/pictures/logins.jsonl). The test didn't record the moment of the
failure, so the red line marks the last success before the gap. In the run with the replica, staff logins have no clear gap, and the line
marks the last success of the Kubernetes API client instead.*

### Checks for lost data { #checks-for-lost-data }

| Data | Check | Result |
|---|---|---|
| Logins | When a login client stops, it tries its saved refresh tokens, for up to a minute in total, and repeats requests that get no answer or a server error. Tokens still left by then are counted as unchecked | None rejected or unchecked in runs 61 to 100. 27 of the 40 included staff logins |
| Database writes | Every insert that PostgreSQL confirmed during a network test [is looked up at the end](../tests/failover.sh#L200-L213) | All 6,938 found, in 7 runs |
| Kubernetes writes | After a failed update, the client tries to read the counter back | No read that got an answer showed an older value. Updates failed in 16 of the 100 runs, and the test doesn't record how many of the reads got an answer |

Four of the first 21 login tests reported 19 lost logins in total. The test counted a check without an answer as a loss at that time, so I can't
tell how many were real. [The measurements](../tests/measurements.md#notes-on-single-runs) list those runs.

## Why losing the primary takes a minute { #why-the-database-waits }

![Timeline of a 60-second outage, with the three waits for a missing machine marked](pictures/takeover.svg)

These times are from run [79](../tests/results/failover.jsonl#L79), counted from the power cut. I
[transcribed them](../tests/measurements.md#where-the-minute-goes) from the logs of the components, which aren't in the repository. The
results file confirms only the 60 seconds between two logins.

| Time | Event |
|---|---|
| 19&nbsp;s | A new Kubernetes controller manager becomes leader. The old one ran on the lost server |
| 30&nbsp;s | The node is marked `NotReady` |
| 33&nbsp;s | CloudNativePG starts the failover and picks a replica |
| 49&nbsp;s | The old primary's lease has gone unrenewed for 15 seconds since the failover started, and the replica takes it |
| 50&nbsp;s | It is promoted and accepts connections |
| 55&nbsp;s | The other replica follows it, so synchronous commits can complete |
| 60&nbsp;s | First successful login |

In run [78](../tests/results/failover.jsonl#L78), also by my notes, the controller manager ran on a surviving server and the node was marked
`NotReady` after 8 seconds. The gap was 44 seconds. I haven't analysed the logs of the other runs.

On an earlier version of the lab, I lowered the limit for renewing the lease from 10 seconds to 6, and the gap was 29 to 39 seconds (runs
[40 to 42](../tests/results/failover.jsonl#L40-L42) and [46](../tests/results/failover.jsonl#L46)). The results don't say what the replica's
15-second wait was set to. In run [45](../tests/results/failover.jsonl#L45), with the same settings,
[a healthy primary shut down](lessons.md#a-healthy-database-shut-itself-down), so I went back to CloudNativePG's defaults.

### How CloudNativePG avoids two primaries { #what-prevents-two-primaries }

The replicas can't tell whether the primary's server has lost its power or only its network. If it is only the network, the old primary might
still accept writes after one of them has been promoted.

**On the old primary's side:**

- **Isolation check.** If the primary can't renew its lease in Kubernetes, and at least one of the other instances doesn't answer it either,
  CloudNativePG shuts it down. According to [its documentation](https://cloudnative-pg.io/docs/1.31/instance_manager/#primary-isolation), the
  shutdown starts 10 to 13 seconds after the last renewal.
- **Synchronous commit.** A primary that is cut off can still accept a statement, but it can't confirm the commit without a replica.

**On the replicas' side:**

- **Lease.** Once the failover has started, the chosen replica has to see the lease unchanged for 15 seconds before it is promoted. In the table
  above, that is the wait from 33 to 49 seconds. After a clean shutdown the primary releases the lease, and there is no wait.
- **Failover quorum.** With three instances and one synchronous replica, [both replicas must be reachable](https://cloudnative-pg.io/docs/1.31/failover/#failover-quorum-quorum-based-failover)
  before one is promoted. At least one of them then has every confirmed write.

The timers depend on a working instance manager, CloudNativePG's process beside PostgreSQL. Its documentation says that
[two primaries are possible](https://cloudnative-pg.io/docs/1.31/failover/#promoting-while-the-instance-manager-of-the-primary-is-stuck) if that
process hangs.

If only one of the three PostgreSQL instances is left, commits wait for a replica and logins stop.

## When the network splits

I checked whether the isolated server still acted as the primary after a replica had taken over, which is called split-brain.

On each Kubernetes server, a program keeps asking the local PostgreSQL whether it is the primary and keeps trying to insert rows.
`./lab failover split` then drops all traffic between the primary's server and the other machines, except SSH. In seven runs:

- The old primary confirmed none of the inserts that began while it was cut off.
- Its last answer as the primary came 10 to 11 seconds after the cut. The first query that found a new primary began 20 to 46 seconds later.
- No two instances were seen answering as the primary at the same time.
- After the repair, all 6,938 inserts that had been confirmed during the runs were in the database.

**What the test can't see.** After that last answer, the program got no more from the old primary's server. It asks through K3s, so it can't
tell whether PostgreSQL or K3s had stopped, and an overlap after that moment wouldn't show. Other sources show when the PostgreSQL process
ended in three of the runs, about 13 seconds after the cut: the system log in run 89, and a repeated list of the server's processes in runs
90 and 91. [Times of each run](../tests/measurements.md#a-server-cut-off-from-the-network)

<video controls playsinline preload="none" poster="../pictures/split.jpg" aria-label="A recording of ./lab failover split"><source src="pictures/split.mp4" type="video/mp4"></video>

*Run 100, the shortest of the seven, in which logins returned after 39 seconds. The [video](pictures/split.mp4) takes a minute and shows its speed
in the corner. The [unedited recording](../tests/results/split/20261231T114633Z.cast) plays with `asciinema play`.*

### No fencing

Fencing forces an unreachable server off, usually through its power supply or its storage, before another one takes over. This lab has
none. It relies on the old primary shutting itself down. If that fails, the old primary can still serve outdated reads, but it can't confirm a
write without a replica, and no replica is promoted unless both can be reached.

## What changed because of the tests

Most rows compare several runs, and other parts of the lab changed between them too.

| Failure | Longest gap before | After | Change |
|---|---|---|---|
| etcd leader lost | API 5.2–7.6&nbsp;s | 1.0–1.7&nbsp;s | Shorter etcd election timeout |
| Another server lost | API 2.1&nbsp;s | 0.6&nbsp;s | HAProxy gives up on a dead server sooner |
| Active load balancer lost | API 3.2–4.2&nbsp;s | 1.1–2.1&nbsp;s | VRRP announcements every 0.3&nbsp;s |
| Server with the only CoreDNS lost | DNS 6&nbsp;min 3&nbsp;s | 0.04&nbsp;s | CoreDNS on every server |
| Server with the only Traefik lost | Web 6&nbsp;min 12&nbsp;s | About half a second | Traefik on every server, behind HAProxy |
| Server with a Keycloak instance lost | Session refreshes 47&nbsp;s | 0.7–2.5&nbsp;s | Sessions stored only in PostgreSQL |
| Primary lost just before a connection check | Local logins still failing at the last attempt, 117&nbsp;s after the last success | 35–39&nbsp;s | A read timeout on every database connection |

[Run numbers for each row](../tests/measurements.md#what-testing-improved) · [Incident notes](lessons.md)

## Limits of these tests

All eight machines shared one laptop's power, disk and network, and most failures were tested one to three times. I didn't test failing disks,
packet loss, clock drift or heavy load.
