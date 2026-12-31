# Without internet

Banks, factories and government networks often have no connection to the internet, so everything an install needs has to be
carried in. Here that is one signed file and the RHEL DVD.

![How everything gets to machines without internet](pictures/offline.svg)

## Two commands

On the side with internet, pack everything into one signed file:

```bash
./lab bundle
```

Carry it across. On the offline side, name the file and the list of people you trust to make one:

```bash
export LAB_OFFLINE=yes
export LAB_BUNDLE=lab-1234567.tar
export LAB_TRUSTED_SIGNERS=trusted-signers
./lab provision
```

The packing is done by a separate tool, [airgap-bundle](https://github.com/NeshHari/airgap-bundle), which has to sit next
to this folder. It works with any list of files, images and Git repositories.

## What is in the file

[offline/list](../offline/list) names everything: 20 container images, the K3s and SeaweedFS programs, and this repository.
[offline/list.lock](../offline/list.lock) pins each one to its exact content. If a download doesn't match, the build stops.
New versions arrive as a change to that file, which someone can review.

Where the maker of an image signs it, the signature is checked as well. Of these 20, only Argo CD, the PostgreSQL operator
and PostgreSQL itself are signed in a way that can be checked.

RHEL's packages are not in the file. They come from the DVD on both sides.

## What replaces the internet

Every machine first gets a firewall rule that refuses all traffic to the outside. It comes before anything else, so nothing
can use a connection that happens to be there. `./lab verify` tries to reach the internet and fails if it can.

| Normally from the internet | Here |
|---|---|
| Container images | Every server holds all of them, so there is no registry that could fail |
| Git | Both load balancers hold a copy. Argo CD reads it through the shared address |
| Time | Both load balancers agree on it, and every machine follows them |
| Packages | The RHEL DVD |

Time is in the table because servers whose clocks disagree reject each other's certificates, and then nothing works.

## A delivery, from start to finish

[One script](../tests/airgap.sh) rehearses a whole delivery and stops at the first problem. On 31 December it reached the end by
itself in 72 minutes, 49 of which went into hardening one machine after another.

| Step | Result |
|---|---|
| Install | Eight machines built from nothing, with the signed file and the RHEL DVD. Every image that ran was one that the file had pinned |
| Harden | 368 to 378 of 397 CIS Level 2 checks passed on each machine, up from 197 to 201. Each rule that still failed has [a written reason](../hardening/exceptions.txt) |
| Break | I switched off the load balancer, then the main database, then cut the main database off from the network. No confirmed write or login was lost |
| Update | A second signed file brought a newer Keycloak, and the full health check passed again |
| Go back | The first file was refused, because it was older than what was installed |
| Check | Every machine tried to reach the internet, and its firewall refused |

It was the third try. The first one found [a rule that blocked Argo CD](lessons.md#an-offline-install-could-never-finish), and
the second a mistake in the script itself. [Every step of all three](../tests/results/airgap.jsonl) is recorded, with its time.

Logins were back after 64 seconds when the server with the main database died, and after 44 when it was cut off.
[The other numbers are here](../tests/measurements.md#without-internet).

## What still needs the internet

The operator's own computer does. `./lab setup` downloads Ansible and a few Python packages, which aren't in the signed file. A
site without any connection would need those carried in as well.
