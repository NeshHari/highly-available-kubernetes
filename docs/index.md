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

A platform engineering project by [Nesh Hari](https://github.com/NeshHari){ rel="author" }
{ .byline }

# Switch off a server. Can you still log in?

I built this Keycloak login service on eight RHEL 10 virtual machines with Kubernetes, Ansible and Bash, then switched off
each one in turn.

**The final runs lost no confirmed login or write.** New logins paused when the PostgreSQL primary failed.

[See the test results](#test-results){ .go .first } [Read the code](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

[See how it works](#two-machines-share-one-address){ .tour-link }

</section>

<section class="step" data-view="front" markdown>

## Two machines share one address

Keepalived gives one load balancer the shared address. The other listens for its signal.

When you switch off the active machine, the signal stops and the second machine takes the address. Users see a brief interruption and keep the same login URL.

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

[What happened when I shortened the wait](lessons.md#a-healthy-database-shut-itself-down)

</section>

<section class="step" data-view="accounts" markdown>

## Two directories check staff passwords

Staff accounts live on two Samba directory servers outside Kubernetes. Keycloak asks a directory to check the password and never stores it.

When one directory stops, the load balancers send every check to the other.

</section>

<section class="step" data-view="backups" markdown>

## When all three copies are gone

Replicas copy mistakes too, so I sent backups and database changes to a separate machine. Then I destroyed all three PostgreSQL copies.

After the restore, users could log in again. Changes that hadn’t reached the backup server were lost.

[See the restore steps](backups.md#how-the-database-comes-back)

</section>

</div>
</div>

<div class="rest" markdown>

<div class="band" markdown>
<div class="head" markdown>

## What users saw { #test-results }

Test clients kept logging in and writing while I stopped one machine at a time. Afterwards I checked that every confirmed login
and the newest confirmed write were still there. The final runs lost none, and [four earlier ones](../tests/measurements.md#about-the-numbers) are explained.

[How the tests work](failures.md)

</div>
<div class="body" markdown>

<section class="run" data-stop="directory" markdown>

### A directory server stops

At most one slow staff login, while the other directory took over.

<div class="tape" aria-hidden="true"><i style="flex-grow:14"></i><i class="slow" style="flex-grow:1"></i><i style="flex-grow:25"></i></div>

</section>

<section class="run" data-stop="server" markdown>

### A server without the PostgreSQL primary stops

Little change. The other two already had every service running.

<div class="tape" aria-hidden="true"><i style="flex-grow:40"></i></div>

</section>

<section class="run" data-stop="balancer" markdown>

### The active load balancer stops

A short interruption while the shared address moved to the other one.

<div class="tape" aria-hidden="true"><i style="flex-grow:14"></i><i class="no" style="flex-grow:2"></i><i style="flex-grow:24"></i></div>

</section>

<section class="run" data-stop="primary" markdown>

### The server with the PostgreSQL primary stops

New logins paused until a replica could safely take over.

<div class="tape" aria-hidden="true"><i style="flex-grow:14"></i><i class="no" style="flex-grow:16"></i><i style="flex-grow:10"></i></div>

</section>

<section class="run" markdown>

### The PostgreSQL primary is cut off from the network

It kept running but confirmed nothing more, and stopped by itself before a replica took over. New logins paused, as above.

[How I checked for two primaries](failures.md#when-the-network-splits)

<div class="tape" aria-hidden="true"><i style="flex-grow:14"></i><i class="no" style="flex-grow:16"></i><i style="flex-grow:10"></i></div>

</section>

<p class="key" aria-hidden="true"><span class="tape"><i></i></span> Logged in <span class="tape"><i class="slow"></i></span> Slow <span class="tape"><i class="no"></i></span> No login</p>

The strips are drawn to compare the failures and aren’t to scale. How long a pause lasts depends on the hardware.
{ .note }

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## Eleven faults found and fixed

Each began as something a user or a test noticed. Open one for its cause and fix.

[Read the full stories](lessons.md)

</div>
<div class="body faults" markdown>

<details name="fault" open markdown>
<summary>Nobody could log in, even though the database was back</summary>
<div class="answer" markdown>

**Cause** A maintenance thread in Keycloak was waiting for an answer on a connection that had never been used. Its time limit only started after the first use.

**Fix** One database setting, `socketTimeout=2`, which counts from the moment a connection opens.

[Read the full story](lessons.md#nobody-could-log-in-after-a-failover)

</div>
</details>

<details name="fault" markdown>
<summary>One server took DNS and every web page with it</summary>
<div class="answer" markdown>

**Cause** K3s starts one copy of its DNS service and one web router. Both were on the server I stopped.

**Fix** Every server now runs its own copy of both.

[Read the full story](lessons.md#one-server-took-dns-and-the-web-with-it)

</div>
</details>

<details name="fault" markdown>
<summary>A healthy database shut itself down</summary>
<div class="answer" markdown>

**Cause** Shorter lock limits sped up failover, but an etcd election outlasted them.

**Fix** I restored the default limits and accepted a longer pause.

[Read the full story](lessons.md#a-healthy-database-shut-itself-down)

</div>
</details>

<details name="fault" markdown>
<summary>People who were already signed in got no answer</summary>
<div class="answer" markdown>

**Cause** Keycloak cached each session on a few of its copies, and the survivors kept asking the dead one.

**Fix** Sessions are kept only in the database.

[Read the full story](lessons.md#signed-in-users-got-no-answer)

</div>
</details>

<details name="fault" markdown>
<summary>A restore brought the data back and locked everyone out</summary>
<div class="answer" markdown>

**Cause** The database operator treated the restored database as new, and gave it a new password.

**Fix** Ansible provides the password, so it is the same before and after.

[Read the full story](lessons.md#a-restore-locked-everyone-out)

</div>
</details>

<details name="fault" markdown>
<summary>A security fix blocked SSH to a load balancer</summary>
<div class="answer" markdown>

**Cause** One rule disables accounts numbered below 1000. The account used for SSH is number 501.

**Fix** A written exception, and hardening that checks each machine before moving to the next.

[Read the full story](lessons.md#a-security-fix-blocked-ssh-logins)

</div>
</details>

<details name="fault" markdown>
<summary>One service stopped getting updates</summary>
<div class="answer" markdown>

**Cause** The server died while Argo CD was saving its copy of Git, which left an empty index file.

**Fix** That copy is kept in memory, so every restart begins with a fresh one.

[Read the full story](lessons.md#an-empty-file-stopped-updates)

</div>
</details>

<details name="fault" markdown>
<summary>Two directory servers disagreed about an account</summary>
<div class="answer" markdown>

**Cause** A change failed to copy while one server was restarting, and Samba waited before trying again.

**Fix** It tries again much sooner.

[Read the full story](lessons.md#two-directory-servers-disagreed-about-an-account)

</div>
</details>

<details name="fault" markdown>
<summary>Servers couldn’t find their own cluster</summary>
<div class="answer" markdown>

**Cause** The firewall rule that blocks the internet also blocked the cluster’s internal addresses.

**Fix** The cluster’s two internal ranges are allowed.

[Read the full story](lessons.md#servers-couldnt-find-their-own-cluster)

</div>
</details>

<details name="fault" markdown>
<summary>An offline install stopped after the cluster itself</summary>
<div class="answer" markdown>

**Cause** The rule that limits SSH logins also locked out the account that serves Git without internet.

**Fix** That account is allowed too, and an install ends only when Argo CD has read Git.

[Read the full story](lessons.md#an-offline-install-could-never-finish)

</div>
</details>

<details name="fault" markdown>
<summary>The tests needed more careful timing</summary>
<div class="answer" markdown>

**Cause** The laptop fell asleep during a restore. Logins that got no answer in time were counted as lost.

**Fix** The tests check for sleep, and count “lost” and “couldn’t be checked” separately.

[Read the full story](lessons.md#the-tests-needed-more-careful-timing)

</div>
</details>

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## What I built, and where to check it

Each part links to a page that explains it and to its code.

[Why I chose each part](decisions.md)

</div>
<div class="body" markdown>

<section class="skill" markdown>

### Ansible and Bash

One command, `./lab`, runs everything. Ansible sets up all eight machines, and running it again leaves them as they are.

[Map of the code](code.md) [Ansible code](../ansible)
{ .checks }

</section>

<section class="skill" markdown>

### Kubernetes and GitOps

Three K3s servers behind HAProxy and Keepalived. Argo CD installs what is in Git and reverses manual changes.

[How it works](how-it-works.md) [GitOps code](../gitops)
{ .checks }

</section>

<section class="skill" markdown>

### Keycloak and PostgreSQL

Three copies of each. A login counts only once two servers have it, and staff passwords stay in the directory.

[Database failover](failures.md#why-the-database-waits) [Keycloak code](../gitops/keycloak)
{ .checks }

</section>

<section class="skill" markdown>

### Linux hardening

After hardening, an OpenSCAP scan showed 93 to 95% of CIS Level 2 checks and 86 to 88% of STIG checks passed. Every skipped rule has a written reason.

[Security](security.md) [List of exceptions](../hardening/exceptions.txt)
{ .checks }

</section>

<section class="skill" markdown>

### Disaster recovery

I destroyed the database and the cluster in separate tests, restored each from backup, and logged in again.

[Backups](backups.md) [Test script](../tests/disaster.sh)
{ .checks }

</section>

<section class="skill" markdown>

### Installing without internet

One signed file and the RHEL DVD replace the registries, GitHub and time servers.

[Without internet](offline.md) [Offline code](../offline)
{ .checks }

</section>

</div>
</div>

<div class="band" markdown>
<div class="head" markdown>

## What the tests cover

</div>
<div class="body" markdown>

The tests show how the software recovers when a machine stops. I ran most failures one to three times, with all eight virtual
machines on one laptop and one backup server. I didn't test failing hardware, slow disks or an unreliable network.

[All the raw results](../tests/measurements.md)

</div>
</div>

<div class="close" markdown>

## Build your own

The whole platform runs on one Apple Silicon Mac.

```bash
./lab setup       # tools, keys and passwords
./lab image       # turn the RHEL DVD into a disk
./lab up          # start eight machines
./lab provision   # build everything with Ansible
./lab failover lb database directory
```

[Run it yourself](run-it.md){ .go .first } [Read the code](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

</div>
</div>
