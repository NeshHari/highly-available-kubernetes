# Design decisions

Every choice here has a price. These tables give the reason for each one and what it costs.

## The cluster

| Decision | Why | Trade-off |
|---|---|---|
| Three K3s servers with embedded etcd | etcd needs a majority, so three is the smallest cluster that survives losing one | Losing two servers stops writes |
| The official K3s Ansible installer, pinned | It is maintained and handles upgrades; the project's own work is in load balancing, hardening and failure testing | Its behaviour has to be reviewed when upgrading |
| etcd replaces a dead leader after about 1 second instead of K3s's 5 | Changes to Kubernetes pause for less time when the leader dies | A slow disk or network could trigger needless elections, so check this before using it on weaker hardware |
| A server is called dead after 10 silent seconds, not 50 | The database moves only after its server is declared dead | A server frozen for 10 seconds causes a needless move |
| A copy of cluster DNS on every server, and each server asks its own first | With one copy, losing its server stopped DNS for everyone, because Kubernetes waits 5 minutes before moving programs | Three copies use more memory. If only the DNS program crashes, lookups on that server fail until it restarts |
| A web router on every server that handles only traffic sent to that server, with HAProxy choosing the server | HAProxy notices a dead server much sooner than Kubernetes does | If the router on one server is down, that server takes no web traffic |

## Load balancing

| Decision | Why | Trade-off |
|---|---|---|
| Two load balancers sharing a virtual IP (HAProxy and Keepalived) | Clients keep one address when a load balancer dies | Two more machines to patch |
| Keepalived talks directly to its peer instead of multicast | Works on networks that block multicast, and the firewall can allow one address | Each peer must be listed |
| A repaired load balancer doesn't take the virtual IP back | Avoids a second interruption | The active machine isn't always the same one |
| HAProxy gives a server 0.5 seconds to answer, then tries another | A dead server no longer holds up requests | A server that is only slow may be skipped |
| Load balancers check on each other every 0.3 seconds | The standby takes over quickly | A long pause on the network could move the address needlessly |

## The database

| Decision | Why | Trade-off |
|---|---|---|
| Three PostgreSQL copies, and a write counts only once two have it | Losing a server never loses a confirmed write | Every write waits for a second server |
| The database's lock and the controllers keep their default limits (10 and 15 seconds) | When an etcd leader dies, a write can hang for 7 seconds. With a limit of 6, a healthy database shut itself down | Moving the main database takes longer |
| The database and its operator use the Kubernetes API on their own server | Losing another server can't cut them off | If K3s on that server stops, so does their access |

## Logging in

| Decision | Why | Trade-off |
|---|---|---|
| Keycloak keeps login state only in the database (stateless mode) | Cached sessions made users wait for a dead Keycloak | More work for the database |
| Keycloak gives up on a silent database after about 6 seconds | Waiting 5 minutes blocked its threads, and two of three copies never recovered | A single slow query over 5 seconds fails |
| Keycloak also gives up on an unused database connection, after 2 silent seconds | Its own limit only starts when a connection is first used. A routine check of an unused one waited on a dead server, and nobody could log in | If the database takes over 2 seconds to answer such a check, Keycloak reconnects for nothing |
| Keycloak starts from the image its server already has | The operator's default asks the public registry at every start, so a registry failure could keep Keycloak down | A changed image under the same version number would go unnoticed |

## Staff accounts

| Decision | Why | Trade-off |
|---|---|---|
| Staff accounts live in a Samba directory, which works like Windows Active Directory | Most companies already have one. Samba is free, and Windows Server is not | Samba covers most of what Windows does, not all |
| Two directory servers on machines of their own, outside the cluster | Either can die, and a broken cluster can't take the directory with it | Two more machines |
| Samba runs in a container built from Fedora's packages | Red Hat leaves the domain controller out of RHEL's Samba | The container needs one extra right (SYS_ADMIN) to store Windows permissions, so nothing else runs on those machines |
| Keycloak reaches the directory through the load balancers | They skip a dead server. With a list of its own, Keycloak would wait for the dead one at every login | The load balancers must be up for staff to log in, as for everything else |
| Keycloak only reads the directory, and asks it to check every password | One place to add, change or block a person | Nobody on the staff can log in while both directory servers are down |
| Directory servers retry a failed copy after 30 seconds | Samba's default is 5 minutes, so a change made during a restart could be lost with the server it was made on | Slightly more traffic between the two |

## Backups and restores

| Decision | Why | Trade-off |
|---|---|---|
| Backups go to S3 storage on a machine outside the cluster | Three copies don't help if a mistake or an attacker destroys all three | One more machine, and it is a single copy itself. Losing it loses the backups, not the service |
| SeaweedFS for that storage | Free licence (Apache 2.0), in use since 2014, and one small program | Far less common in companies than Amazon S3, though the settings are the same |
| The database sends its changes at least once a minute, plus a full copy every night | A disaster that destroys all three copies loses about a minute at most | More small files to store |
| etcd is copied every hour | Nearly everything in it can also be rebuilt from Git and Ansible | Restoring it goes back up to an hour |
| Two keys for the backups, one for the database and one for the cluster | A stolen database key can't touch the cluster's copies | Two keys to look after |
| A restored database writes its backups to a new folder | It can never overwrite the backup it came from | Old folders have to be cleaned up by hand |
| Ansible provides the database password | One made up by the database changed during a restore, and locked all three Keycloaks out | The password has to be kept safe outside the cluster too |
| Argo CD is paused during a restore, and stays paused if it fails | It would see a missing database and create an empty one | After a failed restore, someone has to finish it or switch Argo CD back on |

## Changes and secrets

| Decision | Why | Trade-off |
|---|---|---|
| Argo CD installs everything inside the cluster from Git | Git shows what should be running, and Argo CD undoes manual changes | The cluster needs to reach GitHub to change, though not to keep running |
| Argo CD keeps its copy of Git in memory | A killed server left a half-written copy on disk, which Argo CD never repairs | It reads the whole repository again after every restart |
| Secrets are created on the operator's computer and handed over by Ansible | No secret is ever in Git, even encrypted | A new cluster needs that computer, or a copy of its state folder |

## Hardening

| Decision | Why | Trade-off |
|---|---|---|
| Hardening uses the fixes that ship with RHEL's own security guide, one machine at a time | The guide is maintained and tested by others, and a bad fix can only take down one machine | Its fixes assume a normal server, so every skipped one is listed with a reason in `hardening/exceptions.txt` |
| A machine is only restarted if its boot list is valid and login still works | One fix locked us out of a load balancer and stopped it from starting, so it had to be rebuilt | It can't catch every bad fix, which is why the others must be healthy first |
| The machines are hardened against two checklists, STIG and CIS Level 2 | Companies ask for one or the other, and each covers things the other leaves out | They disagree in a few places, so neither can reach 100%. The file of exceptions says which one we follow |
| Old audit logs are overwritten when they reach their limit | Keeping all of them fills the disk, and the same checklist then wants the machine switched off. Every copy would stop at about the same time | Without a central log server, the oldest records are lost |

## Without internet

| Decision | Why | Trade-off |
|---|---|---|
| Offline, every server holds every image | A registry would be one more thing that has to stay up | 1.4 GB more on each server, and a new version has to be copied to all of them |
| Offline, both load balancers serve Git and the time | They already have to be up for anything to work, and share an address that moves | More runs on the two machines that everyone can reach |
| Bundles are signed with OpenSSH | Every server can already check that, so nothing new has to be trusted first | The signing key has to be kept safe on the connected side |

## Test machines and tests

| Decision | Why | Trade-off |
|---|---|---|
| RHEL installed from its DVD by a kickstart file, with the DVD as the package source | Every machine starts from the same known disk, and nothing needs a Red Hat login | No security updates until a newer DVD is used |
| Lima virtual machines | Free, scriptable, and can be killed without warning | All run on one computer, so this can't prove survival of a hardware failure |
| The failure test writes data instead of checking a port | A write needs etcd's majority, so it proves the cluster still works | Each write takes time, which limits precision |

## If a Keycloak update gets stuck

Kubernetes replaces the copies one at a time and waits for each to be healthy. A copy that was already unhealthy then
blocks the very update that would fix it, while the others keep serving. Delete that one pod, and it returns with the
new settings.
