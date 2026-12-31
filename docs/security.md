# Security

I hardened one machine at a time and tested a login after each restart. The [remaining risks](#remaining-risks)
include unencrypted backups on disk and a plain HTTP hop inside the cluster.

## Hardening

`./lab scan` runs an OpenSCAP scan on each machine using the guide supplied with RHEL. `./lab harden` then applies
the guide's own fixes for whatever failed. The guide has several checklists, and the machines are hardened against two of them.

First STIG, with 405 checks:

| Machines | Passed on a fresh install | Passed after hardening |
|---|---|---|
| Load balancers | 166 | 355 (88%) |
| Kubernetes servers | 161 | 349 (86%) |
| Backup server | 167 | 355 (88%) |
| Directory servers | 165 and 167 | 353 and 355 (87 and 88%) |

Then CIS Level 2 for servers, with 397 checks. STIG had already covered three quarters of it:

| Machines | Passed with STIG alone | Passed after hardening for CIS too |
|---|---|---|
| Load balancers | 299 | 378 (95%) |
| Kubernetes servers | 293 | 368 (93%) |
| Backup server | 299 | 378 (95%) |
| Directory servers | 297 and 299 | 375 and 377 (94 and 95%) |

Later I installed all eight machines again [without internet](offline.md#a-delivery-from-start-to-finish) and hardened them
straight for CIS Level 2. Between 197 and 201 checks passed on the fresh install, and exactly the numbers above afterwards.
[The results](../tests/results/hardening.jsonl) name every rule that failed.

These are scan results. They don't certify the machines as compliant.

The fixes are applied to one machine at a time. Before each restart, the boot list must be valid and the rest of the platform
healthy, and afterwards a user must be able to log in. I added these checks after
[a fix blocked SSH to the first load balancer](lessons.md#a-security-fix-blocked-ssh-logins).

### What is left alone, and why

[hardening/exceptions.txt](../hardening/exceptions.txt) lists every skipped rule with its reason. They fall into five groups:

| Group | Example |
|---|---|
| It would break Kubernetes | Turning off forwarding between network interfaces, which containers need |
| It would lock Ansible out | Asking for a password with every `sudo` |
| It would hurt availability | Switching a machine off when its audit log is full. All logs fill at the same pace, so all machines could stop together |
| The two profiles disagree | Where the login message is kept, and whether ordinary users may read the files for scheduled jobs |
| It needs something this setup doesn't have | Smart card readers, a central log server, FIPS mode chosen at install time |

## Secrets

`./lab setup` creates every key and password on the operator's computer, in a folder outside the repository. Ansible hands
each one to the place that needs it. None is in Git, not even encrypted.

Inside the cluster they become Kubernetes secrets, and K3s encrypts those before writing them to etcd. `./lab verify` checks
that this is still switched on.

Each key opens as little as possible:

| Key | What it can do |
|---|---|
| Argo CD's Git key | Read this one repository |
| The database's backup key | Use the `database` folder on the backup server |
| etcd's backup key | Use the `cluster` folder there |
| Keycloak's directory account | Look people up |

## Who can talk to whom

Every machine runs a firewall and has SELinux enforcing, including for containers.

| To | Port | Who may connect | Encrypted |
|---|---|---|---|
| Load balancers | 443 (web) | Anyone | Yes |
| Load balancers | 80 (web) | Anyone, but no site is served there | No |
| Load balancers | 6443 (Kubernetes) | Anyone with a valid key | Yes |
| Load balancers | 636 (directory) | Only the Kubernetes servers | Yes, up to the directory server itself |
| Directory servers | 636 | Only the load balancers | Yes |
| Backup server | 8333 (S3) | Only the Kubernetes servers | Yes |
| Kubernetes servers | 6443, etcd and the rest of K3s | Each other and the load balancers | Yes, except traffic between containers |
| Every machine | 22 (SSH) | Anyone with the right key | Yes |

HAProxy never opens an encrypted connection. It has no certificate and no key, so someone who takes over a load balancer
still can't read passwords. Keycloak checks the certificates of the database and the directory itself.

## Remaining risks

- The packages come from the DVD and the machines aren't registered, so fixes arrive only with a newer DVD.
- Argo CD ships with an old HAProxy, version 3.0.8, which has critical holes that are already fixed upstream. It can only be
  reached from inside the cluster.
- Backups are encrypted on their way, but not on disk. The database's key can also delete old copies, because that is how
  they are cleaned up. Whoever steals it could delete all of them.
- One operator's computer holds every secret. A team would want a vault, and a second person who can reach it.
- There is no central logging. Each machine keeps its own audit log.
- Traefik talks to Keycloak over plain HTTP. That traffic normally stays on one server, but crosses the network if the
  Keycloak next to it is down. Kubernetes doesn't encrypt traffic between containers by itself.
- The load balancers can be bypassed. Ports 80 and 443 also answer on each server directly, because Kubernetes publishes them
  past the firewall's list. HTTPS still protects the content.
