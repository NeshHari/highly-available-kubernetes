# How it works

Clients reach Keycloak through a virtual IP on two load balancers. Three Kubernetes servers run Keycloak and its database. The staff
directory and the backups are kept outside the cluster.

![The eight machines and what runs on each](pictures/machines.svg)

## The machines

| Machine | CPUs | Memory | Runs |
|---|---|---|---|
| `lb1`, `lb2` | 2 | 2&nbsp;GiB | HAProxy, Keepalived |
| `cp1`, `cp2`, `cp3` | 4 | 8&nbsp;GiB | K3s with etcd, Traefik, Keycloak, PostgreSQL |
| `dc1`, `dc2` | 2 | 2&nbsp;GiB | Samba, in a container |
| `backup` | 2 | 2&nbsp;GiB | SeaweedFS |

**Load balancers.** Clients connect to the virtual IP `192.168.104.250`. Keepalived assigns it to one load balancer, which
announces itself to the other every 0.3 seconds over VRRP. The standby takes the address after about three missed announcements, or as
soon as Keepalived on the active machine finds that HAProxy has stopped.

**Kubernetes servers.** All three are configured alike. Each is an etcd member and runs a Traefik, a Keycloak and a PostgreSQL
instance. etcd needs two of its three members to agree on every change, and PostgreSQL needs a replica to confirm every write. The cluster
therefore survives the loss of one server, but not of two.

**Directory and backup servers.** They are outside Kubernetes, so that staff accounts and backups are still there if the cluster has to be
rebuilt.

## The path of a staff login

![The messages sent during one staff login](pictures/login-path.svg)

1. The client opens a TLS connection to the virtual IP. HAProxy forwards it to a server that passes its health checks. It checks every server
   twice a second and stops using one after two failures.
2. HAProxy doesn't decrypt the connection. Traefik on the chosen server has the certificate and terminates TLS.
3. Traefik prefers the Keycloak instance on its own server, which avoids a second network hop.
4. Keycloak looks up the user and checks the password over LDAPS. This request goes through HAProxy too, which picks a working
   directory server. Keycloak doesn't store the password.
5. Keycloak writes the session to the PostgreSQL primary, which confirms the write once a replica has it.
6. Keycloak answers the client. By then the session is on two servers.

For a local account, step 4 is a database query. The clients in the failover tests use Keycloak's token endpoint instead of its login page, but take
the same path through the machines.

Step 5 depends on a single PostgreSQL primary, so [losing its server](failures.md#why-the-database-waits) causes the longest outage.

## Where state is kept

| State | Kept in | If one machine is lost |
|---|---|---|
| Local users, sessions, Keycloak's settings | PostgreSQL, on three servers | If it held the primary, a replica is promoted |
| Kubernetes objects | etcd, on three servers | The other two continue, and elect a new leader if necessary |
| Staff names, passwords and groups | Samba, on two servers | The other server has everything except changes that hadn't been replicated yet |
| Application configuration | Git | Unaffected |
| Machine configuration | Ansible, in this repository | Unaffected. A replacement is provisioned from it |
| Keys and passwords | The state directory on the operator's Mac. What the cluster uses is also in Kubernetes Secrets | The state directory [isn't backed up](security.md#remaining-risks). Kubernetes Secrets are in etcd and its snapshots |

Traefik, HAProxy and Argo CD keep no state of their own that has to be restored.

## How configuration changes are applied

![Ansible sets up the machines, and Argo CD deploys the applications from Git](pictures/changes.svg)

**Ansible** configures the operating systems and K3s. It also installs what the cluster needs before Argo CD can work: Traefik's
settings, extra CoreDNS instances, the secrets, and Argo CD itself. `./lab provision` applies all of it and can be repeated.

Some steps run on all machines at once, such as the package source, the firewall and SSH. The load balancers, the directory servers and K3s itself
are set up one machine at a time, so that a repeat doesn't take both load balancers or two etcd members down together.

**Argo CD** deploys everything under [gitops](../gitops), including its own later updates. It has a read-only key for this repository, and
it undoes changes that somebody makes by hand to the objects it manages. There are three exceptions:

- It ignores the backup settings of the running database. A restored database archives to a new folder, whose name isn't in Git.
- While a database is being restored, its automatic syncing of Keycloak is paused. It would otherwise create an empty database.
- Keycloak imports its realms only once. Editing a realm in Git later has no effect until the realm is deleted and imported again.
