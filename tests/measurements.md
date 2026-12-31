# Measurements

These are the raw times, from one laptop running every machine at once. I keep them to compare one version of this lab with the
next. Recovery times elsewhere depend on the hardware, the network and the size of the database.

`./lab failover` kills a machine the way a power cut would, by stopping the virtual machine at once with no clean shutdown.
Meanwhile, six clients on a surviving machine each repeat one job, and write down every attempt with its time:

- Write to the Kubernetes API
- Look up a name in the cluster's DNS
- Load a web page
- Log in as a normal user
- Log in as a member of staff, whose account is in the directory
- Keep 12 signed-in users busy

The outage is the longest time between two successes of the same client. That is stricter than counting errors, because a
request that hangs for ten seconds and then works is an outage too. Afterwards, every confirmed login is used again, to see if
any got lost. The client that writes to Kubernetes counts upwards, so after each failure it checks that the count hasn't gone
back.

![Strips of login attempts around the moment each machine was killed](../docs/pictures/logins.svg)

## The whole system at once

The machines were hardened, backups were running and staff accounts were in the directory. This is one run each. No write and
no login was lost.

| What was killed | Kubernetes API | New logins | Staff logins | Users already signed in |
|---|---|---|---|---|
| A directory server | None | 0.2 s | 1.2 s | 0.3 s |
| The active load balancer | 1.1 s | 1.1 s | 2.1 s | 1.3 s |
| Only the HAProxy program | 1.1 s | 1.3 s | 1.6 s | 1.4 s |
| A server with no special job | 0.6 s | 0.1 s | 0.3 s | 0.7 s |
| The server with the main database | 0.6 s | 60 s | 60 s | 60 s |
| The server with the main database, also leading etcd | 1.2 s | 44 s | 44 s | 45 s |

Anything up to about 0.3 seconds is the time between two attempts.

On hardened machines, earlier runs without the directory took 35 to 56 seconds when the main database died.

Those machines had been hardened against the STIG checklist. After [hardening them for CIS Level 2](../docs/security.md) as well, one
more run of each gave about the same times. Again, nothing was lost.

| What was killed | Kubernetes API | New logins | Staff logins | Users already signed in |
|---|---|---|---|---|
| A directory server | None | 0.2 s | 2.3 s | 0.3 s |
| The active load balancer | 1.1 s | 1.0 s | 1.2 s | 2.5 s |
| Only the HAProxy program | 1.1 s | 1.2 s | 1.6 s | 1.3 s |
| A server with no special job | 0.6 s | 0.6 s | 0.7 s | 2.3 s |
| The server with the main database | 0.6 s | 44 s | 44 s | 44 s |
| The server with the main database, also leading etcd | 1.6 s | 59 s | 60 s | 61 s |

The other two machines were switched off on 31 December, along with one more run of the main database. Again, nothing was lost.

| What was killed | Kubernetes API | New logins | Staff logins | Users already signed in |
|---|---|---|---|---|
| The second directory server | None | 0.1 s | 1.6 s | 0.3 s |
| The backup server | None | 0.1 s | 0.3 s | 0.3 s |
| The server with the main database | 0.6 s | 56 s | 56 s | 56 s |

## A server cut off from the network

`./lab failover split` leaves the server with the main database running, but blocks all its traffic except SSH from the Mac.
Times are in seconds after the cut.

| Run | Old main copy last answered as the main copy | Its PostgreSQL process was gone | Next main copy first answered as the main copy | Longest time without a new login | Confirmed writes, before and after the cut |
|---|---|---|---|---|---|
| 1 | 11.3 | 13.0 | 49.3 | 56 | 1,015 |
| 2 | 10.9 | 13.1 | 46.1 | 56 | 847 |
| 3 | 11.3 | 13.3 | 50.8 | 58 | 886 |
| 4, [offline](#without-internet) | 10.6 | Not measured | 36.7 | 44 | 883 |
| 5, offline | 10.3 | Not measured | 36.0 | 45 | 1,032 |
| 6, offline | 10.7 | Not measured | 56.4 | 64 | 1,216 |
| 7, offline | 10.6 | Not measured | 30.5 | 39 | 1,059 |

In every run the old main copy confirmed 0 writes after the cut, and 0 confirmed writes were lost.

The next main copy needed between 31 and 56 seconds. I haven't looked for the reason in each run. One that I know of is that the
server being cut off may also run the Kubernetes controller that notices dead servers, and then
[another one has to take over first](#where-the-minute-goes).

[Run 7 is recorded](results/split/20261231T114633Z.cast). I had planned to record one run and ended up with three, because a
label in the view was wrong in runs 5 and 6. The test itself didn't change, and I had settled on publishing run 7 before it
started.

The first time comes a little too early. The test reaches PostgreSQL through K3s, which stops at about 11 seconds on a server
that has lost the other two. PostgreSQL itself stopped about 2 seconds later. That second time doesn't come from
`./lab failover`: it was read from the system log in run 1, and by a separate program that listed the server's processes in
runs 2 and 3.

The log doesn't say what made PostgreSQL stop. It shut down cleanly, and CloudNativePG is built to stop a main copy that can
reach neither Kubernetes nor the other copies. But K3s stopped just before it, so that may have played a part.

Everything that the three copies said, before, during and after each cut, is in [tests/results/split](results/split). The cut-off
copy was last asked to write at about 8 seconds and gave no answer until 10. After that the test could no longer reach it, so
nobody asked it to write in its last 3 seconds.

## Where the minute goes

These times come from the logs of the 60-second run, in which `cp3` was killed at about 13:25:10:

| Clock | After the kill | What the logs say |
|---|---|---|
| 13:25:29 | 19 s | A new Kubernetes controller becomes leader, because the old one ran on `cp3` |
| 13:25:40 | 30 s | `cp3` is marked as not ready |
| 13:25:43 | 33 s | The database operator starts a failover and picks `login-db-2` |
| 13:25:59 | 49 s | `login-db-2` gets the lock that the old main copy held |
| 13:26:00 | 50 s | It is promoted and accepts connections |
| 13:26:05 | 55 s | The other replica follows it, so writes can be confirmed again |
| 13:26:10 | 60 s | The first login succeeds |

46 of the 60 seconds are deliberate waiting. From outside, a dead server looks the same as one that is only cut off from the
network. If a replica took over too early, both could accept writes, and one set would have to be thrown away. So the new main
copy waits until the old one's lock has certainly run out, and the old one shuts itself down if it can't renew that lock.

The other database run took 44 seconds, because the controller was on a server that survived. It marked `cp1` as dead after
8 seconds instead of 30.

With shorter limits, the same failure cost 28 to 39 seconds. But they also made a healthy database
[shut itself down](../docs/lessons.md#a-healthy-database-shut-itself-down), so I went back to the defaults.

## The cluster itself

Measured before the login service was added.

| What was killed | Kubernetes API | Cluster DNS | Web traffic |
|---|---|---|---|
| The server leading etcd (3 runs) | 1.3 to 1.7 s | None | 0.55 s |
| Another server (3 runs) | 0.55 s | None | 0.55 s |
| The active load balancer (2 runs) | 1.1 s | None | 1.1 s |
| Only the HAProxy program (1 run) | 1.1 s | None | 1.1 s |

## Logins before hardening

| What was killed | New logins | Users already signed in |
|---|---|---|
| A server without the main database (2 runs) | 0.2 to 0.6 s | 0.7 to 2.2 s |
| The active load balancer (1 run) | 2.2 s | 1.3 s |
| The server with the main database (3 runs) | 54 to 59 s | 54 to 58 s |

## Without internet

On 31 December [one script](airgap.sh) installed all eight machines [without internet](../docs/offline.md), hardened them for CIS
Level 2, broke them in three ways and updated them. No confirmed write or login was lost.

| What happened | Kubernetes API | New logins | Staff logins | Users already signed in |
|---|---|---|---|---|
| The active load balancer was switched off | 2.1 s | 1.9 s | 2.3 s | 1.4 s |
| So was the server with the main database, also leading etcd | 1.8 s | 64 s | 66 s | 66 s |
| The server with the main database was cut off from the network | 0.5 s | 44 s | 44 s | 44 s |

The second row is the longest pause of any run with these settings. It was a single run, and I didn't look for the reason.

An earlier offline install had seven machines, with one directory server:

| What was killed | Kubernetes API | New logins | Staff logins | Users already signed in |
|---|---|---|---|---|
| The active load balancer (1 run) | 1.1 s | 2.2 s | 1.2 s | 2.5 s |
| The server with the main database, also leading etcd (2 runs) | 1.6 to 1.7 s | 55 to 60 s | 56 to 60 s | 56 to 61 s |

## Everything off and on again

With all the machines (five at the time) switched off and started together, everything passed `./lab verify` after 43
seconds (1 run).

## What testing improved

| Failure | Before | After | What changed |
|---|---|---|---|
| etcd leader dies: API | 5.2 to 7.6 s (4 runs) | 1.0 to 1.7 s (8 runs) | Faster leader election |
| Another server dies: API | 2.1 s (2 runs) | 0.55 s (7 runs) | HAProxy gives up on a dead server sooner |
| Active load balancer dies: API | 3.2 to 4.2 s (2 runs) | 1.1 to 2.1 s (6 runs) | Load balancers check on each other more often |
| The server running DNS dies: DNS | 6 min 3 s (1 run) | None (6 runs) | A copy of DNS on every server |
| The server routing web traffic dies: web | 6 min 12 s (1 run) | 0.55 s (6 runs) | A web router on every server, behind HAProxy |
| Any Keycloak dies: users already signed in | 47 s (1 run) | 0.7 to 2.2 s (2 runs) | Login state only in the database |
| Main database dies: Keycloak afterwards | 2 of 3 copies stayed broken (1 run) | They recover by themselves | Keycloak gives up on a silent database after 6 s |
| Main database dies just before Keycloak checks its connections: logins | 16 minutes (1 run), or one Keycloak stuck (1 run) | 35 to 39 s, none stuck (3 runs) | A time limit on unused connections too |
| A server dies while Argo CD saves its copy of Git | One service stopped getting updates (1 time) | Every restart begins with a new copy | That copy is kept in memory |

[Faults and fixes](../docs/lessons.md) has the details.

## About the numbers

Every run is in [tests/results/failover.jsonl](results/failover.jsonl). A few need a note:

- The first four lines don't record which server led etcd, so the tables leave them out.
- The 16-minute outage shows as 117 seconds, because the test stopped measuring after 3 minutes.
- The 86-second run had another health check running beside it, so the tables leave it out.
- Four early runs on 19 December, out of 100 in total, counted lost logins: 3, 2, 1 and 13. They most likely come from the
  test, which didn't wait long enough for slow answers. It now counts "no answer" separately, and no run since has lost any.

The login marks in the picture are in [logins.jsonl](../docs/pictures/logins.jsonl), and
[draw.py](../docs/pictures/draw.py) turns them into the picture.

All the machines ran on one laptop, so the results show how the software recovers. They don't cover real hardware or networks.

## Restoring from the backup machine

`./lab disaster` deletes every copy of something at the same moment, restores it, and measures until everything is redundant
again and a user can log in.

| What was destroyed | Back after | What was lost |
|---|---|---|
| All three copies of the login database, minutes after a full copy (3 runs) | 67 to 74 s | The last 10 to 27 s of changes |
| The same, five hours after a full copy (1 run) | 142 s | The last 21 s of changes |
| etcd on all three servers (4 runs) | 51 to 74 s | Nothing, as the copy was made just before. Copies are hourly, so up to an hour |

A restore starts from the last full copy and then repeats every change made since. Minutes after a full copy that was about 9
files. Five hours after one it was 287, and fetching them took 77 of the 142 seconds. Full copies are made once a day, so a
disaster just before the next one would take longer still. The longest gap measured so far is five hours. The database is also
small, and a larger one would take longer.

All runs are in [tests/results/restore.jsonl](results/restore.jsonl). The table leaves out the first line (435 s),
because the laptop slept during that run and the test's login check was corrected afterwards. It also leaves out the first three etcd runs
(48 to 74 s), which stopped the clock before all three servers could vote again.
