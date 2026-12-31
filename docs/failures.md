# When something dies

I switched off each of the eight machines in turn. The final runs lost no confirmed login or write. New logins paused when the server running the PostgreSQL
primary stopped, because [a replica waits before it takes over](#why-the-database-waits).

`./lab failover` stops a virtual machine without warning. On a surviving machine, six clients each repeat one job and record
every attempt:

- Write to the Kubernetes API
- Look up a name in the cluster's DNS
- Load a web page
- Log in as a normal user
- Log in as a member of staff, whose account is in the directory
- Keep 12 signed-in users busy

Afterwards, every confirmed login is used again, to see if any got lost. The client that writes to Kubernetes counts upwards, so
after each failure it checks that the count hasn't gone back.

## What takes over

| What was killed | What takes over | What people notice |
|---|---|---|
| A directory server | The load balancers stop asking it, and the other one answers | At most one slow login |
| The active load balancer | The other one takes the shared address | A short interruption |
| Only the HAProxy program | Keepalived notices, and gives the address away | The same |
| The backup server | Nothing. New backups wait until it is back | Nothing |
| A server with no special job | Nothing needs to. The other two already run every part | Next to nothing |
| The server leading etcd | The other two choose a new leader | Changes to Kubernetes pause briefly |
| The server hosting the PostgreSQL primary | A replica, once it is safe | Logins pause until then |

After each restart, the machine rejoined the platform without manual changes.

## Why the database waits

![What happens, in order, when the server hosting the PostgreSQL primary dies](pictures/takeover.svg)

From outside, a dead server looks the same as one that is only cut off from the network. If a replica took over too early,
both could accept writes, and one set would have to be thrown away.

The PostgreSQL primary must keep renewing its lock, and shuts itself down if it can't. The replica waits until that lock has
certainly run out, because only then can it be sure that there is no other primary.

Most of the pause is this waiting. Shorter limits cut it, but they also made a healthy database
[shut itself down](lessons.md#a-healthy-database-shut-itself-down), so I went back to the defaults.

If the dead server also ran one of Kubernetes' own controllers, a new controller has to wait in the same way and take over
first. That makes the pause longer.

## When the network splits

A machine that has lost power can't do any harm. One that is only cut off is still running, and may still think that it has the
main database. If it went on accepting writes after a replica took over, there would be two different versions of the data. This
is called split-brain.

`./lab failover split` creates that situation. It blocks all traffic between the primary's server and the other machines, but
leaves the server running. SSH from the Mac still gets in, so the test can ask each copy of the database, on its own server,
whether it is the primary. It also keeps trying to write to each one.

I ran it seven times, four of them on the lab built [without internet](offline.md), and each run went the same way:

1. The cut-off primary confirmed no more writes, because a write needs a second server and it could reach none.
2. It shut down cleanly. In the three runs where I measured that, it took about 13 seconds.
3. For 20 to 46 seconds no copy said that it was the primary, and nobody could log in.
4. A replica took over, and logins came back.
5. When the network was repaired, the old primary threw away what it had never confirmed (`pg_rewind`) and carried on as a
   replica.

At no point did two copies confirm writes, and all the confirmed writes were still there afterwards.

<video controls playsinline preload="none" poster="../pictures/split.jpg" aria-label="A recording of ./lab failover split"><source src="pictures/split.mp4" type="video/mp4"></video>

The [video](pictures/split.mp4) is the last of the seven, one minute long and sped up where the corner says so. Logins were
back after 39 seconds, faster than in the other six. The slowest took 64. The
[unedited recording](../tests/results/split/20261231T114633Z.cast) plays with `asciinema play`, and `tests/live.py` shows the
same view of a new run.

This lab has no fencing, which means cutting the power of a server that nobody can reach. It relies on the old primary to stop
by itself, and on the rule that a write needs two servers. If the old primary hangs and can't stop itself, only that rule is
left to protect the data.

## What testing improved

| Failure | Before | Now |
|---|---|---|
| The etcd leader dies | K3s's cautious defaults left the API waiting | A new leader is chosen sooner |
| Another server dies | Requests hung on the dead one | HAProxy gives up on it sooner, and tries another |
| The active load balancer dies | The other one was slow to notice | They check on each other more often |
| The server running DNS dies | No lookups until Kubernetes moved it | A copy of DNS on every server |
| The server routing web traffic dies | No web pages until Kubernetes moved it | A web router on every server, behind HAProxy |
| Any Keycloak dies | Some signed-in users got stuck | Login state is only in the database |
| The PostgreSQL primary fails | Two of three Keycloak instances never recovered | Keycloak gives up on a silent database |
| It dies just before Keycloak checks its connections | Nobody could log in for a long time | A time limit on unused connections too |
| A server dies while Argo CD saves its copy of Git | One service stopped getting updates | That copy is kept in memory |

[Faults and fixes](lessons.md) has the details.

## How the tests were run

I tested most failures one to three times, on one laptop that runs every machine at once. That shows how the software
recovers. How long it takes depends on the hardware, the network and the size of the database, so the raw times are kept
separately in [tests/measurements.md](../tests/measurements.md). To get your own, run `./lab failover lb database directory`.
