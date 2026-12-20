# How it works

![The eight machines and what runs on each](pictures/machines.svg)

## The machines

Two **load balancers** are the front door. They share one IP address, 192.168.104.250, and only one of them has it at any
moment. Keepalived on each machine tells the other "I'm still here" every 0.3 seconds. When the messages stop, or HAProxy
itself dies, the other machine takes the address. Clients keep using the same one.

Three **servers** run Kubernetes. All three are equal: each holds a full copy of etcd, where Kubernetes keeps everything it
knows, and each runs its own Traefik, Keycloak and PostgreSQL. Three is the smallest number that survives losing one,
because etcd and PostgreSQL both need a second machine to confirm a write.

Two **directory servers** hold the staff accounts, and one **backup machine** holds copies of everything that can't be
rebuilt. These sit outside the cluster on purpose. If Kubernetes breaks completely, the accounts and the backups are still
there to rebuild it with.

| Machine | CPUs | Memory | Runs |
|---|---|---|---|
| `lb1`, `lb2` | 2 | 2 GB | HAProxy, Keepalived |
| `cp1`, `cp2`, `cp3` | 4 | 8 GB | K3s, and everything inside Kubernetes |
| `dc1`, `dc2` | 2 | 2 GB | Samba, in a container |
| `backup` | 2 | 2 GB | SeaweedFS |

## One login, step by step

![The messages sent during one staff login](pictures/login-path.svg)

1. The browser connects to the shared address. HAProxy picks a server that answered its last health check. It checks each
   one twice a second, and skips it after two failures.
2. HAProxy passes the connection on without opening it. Traefik, on the chosen server, has the certificate and ends HTTPS.
3. Traefik prefers the Keycloak on its own server. That keeps the number of machines involved in one login small.
4. For staff, Keycloak asks a directory server whether the password is right. The question goes back through the load
   balancers, so a dead directory server is skipped here too. Keycloak never stores the password.
5. Keycloak saves the login in the main copy of PostgreSQL. That copy waits until a second server has it as well.
6. Only then does the browser get its answer. This is why a login that you saw succeed is still there after a crash.

Step 5 is also the weak spot. There is only one main copy at a time, and replacing it safely takes
[some patience](failures.md#why-the-database-waits).

## Where state lives

Knowing what may be thrown away makes the rest of the design easier to follow.

| What | Where it lives | If a server dies |
|---|---|---|
| Users, sessions, Keycloak's settings | PostgreSQL, three copies | A replica takes over |
| Everything Kubernetes knows | etcd, three copies | Another leader is chosen |
| Staff names, passwords, groups | Samba, two copies | The other one answers |
| What should run in the cluster | Git | Nothing to do |
| How the machines are set up | Ansible, in this repository | Run it again |
| Keys and passwords | A private folder on the operator's computer | Nothing to do |

Keycloak, Traefik, HAProxy and Argo CD keep nothing of their own that matters. They can be killed at any time.

## How a change gets there

![Ansible sets up the machines, and Argo CD fills the cluster from Git](pictures/changes.svg)

There are two ways in, and which one to use depends on where the thing runs.

**On a machine:** Ansible. `./lab provision` connects over SSH and brings every machine to the state the roles describe.
Running it a second time changes nothing, apart from K3s's own installer, which always reports a change. Load balancers,
directory servers and Kubernetes servers are each set up one at a time, so running it again never interrupts a whole group.

**Inside Kubernetes:** Git. Argo CD reads the [gitops](../gitops) folder from GitHub and makes the cluster match it. There is
no `kubectl apply` in daily use. If someone changes a setting by hand, Argo CD puts it back.

Ansible installs Argo CD once and gives it a key that can only read this one repository. After that, Argo CD even keeps
itself up to date from the same folder.

Next: [what happens when something dies](failures.md).
