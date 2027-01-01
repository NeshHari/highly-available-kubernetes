# Design decisions

## Kubernetes

### Three K3s servers with embedded etcd

etcd needs a majority of its members for every change, so three is the smallest cluster that survives the loss of one. Running etcd
inside K3s saves three more machines.

**Cost:** etcd shares its disk with Keycloak's database, so heavy writes there could slow down etcd too.

### CoreDNS and Traefik on every server

K3s runs one instance of each by default. When I powered off the server they were on, both were
[down for six minutes](lessons.md#one-server-took-dns-and-the-web-with-it). Now HAProxy picks a server, and the Traefik there handles the
connection. Pods prefer the CoreDNS on their own node.

**Cost:** two more instances of each, and a CoreDNS that has failed can still be chosen until Kubernetes marks it as not ready.

### The official K3s Ansible collection

I use [k3s-ansible](https://github.com/k3s-io/k3s-ansible) to join servers and to upgrade them one at a time. The version is pinned in [requirements.yml](../ansible/requirements.yml).

## Load balancing

### HAProxy and Keepalived on two machines

Clients use one virtual IP, whichever load balancer holds it. After a failed load balancer returns, it stays on standby, which
avoids a second interruption. The pair talks over unicast VRRP, so it works on networks without multicast, and the firewall can allow a single
peer.

**Cost:** two more machines to maintain, and only one of them handles client connections at a time.

### TLS passes through the load balancers

HAProxy forwards encrypted connections without opening them, so the login site's private key is only inside Kubernetes.

**Cost:** HAProxy can't route or retry individual HTTP requests. It sees only connections.

## PostgreSQL

### Synchronous replication that never falls back

A commit is confirmed only after one of the two replicas has it, so no confirmed write exists on a single server. If no replica is available,
PostgreSQL waits instead of accepting writes that it could lose.

**Cost:** every commit waits for the network and a second disk. If only one instance is left, commits wait for a replica and logins stop.

### CloudNativePG's default lease timings

The primary has 10 seconds to renew its lease, and once a failover has started, the replica waits until the lease has been unchanged for 15. In four
earlier power cuts with shorter values, the gap in logins was 29 to 39 seconds. But with the same values
[a healthy primary shut down](lessons.md#a-healthy-database-shut-itself-down) during an etcd election.

**Cost:** the longest gap in logins is 39 to 66 seconds when the primary's server fails.

### The database talks to the Kubernetes API on its own server

Through the usual service address, a PostgreSQL instance could be connected to the API of a server that has just failed.

**Cost:** if K3s stops on a server, the PostgreSQL instance there can't renew its lease, even if the other two servers are fine.

## Keycloak

### Sessions stored only in PostgreSQL

By default, Keycloak caches sessions on particular instances. After one had failed,
[some refreshes got no answer for 47 seconds](lessons.md#signed-in-users-got-no-answer). The `stateless` feature removes that cache.

**Cost:** every request that needs a session reads it from PostgreSQL, so refreshes fail for as long as Keycloak can't complete its queries. In
the last 40 tests, all the logins that had succeeded could be refreshed again afterwards. Restoring a backup is different: it also takes the sessions back to an earlier state.

### Synchronous session commits

By default, Keycloak doesn't wait until PostgreSQL has made a session durable, so a crash can undo the newest logins.
[Run 40](../tests/results/failover.jsonl#L40) reported three lost logins, and I turned on synchronous commits before the next run.

**Cost:** each login waits for the replica as well.

### Short database timeouts

When a server loses power, a read that is waiting for its PostgreSQL gets no error and [can block for minutes](lessons.md#nobody-could-log-in-after-a-failover).
Three separate limits end that: 2 seconds for a read that receives no data, 2 seconds for opening a connection, and 5 seconds for a whole transaction.

**Cost:** a query fails if PostgreSQL sends nothing for two seconds, for instance while it is still looking for the first row. I didn't test
large reports or database migrations.

## Staff directory

### Samba as an Active Directory domain controller

I wanted Keycloak to use a directory over LDAPS, as it would with Active Directory, without a Windows licence. RHEL's Samba packages don't include
the domain controller, so it runs in a container built from Fedora's packages.

**Cost:** the container needs the `SYS_ADMIN` capability to store Windows permissions, so nothing else runs on those two machines. The lab
exercises only accounts, groups, password checks and replication.

### Keycloak checks every staff password with the directory

Keycloak reads users from the directory and never stores their passwords. An account that is blocked in the directory should therefore fail its next
password check, as soon as the directory server in use knows about the block. I haven't tested that, or what happens to sessions that the user
already has. The requests go through HAProxy, which leaves out a failed directory server.

**Cost:** staff can't log in while both directory servers are down.

## Backups

### SeaweedFS on its own machine

Backups have to survive the loss of the whole cluster, so they are on a machine outside it. SeaweedFS is a single binary with the S3 API that the
backup tools of PostgreSQL and K3s expect.

**Cost:** there is only one. [If its disk is lost](backups.md#if-the-backup-server-fails), so are PostgreSQL's backups.

### Separate keys, and a new folder after each restore

PostgreSQL and etcd have a key each, for their own storage bucket. A restored database writes to a new folder, so it never overwrites the backup it
came from.

**Cost:** old folders have to be removed by hand.

### Argo CD pauses during a restore

Argo CD would otherwise see that the database is missing and create an empty one. If a restore fails, syncing stays paused until somebody finishes it.

## Configuration and secrets

### Ansible up to Argo CD, Git from there

Ansible configures the operating systems, K3s and what Argo CD itself needs. Applications come from Git, where every change has a history, and
Argo CD corrects manual changes. The cluster needs its Git remote to receive changes, but not to keep running.

### No secrets in Git

`./lab setup` creates the secrets in a directory on the operator's Mac, and Ansible distributes them. I didn't want to run a vault for a lab.

**Cost:** that directory isn't backed up, and there is no record of who used a secret.

## Hardening

### Fixes from RHEL's own security guide

`./lab harden` runs the remediation that comes with the guide, on one machine at a time. It stops if a machine's boot list or SSH configuration is
invalid, if the machine doesn't come back after its restart, or if the health check of the lab fails.

**Cost:** rules such as the one that turns off IP forwarding would break Kubernetes, so each scan still reports them as failed.
[exceptions.txt](../hardening/exceptions.txt) lists them with the reasons.

### Both STIG and CIS Level 2

The first lab follows both profiles, which conflict in places. STIG requires rsyslog to run, for example, while CIS allows only one active logging
service. I followed STIG there. Neither profile can pass completely.

### Old audit logs are overwritten

STIG keeps every audit log and halts the machine when the disk is full. All machines log at a similar rate, so several could halt together. Here the
oldest records are lost instead, because there is no central log server.

## Installing without internet

### Every server holds every image

The images from the public registries are imported on all three Kubernetes servers, so there is no registry that has to be highly available too.

**Cost:** more disk space on each server, and every new image has to be copied to all of them.

### The load balancers serve Git and time

Both services have to survive the loss of a machine. Git uses the virtual IP, which already does. For the time, every other machine follows both load
balancers.

**Cost:** more software on the two machines that every client can reach.

### Bundles are signed with OpenSSH

RHEL and macOS include OpenSSH, so checking a signature needs no other software. The list of trusted keys has to be brought in once, separately.

**Cost:** when a signing key is replaced, somebody has to change the list of trusted keys by hand on every offline machine that opens bundles.

## Test environment

### Lima virtual machines on one Mac

They are free, can be controlled from a script, and can be stopped without a shutdown.

**Cost:** all eight share one power supply, one disk and one network, so the faults of separate hardware can't be tested.

### RHEL installed from its DVD

A kickstart file builds one disk image, and all packages come from the same DVD. The machines never have to be registered.

**Cost:** no security updates until a newer DVD is used.

## Timing settings

| Setting | Default | Here | Risk of the shorter value |
|---|---|---|---|
| K3s: etcd election timeout | 5&nbsp;s | 1&nbsp;s | Needless elections on a slow disk or network |
| Kubernetes: time until a silent node is `NotReady` | [50&nbsp;s](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-controller-manager/) | 10&nbsp;s | A server that freezes for 10 seconds can trigger a failover |
| Keepalived: VRRP announcements | [1&nbsp;s](https://keepalived.readthedocs.io/en/stable/configuration_synopsis.html) | 0.3&nbsp;s | A short network pause can move the virtual IP |
| HAProxy: connect timeout and health checks | [None, 2&nbsp;s](https://docs.haproxy.org/3.0/configuration.html) | 0.5&nbsp;s | A slow server can be left out |
| Keycloak: transaction timeout | [5&nbsp;min](https://www.keycloak.org/server/all-config) | 5&nbsp;s | Slow queries fail |
| PostgreSQL driver: read without data | [None](https://jdbc.postgresql.org/documentation/use/) | 2&nbsp;s | Slow queries fail |
| PostgreSQL: replica looks for the new primary | [5&nbsp;s](https://www.postgresql.org/docs/18/runtime-config-replication.html#GUC-WAL-RETRIEVE-RETRY-INTERVAL) | 1&nbsp;s | A little more work while waiting |
| Samba: retry after failed replication | 5&nbsp;min | 30&nbsp;s | A little more traffic |

## If a Keycloak update gets stuck

This is for a rolling update that has stopped halfway. Keycloak's operator
[decides for each change](https://www.keycloak.org/operator/rolling-updates) whether the pods can be replaced one at a time. If they can't, it stops all
three first, and these steps don't apply.

In a rolling update, the StatefulSet replaces one pod at a time and waits until each one is ready. A pod that isn't ready can hold up the rest,
[even if the fix is already in the new configuration](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/#forced-rollback).

1. `./lab kubectl describe keycloak login --namespace=keycloak` shows the operator's conditions, including which kind of update it chose.
2. `./lab kubectl get pods --namespace=keycloak --label-columns=controller-revision-hash` shows which pod isn't ready, and which revision each pod has.
3. `./lab kubectl describe pod --namespace=keycloak POD` and `./lab kubectl logs --namespace=keycloak POD` show why.
4. If that pod has the new revision, the new configuration may be the cause. Correct it in Git, let Argo CD apply it, and check that
   `./lab kubectl get statefulset login --namespace=keycloak --output=yaml` shows the correction.
5. If the other two pods are ready, delete the one that isn't with `./lab kubectl delete pod --namespace=keycloak POD`. It should return with the
   newest configuration.
