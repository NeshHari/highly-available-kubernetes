# What broke

The database was back. Keycloak still couldn’t log anyone in. That was one of ten faults I found by stopping machines
and checking what users could still do. The [tests themselves](#tests-that-were-wrong) also needed fixing.

## The day nobody could log in

Normally, logins come back once another copy of the database takes over. One time they didn't, long after it had.
Another time, one of the three Keycloak instances got stuck while the others were fine.

Keycloak keeps a pool of open database connections, and every 2 minutes a single maintenance thread checks the idle ones.
Keycloak does limit how long it waits for an answer, but the limit only starts once a connection has been used. When the
database's server died just before a check, the thread ended up waiting on a connection that had never been used. Linux
takes very long to give up on one of those. Nothing opened new connections in the meantime, and a
[known bug in the pool](https://github.com/agroal/agroal/issues/214) made waiting logins spin instead of failing.

To prove it, the kill was timed to one second before the check. Without a limit, one of the two surviving Keycloak instances got stuck
(1 run). With one, none did (3 runs). The fix is a single database setting in
[keycloak.yaml](../gitops/keycloak/keycloak.yaml), `socketTimeout=2`, which counts from the moment a connection is opened.

## One server took DNS and the web with it

Killing one ordinary server stopped all name lookups and all web pages, although two servers were left.

K3s starts one copy of its DNS service and one web router, and both were running on that server. Kubernetes waits 5 minutes
before it starts a program somewhere else, in case the server comes back.

Now every server has its own copy of both. Programs ask the DNS on their own server first. For web traffic HAProxy picks the
server, because it notices a dead one long before Kubernetes does.

## The healthy database that shut itself down

Moving the PostgreSQL primary takes a while, so the first idea was to shorten the limits. It worked, and logins came back sooner.
Then a test killed an etcd leader on a server that had nothing to do with the database, and logins stopped anyway.

The PostgreSQL primary has to renew its lock through Kubernetes every few seconds, and stops itself if it can't. During the election,
a renewal took longer than the shortened limit.

I restored the default limit and accepted the longer pause during database failover.

## Signed-in users who got stuck

With one of the three Keycloak instances offline, new logins carried on as if nothing had happened. Some people who were already signed in
got no answer for a long time.

By default, Keycloak caches each session on a few of its copies, and the survivors kept asking the dead one. Its `stateless`
feature keeps sessions only in the database. That costs some extra queries, and now a dead Keycloak is hardly noticed.

## A restore that locked everyone out

The first restore brought back all the data, and then no Keycloak could connect to it.

The database operator had made up the password itself. To the operator a restored database is a new one, so it made up
another. Ansible provides the password now, and it is the same before and after. `./lab disaster` tests the whole way back,
up to a working login.

## Locked out by a security fix

The first load balancer to be hardened refused every SSH login, and didn't start again after that. It had to be rebuilt.

Two rules were to blame. One disables logins for accounts numbered below 1000, because those are normally system accounts.
Lima numbers its account like the one on the Mac, which is 501. The other added a temporary setup disk to the list of disks
that must be there at boot.

Both are in [exceptions.txt](../hardening/exceptions.txt) now. `./lab harden` also works on one machine at a time, checks the
boot list before it restarts anything, and runs the full health check before it moves on.

## An empty file that stopped updates

Long after a kill test had passed, one service was still not getting changes from Git.

The server had died in the same second that Argo CD was writing its copy of the repository. It left a 0-byte index file
behind, and Argo CD never repairs its copy. Keeping that copy in memory solves it, since every restart then begins with a
fresh one.

## An account that only one server knew

After the directory servers had been restarted one by one, the health check failed: the two no longer had the same content.

Copying a change had failed while one of them was restarting, and Samba waits 5 minutes before it tries again. If the first
server had died within those 5 minutes, the change would have been gone. It tries again after 30 seconds now.

## Servers that couldn't find their own cluster

In the version without internet, the servers could no longer look up names in their own cluster. It was easy to miss, because
containers still could.

The firewall rule that refuses all traffic to the outside had caught more than it should. The address of a Kubernetes service
exists nowhere on the network, so to that rule it looked like the internet. The cluster's two internal ranges are allowed on
the servers now. The kill test's DNS client found this one, after the health check had passed.

## Tests that were wrong

Some of the bad numbers were the test's own fault.

A restore once looked very slow because the laptop fell asleep halfway. The test now compares two clocks, one of which stops
during sleep, and throws the result away if they disagree.

A run reported 13 lost logins that had only got no answer in time. "Lost" and "couldn't be checked" are counted separately
now.

Restoring etcd looked faster than it was, because the clock stopped before all three servers could vote again. A server that
has just joined only copies data at first, so the test now asks etcd itself.

Those results are still in [tests/results](../tests/results), and [the measurements](../tests/measurements.md) say which ones
the tables leave out.
