---
hide:
  - navigation
  - toc
---

<div class="tour" markdown>

<div id="stage" data-view="all" markdown>
![The eight machines and what runs on each](pictures/machines.svg)
</div>

<div class="steps" markdown>

<section class="step" data-view="all" markdown>

# Highly available Keycloak on Kubernetes

I built a login service on eight RHEL 10 virtual machines on one Mac, and powered off each of them in turn.

**Losing the server with the PostgreSQL primary interrupted logins for 44 to 64 seconds, or up to 66 for staff accounts. Losing any
other machine interrupted them for at most 1.9 seconds, or 2.3 for staff.**

These are the longest gaps between successful logins in 15 power cuts. After each of the last 40 test runs, every login that had
succeeded was still valid. 27 of those runs included staff accounts.
{ .second }

[Test results](#test-results){ .go .first } [Code on GitHub](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

By [Nesh Hari](https://github.com/NeshHari){ rel="author" }. Built with K3s, Ansible and Bash.
{ .byline }

[Switch one off in the model](#stage){ .tour-link }
{ .down .with-model }

</section>

<div class="lead" markdown>

Two load balancers, three Kubernetes servers, two directory servers and a backup server. Press a power button to switch one off.

</div>

<section class="step" data-view="front" markdown>

## Two load balancers share one IP address

All traffic goes to a virtual IP that Keepalived assigns to one load balancer. The active one announces itself to the standby every
0.3 seconds.

After about three missed announcements, the standby takes the address. Clients keep using the same URL.

</section>

<section class="step" data-view="servers" markdown>

## A login passes through three services

Traefik terminates TLS, Keycloak checks the password, and PostgreSQL stores the session. etcd isn't part of that path. It holds the
state of the Kubernetes cluster.

I put CoreDNS and Traefik on every server after [one power cut had taken both offline](lessons.md#one-server-took-dns-and-the-web-with-it).

</section>

<section class="step" data-view="database" markdown>

## Replacing the primary takes about a minute

PostgreSQL has one primary, which confirms a write only after a replica has it too.

When its server loses power, Kubernetes first has to notice. A replica is then chosen, and waits until the old primary hasn't renewed its
lease for 15 seconds.

[Timeline of a 60-second outage](failures.md#why-the-database-waits)

</section>

<section class="step" data-view="accounts" markdown>

## Staff passwords stay in a directory

Two Samba domain controllers hold the staff accounts. Keycloak checks each staff password against them over LDAPS and doesn't store
it.

HAProxy checks both controllers twice a second and stops using one that doesn't answer.

</section>

<section class="step" data-view="backups" markdown>

## Restoring a deleted database

Replicas repeat a deletion, so getting data back takes an older copy. PostgreSQL and etcd are backed up to a separate machine.

I deleted all three PostgreSQL instances at once. The restore took 67 to 142 seconds, including a new full backup and a successful login.
The last 10 to 27 seconds of writes hadn't reached the backup server and were lost.

[How the restore works](backups.md#how-the-database-comes-back)

</section>

</div>
</div>

<div class="rest" markdown>

<div class="band" markdown>
<div class="head" markdown>

## Test results { #test-results }

24 runs on the finished, hardened system. Each figure is the longest gap between two successful requests in a run.

Local logins use an account stored in Keycloak, and staff logins one from the directory.

[Method and every run](failures.md)

</div>
<div class="body" markdown>

<p class="key"><span><span class="tape" aria-hidden="true"><i></i></span> Staff logins succeed</span> <span><span class="tape" aria-hidden="true"><i class="no"></i></span> Longest gap</span> <span>Each strip is 80 seconds</span></p>

<section class="run" data-stop="primary" markdown>

### Server with the PostgreSQL primary powered off

<span>Local logins <b>44–64&nbsp;s</b></span> <span>Staff logins <b>44–66&nbsp;s</b></span> <span>Session refreshes <b>44–66&nbsp;s</b></span>
[6 runs](failures.md#primary-off)
{ .gaps }

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:66"></i><i style="flex-grow:6"></i></div>

</section>

<section class="run" markdown>

### The same server cut off from the network

<span>Local logins <b>39–64&nbsp;s</b></span> <span>Staff logins <b>39–64&nbsp;s</b></span> <span>Session refreshes <b>39–63&nbsp;s</b></span>
[7 runs](failures.md#network-cut)
{ .gaps }

The old primary confirmed no write while it was cut off, and all 6,938 writes that were confirmed in these runs were in the database at
the end.

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:64"></i><i style="flex-grow:8"></i></div>

</section>

<section class="run" data-stop="balancer" markdown>

### Active load balancer powered off

<span>Local logins <b>1.0–1.9&nbsp;s</b></span> <span>Staff logins <b>1.2–2.3&nbsp;s</b></span> <span>Session refreshes <b>1.3–2.5&nbsp;s</b></span>
[3 runs](failures.md#balancer-off)
{ .gaps }

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:2.3"></i><i style="flex-grow:69.7"></i></div>

</section>

<section class="run" markdown>

### HAProxy killed on the active load balancer

<span>Local logins <b>1.2–1.3&nbsp;s</b></span> <span>Staff logins <b>1.6&nbsp;s</b></span> <span>Session refreshes <b>1.3–1.4&nbsp;s</b></span>
[2 runs](failures.md#haproxy-killed)
{ .gaps }

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:1.6"></i><i style="flex-grow:70.4"></i></div>

</section>

<section class="run" data-stop="server" markdown>

### Server with a PostgreSQL replica powered off

<span>Local logins <b>up to 0.6&nbsp;s</b></span> <span>Staff logins <b>up to 0.7&nbsp;s</b></span> <span>Session refreshes <b>0.7–2.3&nbsp;s</b></span>
[2 runs](failures.md#replica-off)
{ .gaps }

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:0.7"></i><i style="flex-grow:71.3"></i></div>

</section>

<section class="run" data-stop="directory" markdown>

### One directory server powered off

<span>Local logins <b>none</b></span> <span>Staff logins <b>1.2–2.3&nbsp;s</b></span> <span>Session refreshes <b>none</b></span>
[3 runs](failures.md#directory-off)
{ .gaps }

<div class="tape" aria-hidden="true"><i style="flex-grow:8"></i><i class="no" style="flex-grow:2.3"></i><i style="flex-grow:69.7"></i></div>

</section>

<section class="run" data-stop="backup" markdown>

### Backup server powered off

<span>Local logins <b>none</b></span> <span>Staff logins <b>none</b></span> <span>Session refreshes <b>none</b></span>
[1 run](failures.md#backup-off)
{ .gaps }

New backups wait until it returns.

<div class="tape" aria-hidden="true"><i style="flex-grow:80"></i></div>

</section>

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## Faults and fixes

[Incident notes, with run numbers](lessons.md)

</div>
<div class="body faults" markdown>

<details name="fault" open markdown>
<summary>Logins stayed down after the database had recovered</summary>
<div class="answer" markdown>

**Probable cause** A routine check of an unused database connection hung on the dead server. Keycloak's read timeout applies only once
a connection has been used.

**Fix** `socketTimeout=2` in the JDBC settings limits every read. The fault didn't return in three runs that tried to provoke it.

</div>
</details>

<details name="fault" markdown>
<summary>One server took DNS and web routing down with it</summary>
<div class="answer" markdown>

**Cause** K3s starts a single CoreDNS pod and a single Traefik pod. Both were on the server I stopped.

**Fix** Both now run on every server.

</div>
</details>

<details name="fault" markdown>
<summary>A healthy PostgreSQL primary shut itself down</summary>
<div class="answer" markdown>

**Cause** I had shortened the primary's lease to speed up failover. An etcd election then delayed one renewal beyond the new limit.

**Fix** I went back to the default lease settings and accepted the longer outage.

</div>
</details>

<details name="fault" markdown>
<summary>Signed-in users got no answer while new logins worked</summary>
<div class="answer" markdown>

**Cause** Each session was cached on particular Keycloak instances, and the others kept asking the one that was down.

**Fix** Keycloak's `stateless` feature, which keeps sessions only in PostgreSQL.

</div>
</details>

<details name="fault" markdown>
<summary>A restore brought back the data and locked out Keycloak</summary>
<div class="answer" markdown>

**Cause** CloudNativePG treats a restored database as a new one, so it generated a new password.

**Fix** Ansible sets the password, which is now the same before and after a restore.

</div>
</details>

<details name="fault" markdown>
<summary>A hardening rule blocked SSH to a load balancer</summary>
<div class="answer" markdown>

**Cause** The rule disables accounts with a UID below 1000. The account that Lima creates for SSH has UID 501.

**Fix** A documented exception. Hardening now also checks each machine before it starts the next.

</div>
</details>

<details name="fault" markdown>
<summary>Argo CD stopped updating one application</summary>
<div class="answer" markdown>

**Cause** The Git index in Argo CD's clone of the repository was empty, probably because a power cut had interrupted a write.

**Fix** The clone is kept in memory and downloaded again with each new Pod.

</div>
</details>

<details name="fault" markdown>
<summary>Replication failed between the directory servers</summary>
<div class="answer" markdown>

**Cause** One server was restarting when the other tried to send it a change. Samba waits five minutes before it tries again.

**Fix** The retry interval is now 30 seconds.

</div>
</details>

<details name="fault" markdown>
<summary>Servers couldn't reach their own cluster's DNS</summary>
<div class="answer" markdown>

**Cause** The firewall rule that rejects internet traffic also rejected the cluster's internal service addresses.

**Fix** The rule now allows the Pod and Service networks.

</div>
</details>

<details name="fault" markdown>
<summary>Argo CD couldn't fetch Git after an offline install</summary>
<div class="answer" markdown>

**Cause** Offline, Argo CD reads the repository over SSH through an account called `git`. My list of accounts allowed to log in over SSH
left it out.

**Fix** The account is on the list, and an install now fails if Argo CD can't read the repository.

</div>
</details>

<details name="fault" markdown>
<summary>The tests recorded wrong results</summary>
<div class="answer" markdown>

**Cause** The Mac slept during one restore, which added minutes to its time. Separately, a check that got no answer was counted as a lost
login.

**Fix** The restore timer rejects a run in which the Mac slept, and unchecked logins have their own count.

</div>
</details>

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## Implementation

[Design decisions and trade-offs](decisions.md)

</div>
<div class="body" markdown>

<section class="skill" markdown>

### Ansible and Bash

`./lab` creates the machines, and Ansible configures them. Hardening works through one machine at a time and checks the whole lab before
the next.

[Map of the code](code.md) [Ansible code](../ansible)
{ .checks }

</section>

<section class="skill" markdown>

### Kubernetes and GitOps

K3s with embedded etcd on three servers. Argo CD deploys the applications from Git and corrects drift in the fields it manages.

[How it works](how-it-works.md) [GitOps code](../gitops)
{ .checks }

</section>

<section class="skill" markdown>

### Keycloak and PostgreSQL

Synchronous replication puts every confirmed write on two servers. If only one PostgreSQL instance is left, writes and logins stop.

[Database failover](failures.md#why-the-database-waits) [Keycloak code](../gitops/keycloak)
{ .checks }

</section>

<section class="skill" markdown>

### Linux hardening

In OpenSCAP scans, the machines passed 50 to 51% of the CIS Level 2 checks before hardening and 93 to 95% afterwards.

[Security](security.md) [Rules skipped, with reasons](../hardening/exceptions.txt)
{ .checks }

</section>

<section class="skill" markdown>

### Backup and recovery

Separate tests delete all three PostgreSQL instances, or the etcd data on all three servers, and restore them from the backup server.

[Backups](backups.md) [Restore test](../tests/disaster.sh)
{ .checks }

</section>

<section class="skill" markdown>

### Installing without internet

All eight machines can be installed from one signed bundle and the RHEL DVD, behind a firewall that rejects traffic to the internet. The Mac
that runs Ansible needs its own tools beforehand.

[Without internet](offline.md) [Offline code](../offline)
{ .checks }

</section>

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## What the tests don't cover

</div>
<div class="body" markdown>

All eight machines shared one laptop's power, disk and network, and most failures were tested one to three times. I didn't test failing
disks, packet loss, clock drift or heavy load. The lab has [no fencing](failures.md#no-fencing).

[Measurements and excluded runs](../tests/measurements.md) · [Raw results](../tests/results)

</div>
</div>

<div class="close" markdown>

## Run the lab

It needs an Apple Silicon Mac with 34 GiB of memory to spare, a fork of the repository and the RHEL DVD. Rocky Linux works
too, without the DVD. After [the setup](run-it.md), these commands start the eight machines, configure them, make a first backup,
run the health check, and power off the server with the PostgreSQL primary:

```bash
./lab up
./lab provision
./lab backup
./lab verify
./lab failover database
```

[Full instructions](run-it.md){ .go .first } [Code on GitHub](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

</div>
</div>
