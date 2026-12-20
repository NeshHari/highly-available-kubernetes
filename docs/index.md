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

[Nesh Hari](https://github.com/NeshHari){ .author rel="author" } · Platform engineering
{ .byline }

# Switch off a server. *Can you still log in?*

I built a Keycloak login service on eight RHEL 10 VMs with Kubernetes, Ansible and Bash.

I stopped one machine at a time. **Every confirmed login and write survived.** New logins paused when the PostgreSQL primary failed.

[Test results](#test-results){ .go .first } [Read the code](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

[Explore the architecture](#two-machines-share-one-address){ .tour-link }

</section>

<section class="step" data-view="front" markdown>

## Two machines share one address

Keepalived gives one load balancer the shared address. The other listens for its signal.

Switch off the active machine and the signal stops. The second machine takes the address. Users see a brief interruption and keep the same login URL.

</section>

<section class="step" data-view="servers" markdown>

## Three Kubernetes servers, four jobs each

Traefik handles HTTPS. Keycloak checks who you are. PostgreSQL stores your session. The fourth layer, etcd, holds the cluster’s configuration.

I put DNS and web routing on every server after [one failure took both offline](lessons.md#one-server-took-dns-and-the-web-with-it).

</section>

<section class="step" data-view="database" markdown>

## Why logins pause

Only the PostgreSQL primary accepts writes. It confirms a change once a second server has a copy.

If the primary goes quiet, it might still be running. A replica waits for the primary’s lock to expire before taking over. That pause keeps two servers from accepting conflicting writes.

[What happened when I shortened the wait](lessons.md#the-healthy-database-that-shut-itself-down)

</section>

<section class="step" data-view="accounts" markdown>

## Two directories check staff passwords

Staff accounts live on two Samba directory servers outside Kubernetes. Keycloak asks a directory to check the password and never stores it.

When one directory stops, the load balancers send every check to the other.

</section>

<section class="step" data-view="backups" markdown>

## When all three copies are gone

A replica copies mistakes too. I sent backups and database changes to a separate machine, then destroyed all three PostgreSQL copies.

After the restore, users could log in again. Changes that hadn’t reached the backup machine were lost.

[See the restore steps](backups.md#how-the-database-comes-back)

</section>

</div>
</div>

<div class="rest" markdown>

## Test results

Six clients kept working while I stopped one machine at a time. After each test I checked every confirmed login and write. [How the tests work](failures.md)

| What stopped | What users saw |
|---|---|
| One directory server | At most one slow staff login |
| The active load balancer or its HAProxy process | A short interruption while the shared address moved |
| A server without a primary or leader role | Little change as the other two handled requests |
| The etcd leader | A pause in Kubernetes updates during the election |
| The PostgreSQL primary’s server | New logins paused until a replica could safely take over |

**Test limits.** All eight virtual machines ran on one laptop. I ran most failures one to three times. The tests cover software recovery. Hardware failures and network partitions remain untested. [Raw results, including failed runs](../tests/measurements.md)
{ .limits }

## What I changed and why

<div class="proof" markdown>

<section markdown>

### [Keycloak failover](lessons.md#the-day-nobody-could-log-in)

PostgreSQL recovered but logins still hung. I traced it to an idle connection and set a timeout that applies from the moment the connection opens.

</section>

<section markdown>

### [Infrastructure security](security.md)

After hardening, the OpenSCAP scan showed 93–95% of CIS Level 2 checks and 86–88% of STIG checks passed. I documented exceptions and checked that logins still worked after each restart.

</section>

<section markdown>

### [Disaster recovery](backups.md#destroying-it-on-purpose)

I restored PostgreSQL and etcd in separate tests and verified a login each time. The database lost unsent changes. The single backup machine remains a point of failure.

</section>

<section markdown>

### [GitOps](how-it-works.md#how-a-change-gets-there)

Argo CD reads the repository with a read-only key and reverses manual changes. I moved its working copy into memory after a server failure left a corrupt Git index.

</section>

<section markdown>

### [Offline installation](offline.md)

Ansible and Bash build the platform from a signed file and the RHEL DVD. The offline setup replaces external registries, Git hosting and time servers.

</section>

</div>

## Explore the project

[Ten faults I found](lessons.md) · [Design decisions](decisions.md) · [Map of the code](code.md) · [Run the lab](run-it.md)

Built by [Nesh Hari](https://github.com/NeshHari). I’m looking for platform engineering, DevOps, DevSecOps and infrastructure security roles in Singapore.

[View the repository](https://github.com/NeshHari/highly-available-kubernetes){ .go .first } [Credits and licences](credits.md){ .go }
{ .ways }

</div>
