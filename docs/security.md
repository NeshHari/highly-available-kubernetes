# Security

I hardened the machines with the fixes from RHEL's own security guide. In OpenSCAP scans, they passed 50 to 51% of the CIS Level 2 checks before
and 93 to 95% afterwards. These counts don't establish compliance with CIS or STIG. [Remaining risks](#remaining-risks)

## Scan results { #hardening-results }

`./lab scan` runs OpenSCAP with the guide from the RHEL DVD, and `./lab harden` applies the guide's fixes for the rules that failed.

**CIS Level 2, server profile.** These are the eight machines [installed offline](offline.md), which were hardened for this profile only.
[The results](../tests/results/hardening.jsonl#L58-L73) list every rule that failed.

| Machines | Before | After, of 397 checks |
|---|---|---|
| Load balancers | 200 (50%) | 378 (95%) |
| Backup server | 201 (51%) | 378 (95%) |
| Directory servers | 199 and 201 (50 and 51%) | 375 and 377 (94 and 95%) |
| Kubernetes servers | 197 (50%) | 368 (93%) |

**STIG.** The first lab was hardened for STIG and then for CIS Level 2 as well. The "after" scans ran once both were done, and
[their results](../tests/results/hardening.jsonl#L50-L57) hold only the counts. In [the CIS scans](../tests/results/hardening.jsonl#L42-L49) of
those machines, the "after" counts were the same as above.

| Machines | Before | After, of 405 checks |
|---|---|---|
| Load balancers | 166 (41%) | 355 (88%) |
| Backup server | 167 (41%) | 355 (88%) |
| Directory servers | 165 and 167 (41%) | 353 and 355 (87 and 88%) |
| Kubernetes servers | 161 (40%) | 349 (86%) |

In all of these scans, `dc1` failed two rules more than `dc2`. In the lab that was installed offline, they were the rules that look for files without
a known owner or group. I haven't traced which files those are.

## How hardening is applied

`./lab harden` changes one machine at a time. Before a restart it validates `/etc/fstab` and the SSH configuration, and runs the health check of the
whole lab. The same check has to pass after the restart, before the next machine is changed. I added this after
[a rule had blocked SSH](lessons.md#a-security-fix-blocked-ssh-logins) to the first load balancer.

[hardening/exceptions.txt](../hardening/exceptions.txt) lists every rule that is skipped, with the reason:

| Reason | Example |
|---|---|
| It would break Kubernetes | Turning off IP forwarding, which Pod traffic needs |
| It would lock out Ansible | Asking for a password with every `sudo` |
| It would reduce availability | Halting a machine when its audit log is full. The logs grow at about the same rate, so several machines could halt together |
| STIG and CIS disagree | Whether ordinary users may read the cron files. I follow CIS on that one |
| It needs something that the lab lacks | Smart card readers, a central log server, or FIPS mode, which has to be chosen at installation |

## Credentials

`./lab setup` creates the cluster token, the passwords, a certificate authority, the two backup keys and the certificates of the backup and
directory servers. The Git key comes from `./lab gitkey`, or offline from `./lab provision`. They are all stored outside the repository, in the
operator's state directory.

Ansible copies them to the machines and the cluster that need them. That includes the authority's private key, which cert-manager uses inside the
cluster to issue the certificates of Keycloak and PostgreSQL. K3s encrypts Kubernetes secrets before it writes them to etcd, and `./lab verify`
checks that this is on.

| Credential | Access |
|---|---|
| Argo CD's Git key | Reads this repository |
| PostgreSQL's backup key | Reads and writes the `database` bucket |
| etcd's backup key | Reads and writes the `cluster` bucket |
| Keycloak's directory account | An ordinary directory user, with no added rights. Keycloak uses it to look up staff |

## Network access

Every machine runs firewalld and has SELinux set to enforcing. The table lists the connections that the lab's own firewall rules are there for, and
"anywhere" means any host that can reach the lab's network. It isn't a full list of what gets through: firewalld's predefined zones also accept a
few standard services. `firewall-cmd --list-all-zones` shows the rules in force on a machine.

| Destination | Port | Allowed from | What the service asks for |
|---|---|---|---|
| Load balancers | 443, HTTPS | Anywhere | Nothing for Keycloak's public pages, and a password or token for the rest |
| Load balancers | 80, HTTP | Anywhere | Nothing. Traefik answers 404. HAProxy's health check accepts anything but a server error |
| Load balancers | 6443, Kubernetes API | Anywhere | A client certificate or token. HAProxy's health check has neither, and accepts a 401 as a sign of life |
| Load balancers | 636, directory over TLS | Kubernetes servers | Directory credentials |
| Load balancers | VRRP | The other load balancer | Nothing |
| Directory servers | 636, directory over TLS | Load balancers | Directory credentials |
| Directory servers | All | The other directory server | Kerberos for replication, which uses changing ports |
| Backup server | 8333, S3 over TLS | Kubernetes servers | A backup key |
| Kubernetes servers | 6443, etcd and the other ports that K3s uses between servers | Each other and the load balancers | Depends on the service. The Pod network itself doesn't encrypt traffic |
| Kubernetes servers | 80 and 443 | Anywhere | The same as on the load balancers. K3s publishes these ports ahead of firewalld's rules |
| Every machine | 22, SSH | Anywhere | The lab's SSH key |

Offline, the load balancers also serve the time on port 123, and Git over SSH with Argo CD's own key.

HAProxy passes TLS connections through and holds no private key for the login site. As long as clients check the certificate, a compromised load
balancer can cut or redirect connections but not read them. Keycloak connects to PostgreSQL and to the directory over TLS, and checks their certificates.

## Remaining risks

- **Updates.** Packages come from the DVD and the machines aren't registered with Red Hat, so security fixes arrive only with a newer DVD.
- **Backups on disk.** They are encrypted in transit but not at rest. PostgreSQL's key can also delete its backups, because that is how old
  ones are removed.
- **Secrets on one Mac.** The state directory isn't backed up. The certificate authority's key and several passwords are also Kubernetes Secrets, so
  encrypted copies are in the etcd snapshots. But restoring a snapshot takes the original K3s token and the backup key from the state directory.
- **Plain HTTP inside the cluster.** Traefik talks to Keycloak without TLS. The traffic normally stays on one server, but crosses
  the network if that server's Keycloak is down.
- **No central logging.** Each machine keeps only its own audit log.
- **Directory passwords never expire.** I turned expiry off so that the lab's logins don't stop after 42 days.
- **An old HAProxy inside Argo CD.** Its manifest pins version 3.0.8, which isn't the one on the load balancers. Only Pods in the cluster can
  reach it.
