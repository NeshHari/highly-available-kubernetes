# Highly available Kubernetes

<p align="center">
  <a href="https://neshhari.github.io/highly-available-kubernetes/"><img src="docs/pictures/open-website.svg" width="380" alt="Open the live website"></a>
</p>

<a href="https://neshhari.github.io/highly-available-kubernetes/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/website-dark.gif">
    <img src=".github/website-light.gif" width="100%" alt="The website’s 3D model. The server with the main database is switched off, logins fail, another copy takes over, and logins return.">
  </picture>
</a>

I’m [Nesh Hari](https://github.com/NeshHari). I built a Keycloak login service on eight RHEL 10 virtual machines with
Kubernetes, Ansible and Bash, and then switched the machines off one at a time while test clients kept logging in.

**No confirmed login or write was lost in those tests.** New logins paused when the PostgreSQL primary failed.
[Switch off a machine yourself on the website](https://neshhari.github.io/highly-available-kubernetes/), where a 3D model shows what happens next.

## On the website

| If you want to know | Open |
|---|---|
| What users saw when each machine stopped | [Test results](https://neshhari.github.io/highly-available-kubernetes/#test-results) |
| What went wrong, and how I fixed it | [Ten faults and their causes](https://neshhari.github.io/highly-available-kubernetes/lessons/) |
| How one login travels through all of it | [How it works](https://neshhari.github.io/highly-available-kubernetes/how-it-works/) |
| Why the database waits before taking over | [When something dies](https://neshhari.github.io/highly-available-kubernetes/failures/#why-the-database-waits) |
| How the machines are hardened, and what is still missing | [Security](https://neshhari.github.io/highly-available-kubernetes/security/) |
| What a restore brings back, and what it loses | [Backups](https://neshhari.github.io/highly-available-kubernetes/backups/) |
| How it installs without internet | [Without internet](https://neshhari.github.io/highly-available-kubernetes/offline/) |
| Why each part was chosen | [Design decisions](https://neshhari.github.io/highly-available-kubernetes/decisions/) |

## What is in it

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

After hardening, an OpenSCAP scan shows the machines pass 93 to 95% of the CIS Level 2 checks and 86 to 88% of the STIG
checks. Every rule left alone has a [written reason](hardening/exceptions.txt).

## Where the code is

| Folder | What it holds |
|---|---|
| [lab](lab) | One Bash command that runs everything below |
| [ansible](ansible) | Sets up all eight machines |
| [gitops](gitops) | Everything inside the cluster, installed by Argo CD |
| [tests](tests) | Switches machines off, destroys the database, and checks what survived |
| [offline](offline) | Packs the signed file for a network without internet |
| [image](image) | Turns the RHEL DVD into a disk for virtual machines |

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

[Run it yourself](https://neshhari.github.io/highly-available-kubernetes/run-it/) has the full steps, including the Git key that Argo CD needs.

## What this can't show

All eight machines run on one laptop. The tests show how the software recovers, but say nothing about failing hardware
or a split network. There is only one backup server. Most failures were tested one to three times, so treat the
results as examples and not as guarantees. The raw times are in [tests/measurements.md](tests/measurements.md).

## Licence

Copyright © 2026 Nesh Hari, under the [MIT licence](LICENSE). The fonts and icons have licences of their own, and so do RHEL and
the programs that the scripts download, none of which are part of this repository. [Credits](https://neshhari.github.io/highly-available-kubernetes/credits/) lists them all.
