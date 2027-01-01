# Faults and fixes

Run numbers link to what the test clients recorded. The causes come from my notes on each fault, because the component logs aren't in the
repository.

| Fault | Found by |
|---|---|
| [Logins stayed down after the database had recovered](#nobody-could-log-in-after-a-failover) | Failover test |
| [One server took DNS and web routing down with it](#one-server-took-dns-and-the-web-with-it) | Failover test |
| [A healthy primary shut itself down](#a-healthy-database-shut-itself-down) | Failover test |
| [Signed-in users got no answer](#signed-in-users-got-no-answer) | Failover test |
| [A restore locked out Keycloak](#a-restore-locked-everyone-out) | Restore test |
| [A hardening rule blocked SSH](#a-security-fix-blocked-ssh-logins) | Hardening |
| [Argo CD stopped updating one application](#an-empty-file-stopped-updates) | After a failover test |
| [Replication failed between directory servers](#two-directory-servers-disagreed-about-an-account) | Health check |
| [Servers couldn't reach the cluster's DNS](#servers-couldnt-find-their-own-cluster) | Failover test, offline |
| [Argo CD couldn't fetch Git offline](#an-offline-install-could-never-finish) | Offline install |
| [The tests recorded wrong results](#the-tests-needed-more-careful-timing) | Checking odd numbers |

## Logins stayed down after the database had recovered { #nobody-could-log-in-after-a-failover }

In [run 60](../tests/results/failover.jsonl#L60) the PostgreSQL primary was replaced, but logins stayed down for about 16 minutes by my notes.
The login client stops 3 minutes after it was started, 117 seconds into the gap, so the record says 117 seconds and `"recovered":false`.

**Probable cause.** Keycloak checks its idle database connections every two minutes. Its read timeout applies to a connection only once it has
been used. If the primary's server died just before a check, the check could wait on an unused connection until Linux gave up on it. The
pool then opened no new ones. [A known bug in the pool](https://github.com/agroal/agroal/issues/214) may explain why logins kept waiting,
but I have no thread dump that proves it.

To provoke the fault, I timed the power cut to one second before the check:

| Setting | Result |
|---|---|
| No read timeout | By my notes, one of the two remaining Keycloak instances got stuck ([run 65](../tests/results/failover.jsonl#L65)) |
| `socketTimeout=2` | By my notes, neither got stuck. The gap in local logins was 35 to 39 seconds ([runs 66 to 68](../tests/results/failover.jsonl#L66-L68)) |

**Fix.** `socketTimeout` is a setting of the PostgreSQL JDBC driver, which ends any read that blocks for longer than two seconds. It's set in
[keycloak.yaml](../gitops/keycloak/keycloak.yaml).

## One server took DNS and web routing down with it { #one-server-took-dns-and-the-web-with-it }

After one power cut, the test's DNS lookups failed for 6 minutes and 3 seconds and its web requests for 6 minutes and 12
([run 30](../tests/results/failover.jsonl#L30)). The other two servers were still running.

**Cause.** K3s runs one CoreDNS pod and one Traefik pod by default, and both were on that server. Both had Kubernetes' default toleration, so
they were replaced only after their node had been unreachable for five minutes.

**Fix.** Traefik now runs as a DaemonSet, and CoreDNS has three replicas. `./lab verify` checks that they are on three different servers. Pods
prefer the CoreDNS on their own node, and HAProxy decides which Traefik gets a connection. In the same test, DNS then had no gap above 0.05 seconds,
and web requests had one of about half a second.

## A healthy primary shut itself down { #a-healthy-database-shut-itself-down }

I had shortened the primary's lease, and when I powered off its server, the gap in logins was 29 to 39 seconds
([runs 40 to 42](../tests/results/failover.jsonl#L40-L42)). Then
[run 45](../tests/results/failover.jsonl#L45) powered off the etcd leader, on a server that only had a replica, and logins still stopped for 22 seconds.

**Cause.** The primary renews its lease through the Kubernetes API. By my notes, the etcd election held up one renewal for about 7 seconds, and I
had reduced the limit from 10 seconds to 6. CloudNativePG stops a primary that misses the limit while another instance is unreachable, and the
replica on the lost server was.

**Fix.** I went back to the defaults. Losing the primary takes longer again. In the later power cuts on a server without it (runs 52 to
86), the longest gap in local logins was 2.1 seconds.

## Signed-in users got no answer { #signed-in-users-got-no-answer }

With one of three Keycloak instances down, new logins worked, but some session refreshes got no answer for 47 seconds
([run 47](../tests/results/failover.jsonl#L47)).

**Cause.** By default, Keycloak caches each session on particular instances, and the others ask them for it. They kept asking the one that was gone.

**Fix.** Keycloak's `stateless` feature keeps sessions only in PostgreSQL. In the same test, the longest gap between refreshes is now 0.7 to 2.5
seconds. Each refresh costs a database query, and none can succeed while the database is down.

## A restore locked out Keycloak { #a-restore-locked-everyone-out }

After my first restore the data was back, but no Keycloak instance could connect to the database.

**Cause.** CloudNativePG had generated the database password. It treats a restored database as a new one and generated another, while Keycloak kept
using the first.

**Fix.** Ansible sets the password, so it stays the same. `./lab disaster` now ends with a login.

## A hardening rule blocked SSH { #a-security-fix-blocked-ssh-logins }

After hardening, the first load balancer refused every SSH login. It didn't boot after a restart either, and I had to rebuild it.

**Causes.** One rule disables accounts with a UID below 1000, which are normally system accounts. Lima gives its SSH account the same UID as the
user on the Mac, which is 501. Another fix added a temporary setup disk to `/etc/fstab`, and the machine couldn't boot without it.

**Fix.** Both rules are in [exceptions.txt](../hardening/exceptions.txt). `./lab harden` now works on one machine at a time. It validates
`/etc/fstab` and the SSH configuration before each restart, and runs the full health check before the next machine.

## Argo CD stopped updating one application { #an-empty-file-stopped-updates }

Some time after a failover test had passed, one application no longer picked up changes from Git.

**Probable cause.** The Git index in Argo CD's clone of the repository was 0 bytes long, and Argo CD doesn't repair a damaged clone. I think the
power cut interrupted a write.

**Fix.** The clone is kept in memory, so each new Pod downloads its own.

## Replication failed between directory servers { #two-directory-servers-disagreed-about-an-account }

After I had restarted the two directory servers one after the other, `./lab verify` reported failed replication between them.

**Cause.** One server had tried to send a change while the other was restarting. Samba waits five minutes before it tries again. Until then, the
change exists on one server only.

**Fix.** Samba now tries again after 30 seconds. Until the retry succeeds, a change can still be on one server only.

## Servers couldn't reach the cluster's DNS { #servers-couldnt-find-their-own-cluster }

In the offline lab, programs on the servers themselves couldn't reach the cluster's DNS service. Pods could, so the health check passed. The DNS
client of the failover test found the fault.

**Cause.** The firewall rule that rejects internet traffic lets only the lab's own subnet through. A Kubernetes service has an address
outside it.

**Fix.** The rule also allows the Pod network, `10.42.0.0/16`, and the Service network, `10.43.0.0/16`.

## Argo CD couldn't fetch Git offline { #an-offline-install-could-never-finish }

An early offline install worked only after I had fixed something by hand. When I repeated it from the start, it failed at the first backup,
because no database had been deployed.

**Cause.** Without internet, the load balancers serve the Git repository over SSH, through an account called `git`. The SSH configuration allowed
only the lab's main account. Provisioning had still reported success, because no step checked that Argo CD could read the repository.

**Fix.** The `git` account is allowed on the two load balancers, and provisioning waits until Argo CD has read the repository and created
its applications. I then repeated the whole installation on new machines with [one script](../tests/airgap.sh), without any fixes by hand.

## The tests recorded wrong results { #the-tests-needed-more-careful-timing }

**Sleep.** One restore took 435 seconds because the Mac went to sleep halfway. The restore test now also reads a clock that stops during sleep. If
the two differ by two seconds or more, it rejects the run.

**Unchecked logins.** Run 60 reported 13 lost logins, but the test also counted a check without an answer as a loss. "Lost" and "unchecked" have
separate counts now, and both have been zero since [run 61](../tests/results/failover.jsonl#L61-L100).

**etcd voting.** The first etcd restores looked faster than they were, because the clock stopped before all three servers could vote again. A new
member copies the data first and votes later. The test now asks etcd whether all three are voting members.

[Excluded runs](../tests/measurements.md#notes-on-single-runs)
