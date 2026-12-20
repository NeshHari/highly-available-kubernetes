# When something dies

`./lab failover` kills a machine the way a power cut would: the virtual machine is stopped at once, with no chance to say
goodbye. Meanwhile six clients on a surviving machine keep working, and write down every attempt:

- One writes to the Kubernetes API
- One looks up a name in the cluster's DNS
- One loads a web page
- One logs in as a normal user, over and over
- One logs in as a member of staff, whose account is in the directory
- One keeps 12 signed-in users busy

Afterwards, every login and every write that was confirmed is checked again, to see if any got lost.

## What takes over

| What was killed | What takes over | What people notice |
|---|---|---|
| A directory server | The load balancers stop asking it, and the other one answers | At most one slow login |
| The active load balancer | The other one takes the shared address | A short interruption |
| Only the HAProxy program | Keepalived notices, and gives the address away | The same |
| A server with no special job | Nothing has to. The other two have all the parts | Next to nothing |
| The server leading etcd | The other two choose a new leader | Changes to Kubernetes pause briefly |
| The server with the main database | A replica, once it is safe | Logins pause until then |

No confirmed login or write was lost when a machine was killed. After each test, the machine came back and joined in again by
itself.

Killing the main database's server is the one that people really notice, so the rest of this page is mostly about that.

## Why the database waits

![What happens, in order, when the server with the main database dies](pictures/takeover.svg)

Nobody can tell a dead server from one that is only cut off. If a replica took over too early, both could accept writes, and
one set would have to be thrown away.

The main copy therefore holds a lock, and has to keep renewing it. If it can't, it shuts itself down. The replica waits until
that lock has certainly run out. Only then can it be sure of being alone.

Most of the pause is this kind of waiting, and not work. Shorter limits do cut it. They also made a perfectly healthy database
[shut itself down](lessons.md#the-healthy-database-that-shut-itself-down), so the safe limits are back.

If the dead server also ran one of Kubernetes' own controllers, a new controller has to take over first, in the same careful
way. That makes the pause longer.

## What testing improved

| Failure | Before | Now |
|---|---|---|
| The etcd leader dies | K3s's cautious defaults left the API waiting | A new leader is chosen sooner |
| Another server dies | Requests hung on the dead one | HAProxy gives up on it sooner, and tries another |
| The active load balancer dies | The other one took its time to notice | They check on each other more often |
| The server running DNS dies | No lookups until Kubernetes moved it | A copy of DNS on every server |
| The server routing web traffic dies | No web pages until Kubernetes moved it | A web router on every server, behind HAProxy |
| Any Keycloak dies | Some signed-in users got stuck | Login state is only in the database |
| The main database dies | Two of three Keycloaks never recovered | Keycloak gives up on a silent database |
| It dies just before Keycloak checks its connections | Nobody could log in for a long time | A time limit on unused connections too |
| A server dies while Argo CD saves its copy of Git | One service stopped getting updates | That copy is kept in memory |

The stories behind these are in [What broke](lessons.md).

## How far to trust this

Most failures were tested one to three times, on one laptop that runs every machine at once. That shows how the software
recovers. How long it takes depends on the hardware, the network and the size of the database, so this page gives no times.

The raw ones are in [tests/measurements.md](../tests/measurements.md), including the bad runs. To get your own, run
`./lab failover lb database directory`.
