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

## Failover without internet

The failover tests gave the same results as online. [The numbers are here](../tests/measurements.md#without-internet).

That test ran on seven machines instead of eight, with a single directory server, to stay within the 16 machines that the
free RHEL subscription allows. I made one fix partway through that install.
Later I installed all eight machines from nothing, with no fix on the way, and they passed the full health check. The failover
tests haven't been repeated on those eight yet.
