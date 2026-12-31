# Measurements

All times come from one Mac that ran every machine, so they compare versions of this lab with each other. Recovery times elsewhere depend on the
hardware, the network and the size of the database. A run's number is its line in
[tests/results/failover.jsonl](results/failover.jsonl).

## How a failure is measured

`./lab failover` stops a virtual machine at once, without a clean shutdown. For two of its targets it kills only HAProxy, or cuts off a server's
network. Six clients on a surviving machine keep repeating one job each, and log every attempt with its time:

| Client | Job |
|---|---|
| Kubernetes API | Raise a counter in a ConfigMap |
| DNS | Look up one name in CoreDNS, the cluster's DNS |
| Web | Load one page from Traefik, through the virtual IP |
| Local logins | Log in to Keycloak with an account stored in Keycloak |
| Staff logins | Log in to Keycloak with an account from the directory |
| Session refreshes | Refresh 12 sessions of the local account, in 12 parallel loops |

**Gaps.** The figure for a client is the longest time between two successes, or up to its last attempt if it never succeeded again. For the
session refreshes it is the worst of the 12 sessions. A gap can hold one slow answer or many failed ones: in run [75](results/failover.jsonl#L75), local logins had a gap of 1.1
seconds and no failed request. Gaps of up to about 0.33 seconds also occur when nothing is wrong. The tables show those as "None".

**Logins.** Once the clients have finished, the test uses the refresh token of every successful login. A token that Keycloak rejects is lost. One that
gets no answer within a minute is unchecked.

**Kubernetes writes.** After a failed write, the client tries to read the counter back and compares it with the last value that was confirmed. Writes
failed in 16 of the 100 runs, and the counter had never gone back. The test doesn't record whether each of those reads got an answer.

Then the test undoes the failure and waits until the machine's main service is running again.

![Strips of staff login attempts around the moment of each failure, for runs 74 to 79](../docs/pictures/logins.svg)

The picture shows runs 74 to 79. [draw.py](../docs/pictures/draw.py) draws it from [logins.jsonl](../docs/pictures/logins.jsonl), which holds the
time of every successful staff login.

## The whole system at once

These are all the runs on the finished lab, with hardened machines, backups and the staff directory. No login was lost or unchecked in any of them.

| Run | What failed | Kubernetes API | Local logins | Staff logins | Session refreshes |
|---|---|---|---|---|---|
| [74](results/failover.jsonl#L74) | `dc1`, a directory server | None | None | 1.2 s | None |
| [75](results/failover.jsonl#L75) | `lb2`, the active load balancer | 1.1 s | 1.1 s | 2.1 s | 1.3 s |
| [76](results/failover.jsonl#L76) | HAProxy on `lb1` | 1.1 s | 1.3 s | 1.6 s | 1.4 s |
| [77](results/failover.jsonl#L77) | `cp2`, with a PostgreSQL replica | 0.6 s | None | None | 0.7 s |
| [78](results/failover.jsonl#L78) | `cp1`, with the PostgreSQL primary, also leading etcd | 1.2 s | 44 s | 44 s | 45 s |
| [79](results/failover.jsonl#L79) | `cp3`, with the PostgreSQL primary | 0.6 s | 60 s | 60 s | 60 s |
| [83](results/failover.jsonl#L83) | `lb2`, the active load balancer | 1.1 s | 1.0 s | 1.2 s | 2.5 s |
| [84](results/failover.jsonl#L84) | HAProxy on `lb1` | 1.1 s | 1.2 s | 1.6 s | 1.3 s |
| [85](results/failover.jsonl#L85) | `cp1`, with the PostgreSQL primary, also leading etcd | 1.6 s | 59 s | 60 s | 61 s |
| [86](results/failover.jsonl#L86) | `cp1`, with a PostgreSQL replica | 0.6 s | 0.6 s | 0.7 s | 2.3 s |
| [87](results/failover.jsonl#L87) | `cp3`, with the PostgreSQL primary | 0.6 s | 44 s | 44 s | 44 s |
| [88](results/failover.jsonl#L88) | `dc1`, a directory server | None | None | 2.3 s | None |
| [89](results/failover.jsonl#L89) | Network of `cp2`, with the PostgreSQL primary, also leading etcd | 1.5 s | 56 s | 57 s | 57 s |
| [90](results/failover.jsonl#L90) | Network of `cp3`, with the PostgreSQL primary | 0.6 s | 56 s | 56 s | 56 s |
| [91](results/failover.jsonl#L91) | Network of `cp2`, with the PostgreSQL primary | 0.6 s | 58 s | 58 s | 58 s |
| [92](results/failover.jsonl#L92) | `dc2`, a directory server | None | None | 1.6 s | None |
| [93](results/failover.jsonl#L93) | `backup` | None | None | None | None |
| [94](results/failover.jsonl#L94) | `cp3`, with the PostgreSQL primary | 0.6 s | 56 s | 56 s | 56 s |
| [95](results/failover.jsonl#L95) | `lb1`, the active load balancer | 2.1 s | 1.9 s | 2.3 s | 1.4 s |
| [96](results/failover.jsonl#L96) | `cp1`, with the PostgreSQL primary, also leading etcd | 1.8 s | 64 s | 66 s | 66 s |
| [97](results/failover.jsonl#L97) | Network of `cp2`, with the PostgreSQL primary | 0.5 s | 44 s | 44 s | 44 s |
| [98](results/failover.jsonl#L98) | Network of `cp1`, with the PostgreSQL primary | 0.6 s | 45 s | 45 s | 45 s |
| [99](results/failover.jsonl#L99) | Network of `cp2`, with the PostgreSQL primary, also leading etcd | 1.7 s | 64 s | 64 s | 63 s |
| [100](results/failover.jsonl#L100) | Network of `cp1`, with the PostgreSQL primary, also leading etcd | 1.7 s | 39 s | 39 s | 39 s |

- **Runs 74 to 79** followed hardening for STIG.
- **Runs 83 to 94** followed hardening for CIS Level 2 on the same machines ([the scans](results/hardening.jsonl#L42-L57)). Their `settings` field is empty.
- **Runs 95 to 100** used a second lab, installed [without internet](#without-internet) and hardened for CIS Level 2 only.

I haven't looked for the reason why run 96 took longer than the other power cuts.

## A server cut off from the network

`./lab failover split` leaves the server with the PostgreSQL primary running, but drops all its traffic except SSH. On each of the three Kubernetes
servers, a program asks the local PostgreSQL whether it is the primary and tries to insert rows. Times are in seconds after the cut.

| Run | Old primary's last answer as primary | Its PostgreSQL process was gone | New primary's first answer as primary | Longest gap in local logins | Confirmed inserts in the whole run |
|---|---|---|---|---|---|
| [89](results/failover.jsonl#L89) | 11.3 | 13.0 | 49.3 | 56 | 1,015 |
| [90](results/failover.jsonl#L90) | 10.9 | 13.1 | 46.1 | 56 | 847 |
| [91](results/failover.jsonl#L91) | 11.3 | 13.3 | 50.8 | 58 | 886 |
| [97](results/failover.jsonl#L97) | 10.6 | Not measured | 36.7 | 44 | 883 |
| [98](results/failover.jsonl#L98) | 10.3 | Not measured | 36.0 | 45 | 1,032 |
| [99](results/failover.jsonl#L99) | 10.7 | Not measured | 56.4 | 64 | 1,216 |
| [100](results/failover.jsonl#L100) | 10.6 | Not measured | 30.5 | 39 | 1,059 |

In every run, the old primary confirmed none of the inserts that began while it was cut off. Every insert that was confirmed, before, during or after the
cut, was in the table at the end.

The new primary's first answer came 31 to 56 seconds after the cut. I haven't looked for the reason in each run. One that I know of is that the
isolated server may also run the active Kubernetes controller manager, and then [another one has to take over first](#where-the-minute-goes).

**What the test can't see.** It reaches PostgreSQL through K3s, which stops answering at about 11 seconds on a server that has lost the other two. In
runs 89 to 91 the last insert that could reach the old primary began at about 8 seconds, and PostgreSQL itself exited at about 13. That time doesn't come from
`./lab failover`. I read it from the system log in run 89, and a separate program that listed the server's processes recorded it in runs 90 and
91. The log doesn't say what made PostgreSQL stop. It shut down cleanly, and CloudNativePG stops a primary that can neither renew its lease nor
reach the other instances. But K3s stopped just before it, so that may have played a part.

**The files.** [tests/results/split](results/split) has the answers of all three instances. For runs 89 to 91 they cover the whole run. For runs 97 to 100
they start 5 seconds before the cut and end 10 seconds after the repair, so they hold 2,519 of the 4,190 confirmed inserts. The totals are in
`failover.jsonl`.

[Run 100 is recorded](results/split/20261231T114633Z.cast). I had planned to record one run and ended up with three, because a label in the view
was wrong in runs 98 and 99. The test itself didn't change, and I had settled on publishing run 100 before it started.

## Where the minute goes

I transcribed these times from the component logs of run [79](results/failover.jsonl#L79), in which `cp3` was powered off at about 13:25:10:

| Clock | After the power cut | Event |
|---|---|---|
| 13:25:29 | 19 s | A new Kubernetes controller manager becomes leader, because the old one ran on `cp3` |
| 13:25:40 | 30 s | `cp3` is marked `NotReady` |
| 13:25:43 | 33 s | CloudNativePG starts a failover and picks `login-db-2` |
| 13:25:59 | 49 s | `login-db-2` acquires the lease that the old primary held |
| 13:26:00 | 50 s | It is promoted and accepts connections |
| 13:26:05 | 55 s | The other replica follows it, so commits can be confirmed again |
| 13:26:10 | 60 s | First successful login |

Three of these steps, at 19, 30 and 49 seconds, end a wait for something that no longer answers. I count 46 seconds for them (19 + 11 + 16).

Run [78](results/failover.jsonl#L78) took 44 seconds. The active controller manager was on a server that survived, and `cp1` was marked `NotReady` after 8 seconds.

With shorter lease settings the same failure took 29 to 39 seconds (runs [40](results/failover.jsonl#L40), [41](results/failover.jsonl#L41), [42](results/failover.jsonl#L42) and [46](results/failover.jsonl#L46)). With those settings, a healthy
primary [shut itself down](../docs/lessons.md#a-healthy-database-shut-itself-down) in run [45](results/failover.jsonl#L45), so I went back to the defaults.

## Earlier versions of the lab

| What failed | Kubernetes API | Web | Local logins | Session refreshes | Runs |
|---|---|---|---|---|---|
| Server leading etcd, before the login service | 1.3 to 1.7 s | 0.5 s | | | 33, 36, 39 |
| Another server, before the login service | 0.6 s | 0.5 s | | | 31, 32, 37 |
| Active load balancer, before the login service | 1.1 s | 1.1 s | | | 34, 38 |
| HAProxy, before the login service | 1.1 s | 1.1 s | | | 35 |
| Server with a PostgreSQL replica, before hardening | 0.6 s | 0.5 s | up to 0.6 s | 0.7 to 2.2 s | 48, 52 |
| Active load balancer, before hardening | 2.2 s | 1.1 s | 2.2 s | 1.3 s | 51 |
| Server with the PostgreSQL primary, before hardening | 0.5 to 1.5 s | 0.5 s | 54 to 59 s | 54 to 58 s | 49, 50, 53 |
| Server with the PostgreSQL primary, hardened, without a directory | 0.6 to 2.2 s | 0.5 s | 35 to 55 s | 36 to 56 s | 56, 58, 61 to 63, 65 to 68, 73 |

## Without internet

On 31 December [one script](airgap.sh) installed all eight machines [without internet](../docs/offline.md), hardened them for CIS Level 2, repeated three
of the failures (runs [95](results/failover.jsonl#L95), [96](results/failover.jsonl#L96) and [97](results/failover.jsonl#L97)) and provisioned the machines again from a newer bundle.
[airgap.jsonl](results/airgap.jsonl#L9-L24) has the time of each step.

An earlier offline install had seven machines, with one directory server:

| What failed | Kubernetes API | Local logins | Staff logins | Session refreshes | Runs |
|---|---|---|---|---|---|
| Active load balancer | 1.1 s | 2.2 s | 1.2 s | 2.5 s | [80](results/failover.jsonl#L80) |
| Server with the PostgreSQL primary, also leading etcd | 1.6 to 1.7 s | 55 to 60 s | 56 to 60 s | 56 to 61 s | [81](results/failover.jsonl#L81), [82](results/failover.jsonl#L82) |

## What testing improved

| Failure | Before | After | What changed |
|---|---|---|---|
| etcd leader lost: API | 5.2 to 7.6 s (runs 7, 9, 13, 14) | 1.0 to 1.7 s (17 to 19, 24, 28, 33, 36, 39) | Shorter election timeout |
| Another server lost: API | 2.1 s (8, 12) | 0.6 s (23, 27, 29 to 32, 37) | HAProxy gives up on a dead server sooner |
| Active load balancer lost: API | 3.2 to 4.2 s (5, 10) | 1.1 to 2.1 s (15, 20, 21, 25, 34, 38) | More frequent announcements between the load balancers |
| Server with the only CoreDNS lost: DNS | 6 min 3 s (30) | None (31 to 33, 36, 37, 39) | CoreDNS on every server |
| Server with the only Traefik lost: web | 6 min 12 s (30) | 0.5 s (31 to 33, 36, 37, 39) | Traefik on every server, behind HAProxy |
| Server with a Keycloak instance lost: session refreshes | 47 s (47) | 0.7 to 2.5 s (48, 52, 57, 59, 71, 72, 77, 86) | Sessions kept only in PostgreSQL |
| PostgreSQL primary lost just before Keycloak checks its connections: local logins | Longer than the test (60), or one Keycloak instance stuck (65) | 35 to 39 s (66 to 68) | A read timeout on every database connection |

[Faults and fixes](../docs/lessons.md) explains the causes.

## Notes on single runs

- Runs 1 to 4 don't record which server led etcd, so no table includes them.
- In run [60](results/failover.jsonl#L60) logins stayed down for about 16 minutes by my own notes. The test stops measuring after 3 minutes, so the file says 117 seconds and
  `"recovered":false`.
- During run [64](results/failover.jsonl#L64) (86 seconds) I had another health check running, so no table includes it.
- 61 of the 100 runs tested logins, and four of them reported losses: [40](results/failover.jsonl#L40) (3), [44](results/failover.jsonl#L44) (2), [45](results/failover.jsonl#L45) (1) and [60](results/failover.jsonl#L60) (13). The test then
  also counted a check without an answer as a loss, so I can't tell how many of the 19 were real. In run 40, Keycloak still committed sessions
  asynchronously, so the primary could confirm a login and fail before a replica had it. I changed that before run 41.
- Since run 61, lost and unchecked logins are counted separately. Both have been zero in all 40 runs.

## Restoring from the backup machine

`./lab disaster` destroys all three copies of the login database or of etcd, and restores them. [restore.jsonl](results/restore.jsonl) has one line per
run.

| What was destroyed | Restored after | What was lost | Runs |
|---|---|---|---|
| PostgreSQL, minutes after a full backup | 67 to 74 s | The last 10 to 27 s of test rows | [2 to 4](results/restore.jsonl#L2-L4) |
| PostgreSQL, about five hours after a full backup | 142 s | The last 21 s of test rows | [11](results/restore.jsonl#L11) |
| etcd, just after a snapshot | 51 to 74 s | The marker came back in 4 of 4 runs | [8 to 10](results/restore.jsonl#L8-L10), [12](results/restore.jsonl#L12) |

**PostgreSQL.** The test inserts a row every 0.2 seconds or so until the database is destroyed. The clock then runs until the restored database has three
instances and a new full backup, and a login succeeds. The loss is the time between the last confirmed row and the newest row that came back.

A restore starts from the last full backup and replays the write-ahead log. According to my notes, that was about 9 files in runs 2 to 4 and 287 in run 11,
which took 77 seconds to download. Full backups are made once a day. I haven't tested a restore just before the next one is due, or with a larger
database.

**etcd.** The test creates one object as a marker, takes a snapshot and deletes the etcd data on all three servers. The clock stops when all three
answer, vote in etcd, and a login succeeds. Snapshots are normally made every hour, so a real loss would go back to the last good one.

**Left out.** During line 1 (435 s) the Mac slept, and I corrected the test's login check afterwards. Lines 5 to 7 (48 to 74 s) stopped the clock before
all three etcd members could vote again.
