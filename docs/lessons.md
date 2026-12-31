# Faults and fixes

I found and fixed eleven faults by stopping machines and checking what users could still do. In one of them, the database was
back but Keycloak still couldn't log anyone in. The last one was in [the tests themselves](#the-tests-needed-more-careful-timing).

## Nobody could log in after a failover

Logins normally come back once another copy of the database takes over. Once, they were still failing long after it had.
Another time, one of the three Keycloak instances got stuck while the others were fine.

Keycloak keeps a pool of open database connections, and every 2 minutes a single maintenance thread checks the idle ones.
Keycloak does limit how long it waits for an answer, but the limit only starts once a connection has been used. When the
database's server died just before a check, the thread ended up waiting on a connection that had never been used. Linux
takes very long to give up on one of those. Nothing opened new connections in the meantime, and a
[known bug in the pool](https://github.com/agroal/agroal/issues/214) made waiting logins spin instead of failing.

To prove it, I timed the kill to one second before the check. Without a limit, one of the two surviving Keycloak instances got
stuck (1 run). With one, none did (3 runs). The fix is a single database setting in
[keycloak.yaml](../gitops/keycloak/keycloak.yaml), `socketTimeout=2`, which counts from the moment a connection is opened.

## One server took DNS and the web with it

Killing one ordinary server stopped all name lookups and all web pages, although two servers were left.

K3s starts one copy of its DNS service and one web router, and both were running on that server. Kubernetes waits 5 minutes
before it starts a program somewhere else, in case the server comes back.

Now every server has its own copy of both. Programs ask the DNS on their own server first. For web traffic HAProxy picks the
server, because it notices a dead one long before Kubernetes does.

## A healthy database shut itself down

Moving the PostgreSQL primary takes a while, so I first tried shortening the limits, and logins did come back sooner. Then a
test killed an etcd leader on a server that had nothing to do with the database, and logins stopped anyway.

The PostgreSQL primary has to renew its lock through Kubernetes every few seconds, and stops itself if it can't. During the
election, a renewal took longer than the shortened limit.

I restored the default limit and accepted the longer pause during database failover.

## Signed-in users got no answer

With one of the three Keycloak instances offline, new logins carried on as normal, but some people who were already signed in
got no answer for a long time.

By default, Keycloak caches each session on a few of its copies, and the survivors kept asking the dead one. Its `stateless`
feature keeps sessions only in the database. That costs some extra queries, but users now hardly notice a dead Keycloak.

## A restore locked everyone out

The first restore brought back all the data, and then no Keycloak could connect to it.

The database operator had generated the password itself. It treats a restored database as a new one, so it generated another.
Ansible now provides the password, which stays the same before and after. `./lab disaster` tests the whole restore, up to a
working login.

## A security fix blocked SSH logins

After hardening, the first load balancer refused every SSH login and didn't start again, so I rebuilt it.

Two rules caused this. One disables logins for accounts numbered below 1000, because those are normally system accounts.
Lima numbers its account like the one on the Mac, which is 501. The other added a temporary setup disk to the list of disks
that must be there at boot.

Both are in [exceptions.txt](../hardening/exceptions.txt) now. `./lab harden` also works on one machine at a time, checks the
boot list before it restarts anything, and runs the full health check before it moves on.

## An empty file stopped updates

Long after a kill test had passed, one service was still not getting changes from Git.

The server had died in the same second that Argo CD was writing its copy of the repository. It left a 0-byte index file
behind, and Argo CD never repairs its copy. Keeping that copy in memory solves it, since every restart then begins with a
fresh one.

## Two directory servers disagreed about an account

After the directory servers had been restarted one by one, the health check failed: the two no longer had the same content.

Copying a change had failed while one of them was restarting, and Samba waits 5 minutes before it tries again. If the first
server had died within those 5 minutes, the change would have been gone. I set it to try again after 30 seconds.

## Servers couldn't find their own cluster

In the version without internet, the servers could no longer look up names in their own cluster. Containers still could, which
hid the problem.

The firewall rule that refuses all traffic to the outside had caught more than it should. The address of a Kubernetes service
exists nowhere on the network, so to that rule it looked like the internet. The cluster's two internal ranges are allowed on
the servers now. The kill test's DNS client found this one, after the health check had passed.

## An offline install could never finish

An early offline install had worked, but I made one fix partway through it and didn't repeat it from nothing. When I did, it
stopped at the first backup because there was no database to back up.

Without internet, the load balancers serve Git to Argo CD over SSH, through an account of its own. The lab's SSH setting lets
only its main account log in, so Argo CD was refused and never learned what to install. The install had still reported success,
because nothing checked that Argo CD could read Git.

Now that account may log in too, on the two machines that serve Git. An install ends only when Argo CD has read Git, so a fault like
this stops it where it happens. The offline test now runs from start to finish as [one script](../tests/airgap.sh), which stops at
the first problem.

## The tests needed more careful timing

Some of the odd numbers came from how the tests measured time.

A restore once looked very slow because the laptop fell asleep halfway. The test now compares two clocks, one of which stops
during sleep, and throws the result away if they disagree.

A run reported 13 lost logins that had only got no answer in time. "Lost" and "couldn't be checked" are counted separately
now.

Restoring etcd looked faster than it was, because the clock stopped before all three servers could vote again. A server that
has just joined only copies data at first, so the test now asks etcd itself.

Those results are still in [tests/results](../tests/results), and [the measurements](../tests/measurements.md) say which ones
the tables leave out.
