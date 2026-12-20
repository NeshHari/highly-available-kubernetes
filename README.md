# Highly available Kubernetes

What happens to a company's login service when one of its machines dies without warning?

A project by [Nesh Hari](https://github.com/NeshHari).

This repository builds one on eight RHEL 10 machines, then kills them one at a time while people keep logging in. Ansible and
Bash do all of the building, testing and restoring.

## How it fits together

![The eight machines and what runs on each](docs/pictures/machines.svg)

| Part | What it does here |
|---|---|
| HAProxy and Keepalived | Spread connections over healthy servers, and share one address between two machines |
| K3s and etcd | Kubernetes, with its own database on all three servers |
| Traefik | Ends HTTPS and passes requests to Keycloak |
| Keycloak | The login service, three copies |
| PostgreSQL, run by CloudNativePG | Holds users and sessions. A write counts only when two servers have it |
| Samba | Staff accounts. It speaks the same language as Windows Active Directory |
| Argo CD | Installs everything inside the cluster from [gitops](gitops), and undoes changes made by hand |
| SeaweedFS | S3 storage for backups, on a machine outside the cluster |

[How it works](docs/how-it-works.md) follows one login through all of them.

## What happens when something dies

| What stops | What happens |
|---|---|
| A server with no special job | The other two carry on |
| A directory server | The other one checks the passwords |
| The active load balancer, or only HAProxy on it | The other one takes the shared address |
| The server with the main database | Logins pause until another copy can [safely take over](docs/failures.md#why-the-database-waits) |
| All three database copies | They are restored from the backup machine. The newest changes, not yet sent, are lost |

Each of these was tested by really switching it off. No confirmed login or write was lost when a machine died.

In a security scan, the machines pass 93 to 95% of the CIS Level 2 checks and 86 to 88% of the STIG ones. There is a written
reason for each rule left alone. The whole platform also installs without internet, from one signed file and the RHEL DVD.

## Try it

You need an Apple Silicon Mac with 34 GB of memory to spare, [Lima](https://lima-vm.io),
[uv](https://docs.astral.sh/uv/) and the free RHEL 10.3 ARM DVD. Without a Red Hat account, use Rocky Linux instead by
putting `LAB_OS=rocky` before each command.

```bash
./lab setup       # pinned tools, keys and passwords, all outside this folder
./lab image       # turn the DVD into a disk for virtual machines
./lab up          # start eight of them
./lab provision   # build everything with Ansible
./lab verify      # is it healthy, redundant and backed up?
./lab failover lb database directory   # now break it
```

[Run it yourself](docs/run-it.md) has the full steps, including the Git key that Argo CD needs.

## Documentation

| Page | Read it for |
|---|---|
| [How it works](docs/how-it-works.md) | The machines, the path of a login, and how a change gets there |
| [When something dies](docs/failures.md) | What takes over, and why the database waits |
| [What broke](docs/lessons.md) | Ten problems the tests found |
| [Security](docs/security.md) | Hardening, secrets, encryption, and what is still missing |
| [Backups](docs/backups.md) | What is copied, how a restore works, what it loses |
| [Without internet](docs/offline.md) | The signed file, and what replaces GitHub, registries and time servers |
| [Run it yourself](docs/run-it.md) | Every step and command |
| [Map of the code](docs/code.md) | Where to find things, and where to change them |
| [Design decisions](docs/decisions.md) | Each choice, its reason and its price |
| [Words used here](docs/glossary.md) | Plain explanations of the technical terms |
| [Credits](docs/credits.md) | Whose work this stands on, and under which licences |

## What this can't show

All eight machines run on one laptop. The tests show how the software recovers, but say nothing about failing hardware
or a split network. The backup machine exists only once. Most failures were tested one to three times, so treat the
results as examples and not as guarantees. The raw times are in [tests/measurements.md](tests/measurements.md).

## Licence

Copyright © 2026 Nesh Hari, under the [MIT licence](LICENSE). The fonts and icons have licences of their own, and so do RHEL and
the programs that the scripts download, none of which are part of this repository. [Credits](docs/credits.md) lists them all.
