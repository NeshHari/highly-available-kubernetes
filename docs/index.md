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

# Switch off a server. People can still log in.

A company login service on eight machines, where nearly everything exists at least twice. Built with Ansible and
Kubernetes, then broken on purpose to see whether it holds.

By [Nesh Hari](https://github.com/NeshHari){ .author rel="author" }
{ .byline }

[See how it works](#two-machines-share-one-address){ .go .first } [Read the code](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

</section>

<section class="step" data-view="front" markdown>

## Two machines share one address

Everyone connects to the same address, and one load balancer holds it at a time. It keeps telling the other one "I'm still
here".

When that signal stops, the other one takes the address. Nobody has to change a setting or type a different name.

</section>

<section class="step" data-view="servers" markdown>

## Three servers, all the same

Each server runs everything a login needs. Traefik opens the encrypted connection, Keycloak checks who you are, PostgreSQL
remembers it, and etcd holds what Kubernetes knows.

So any one of them can go, and the other two still have all the parts.

</section>

<section class="step" data-view="database" markdown>

## One database copy is in charge

Two copies in charge would contradict each other, so there is only ever one. It sends each change to the others.

When it falls silent, nobody can tell whether it is dead or only cut off. The others wait until its lock has run out, and only
then does one take over. [Why the wait is worth it](failures.md#why-the-database-waits)

</section>

<section class="step" data-view="accounts" markdown>

## Staff accounts live elsewhere

Names and passwords stay in a directory that works like Windows Active Directory, on two machines outside the cluster.

Keycloak asks one of them at each staff login, and never stores the password. If one stops, the other answers.

</section>

<section class="step" data-view="backups" markdown>

## And if every copy is gone

Three copies protect against a dead machine, but not against a mistake. All three would copy the mistake.

That is why every change also goes to a machine outside the cluster. The tests destroy all three copies and bring them back
from there. [How a restore works](backups.md)

</section>

</div>
</div>

<div class="rest" markdown>

## What this project shows

<div class="proof" markdown>

<section markdown>

### [High availability](failures.md)

Load balancers, servers and directories were each switched off while people were logging in. No confirmed login was lost.

</section>

<section markdown>

### [Automation](code.md)

Ansible and Bash take it from an empty disk to a working login. Running them again changes nothing that is already right.

</section>

<section markdown>

### [Kubernetes and GitOps](how-it-works.md#how-a-change-gets-there)

Argo CD installs what is in Git, and undoes changes made by hand. Its own key can only read.

</section>

<section markdown>

### [Security](security.md)

RHEL with SELinux enforcing, hardened against two OpenSCAP profiles: 93 to 95% of the CIS Level 2 checks pass, and 86 to 88%
of the STIG ones. Every rule left alone has a written reason.

</section>

<section markdown>

### [Disaster recovery](backups.md)

All three copies of the database were destroyed, and so was the cluster's memory. Both came back from the backups.

</section>

<section markdown>

### [Work without internet](offline.md)

The whole platform also installs from one signed file and the RHEL DVD.

</section>

<section markdown>

### [Finding faults](lessons.md)

Testing turned up ten problems, including a healthy database that shut itself down. Each is written up with its cause and its
fix.

</section>

</div>

## When something dies

Each of these was tested by really switching it off. No confirmed login or write was lost when a machine
died.

| What stops | What happens |
|---|---|
| A server with no special job | The other two carry on |
| A directory server | The other one checks the passwords |
| The active load balancer, or only HAProxy on it | The other one takes the address |
| The server with the main database | Logins pause until another copy can safely take over |
| All three database copies | They are restored from the backup machine. The newest changes, not yet sent, are lost |

[More about each failure](failures.md)

## Fair questions

<div class="answers" markdown>

### Why these tools?

Each choice has its reason and its price written down. [Design decisions](decisions.md)

### What doesn't it prove?

All eight machines run on one computer, so the tests show how the software recovers, not how real hardware or a split
network behaves. Most failures were tested one to three times.

### Can I run it?

Yes, on an Apple Silicon Mac with 34 GB of memory to spare and the free RHEL DVD. [Every step](run-it.md)

</div>

## What it is made of

| Part | What it does here |
|---|---|
| HAProxy and Keepalived | Spread connections over healthy servers, and share one address between two machines |
| K3s and etcd | Kubernetes, with its own database on all three servers |
| Traefik | Ends HTTPS and passes requests to Keycloak |
| Keycloak | The login service, three copies |
| PostgreSQL, run by CloudNativePG | Holds users and sessions. A write counts only when two servers have it |
| Samba | Staff accounts, as in Windows Active Directory |
| Argo CD | Installs everything inside the cluster from Git |
| SeaweedFS | S3 storage for backups, on a machine outside the cluster |

Each of these is someone else's work. [Credits and licences](credits.md)

## Who made it

Designed and maintained by **Nesh Hari**, who also made
[XMonad Starter Kit](https://github.com/NeshHari/XMonad). Everything here is open source under the MIT licence.

[Nesh Hari on GitHub](https://github.com/NeshHari){ .go .first } [Read the code](https://github.com/NeshHari/highly-available-kubernetes){ .go }
{ .ways }

</div>
