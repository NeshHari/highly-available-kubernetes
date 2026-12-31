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

A Keycloak login service on eight RHEL 10 virtual machines, built by [Nesh Hari](https://github.com/NeshHari) with Kubernetes,
Ansible and Bash. I switched off each of the eight in turn while test clients kept logging in and writing to the cluster, then
checked that every confirmed login and the newest confirmed write were still there. The final runs lost none. Four earlier runs
counted lost logins, and the [measurements](tests/measurements.md#about-the-numbers) say why.

New logins stop when the PostgreSQL primary dies and resume once a replica takes over. The [website](https://neshhari.github.io/highly-available-kubernetes/) has a 3D
model of the lab where you can switch machines off and watch this happen.

I also cut the primary's server off from the network while it kept running, which is how two databases can end up accepting
different writes. In [seven runs](tests/measurements.md#a-server-cut-off-from-the-network), the old primary confirmed nothing
after the cut, and last answered as the primary 20 to 46 seconds before a replica did. This is one of them, sped up where the
corner says so:

<p align="center">
  <img src=".github/split.gif" width="400" alt="A recording of the test. Server 1 loses its network and stops confirming writes. Logins fail until Server 2 takes over 30 seconds later. Afterwards all 1,059 confirmed writes are still there.">
</p>

The lab can also be built without internet, from one signed file and the RHEL DVD. [One script](https://neshhari.github.io/highly-available-kubernetes/offline/#a-delivery-from-start-to-finish)
installed all eight machines that way, hardened them, broke them and updated them, without any help from me on the way.

## How it's built

![The eight machines and what runs on each](docs/pictures/machines.svg)

| Part | Job |
|---|---|
| HAProxy | Sends connections to healthy servers |
| Keepalived | Moves one shared address between the two load balancers |
| K3s and etcd | Kubernetes, with an etcd member on each of the three servers |
| Traefik | Terminates HTTPS and passes requests to Keycloak |
| Keycloak | Handles logins, on three instances |
| PostgreSQL, run by CloudNativePG | Stores users and sessions, and confirms a write once two servers have it |
| Samba | Holds staff accounts on two Active Directory-compatible domain controllers |
| Argo CD | Installs everything in the cluster from [gitops](gitops) and reverts manual changes |
| SeaweedFS | Stores backups over S3, on a machine outside the cluster |

In an OpenSCAP scan after hardening, the machines passed 93 to 95% of the CIS Level 2 checks and 86 to 88% of the STIG checks.
I left some rules alone on purpose, and [gave a reason for each](hardening/exceptions.txt).

## Run it

You need an Apple Silicon Mac with 34 GB of memory to spare, [Lima](https://lima-vm.io), [uv](https://docs.astral.sh/uv/) and
the RHEL 10.3 ARM DVD. The DVD is free with a Red Hat account. To use Rocky Linux instead, with no account, put `LAB_OS=rocky`
before each command.

```bash
./lab setup       # pinned tools, keys and passwords, all outside this folder
./lab image       # turn the DVD into a disk for virtual machines
./lab up          # start eight of them
./lab provision   # build everything with Ansible
./lab verify      # is it healthy, redundant and backed up?
./lab failover lb database directory   # now break it
./lab failover split                   # cut the main database off from the network
```

Argo CD also needs a Git key. The [full instructions](https://neshhari.github.io/highly-available-kubernetes/run-it/) cover that and the rest of the setup.

## What the tests cover

The tests show how the software recovers when a machine stops. I ran most failures one to three times, with all eight machines
on one laptop and one backup server. I didn't test failing hardware, slow disks or an unreliable network. The raw times are in
[tests/measurements.md](tests/measurements.md).

## Read more

- [Test results](https://neshhari.github.io/highly-available-kubernetes/#test-results): what users saw when each machine stopped
- [Faults and fixes](https://neshhari.github.io/highly-available-kubernetes/lessons/): eleven problems the tests found, and how I fixed them
- [How it works](https://neshhari.github.io/highly-available-kubernetes/how-it-works/): one login, from browser to database
- [When something dies](https://neshhari.github.io/highly-available-kubernetes/failures/#why-the-database-waits): why the database waits before taking over
- [Security](https://neshhari.github.io/highly-available-kubernetes/security/): hardening, secrets and the remaining risks
- [Backups](https://neshhari.github.io/highly-available-kubernetes/backups/): what a restore recovers and what it loses
- [Without internet](https://neshhari.github.io/highly-available-kubernetes/offline/): a whole air-gapped delivery, from install to update
- [Design decisions](https://neshhari.github.io/highly-available-kubernetes/decisions/): why I chose each part

## Repository layout

| Path | Contents |
|---|---|
| [lab](lab) | Bash script that runs everything below |
| [ansible](ansible) | Setup for all eight machines |
| [gitops](gitops) | Manifests that Argo CD installs in the cluster |
| [tests](tests) | Scripts that kill machines, destroy the database and check what survived |
| [offline](offline) | Files for building the signed offline bundle |
| [image](image) | Kickstart file that turns the RHEL DVD into a VM disk |

## Licence

Copyright © 2026 Nesh Hari, under the [MIT licence](LICENSE). The fonts and icons have their own licences. So do RHEL and the
programs that the scripts download, none of which are in this repository. The [credits](https://neshhari.github.io/highly-available-kubernetes/credits/) list them all.
