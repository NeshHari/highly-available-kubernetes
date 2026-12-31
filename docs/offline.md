# Without internet

The eight machines can be installed from one signed bundle and the RHEL DVD, behind a firewall that rejects traffic to the internet. The Mac that
runs Ansible still [needs the internet once](#what-still-needs-the-internet), for its own tools.

![How everything gets to machines without internet](pictures/offline.svg)

## What is in the bundle

`./lab bundle` uses a separate tool, [airgap-bundle](https://github.com/NeshHari/airgap-bundle), to download, scan and sign:

| Contents | Pinned by |
|---|---|
| 20 container images from public registries | Their digests in [offline/list.lock](../offline/list.lock) |
| The K3s binary and installer, its SELinux policy, SeaweedFS and nine Kubernetes manifests | Their SHA-256 checksums in [offline/list.lock](../offline/list.lock) |
| The Samba image, which is built in the lab and saved from `dc1` | A checksum added at build time |
| This Git repository | The newest commit of `GITOPS_BRANCH`, added at build time |

An image is requested by its digest. A downloaded file is compared with its checksum, and the build stops if they differ. Files that were already
checked are taken from a cache. To move to new versions, run `./lab bundle lock` and review the difference in Git.

`./lab bundle lock` also checks Cosign signatures for the three images that have a rule in [offline/signers.txt](../offline/signers.txt): Argo CD, the
CloudNativePG operator and its PostgreSQL image. For the other 17, the digest shows that an image hasn't changed, but not who published it.

## Build it on the connected side

You need a working lab, because the Samba image is saved from it, and a clone of airgap-bundle next to this repository. `AIRGAP_BUNDLE` can name
another place.

```bash
(cd ../airgap-bundle && ./bundle setup)   # once: tools and a signing key
./lab bundle                              # writes lab-COMMIT.tar and its .sig
```

## Install it on the offline side

1. On a Mac with this repository, finish [steps 2, 3 and 5 of the setup](run-it.md#set-it-up): the tools and secrets, the path of the DVD, and the disk
   image. Keep the DVD file, because the packages are installed from it.
2. Bring the `airgap-bundle` repository and the `trusted-signers` file from its `./bundle setup`. Do this once, separately from any bundle.
3. Bring the bundle and its `.sig` file, and install:

```bash
export LAB_OFFLINE=yes
export LAB_BUNDLE=lab-1234567.tar
export LAB_TRUSTED_SIGNERS=trusted-signers
./lab up
./lab provision
```

`./lab provision` checks the signature and unpacks the bundle into the `offline` folder of the state directory. If the same bundle has been unpacked
before, it goes straight on.

**For the next release**, move the `offline` folder away and point `LAB_BUNDLE` at the new file. The bundle tool remembers the build time of the
newest bundle that it has opened, in a file next to `trusted-signers`, and rejects an older one. Keep the two files together.

## What replaces the internet

The first Ansible role adds a firewall rule that rejects traffic to addresses outside the lab, before any other role installs something.

| Normally from the internet | In the offline lab |
|---|---|
| Images from public registries | Imported on every Kubernetes server in advance, so no registry is needed |
| The Samba image | Loaded on both directory servers |
| Git repository | Both load balancers hold a copy, with one extra commit that points to local files. Argo CD reads it over SSH through the virtual IP |
| Time | Both load balancers run a time server, and the other machines follow them |
| RHEL packages | The DVD, shared by the Mac |

A certificate is rejected by a machine whose clock is outside its validity period, so the time server matters here.

`./lab verify` also tries to connect to one address on the internet from every machine. The connection has to fail at once, as it does when the
machine's own firewall refuses it.

## A delivery from start to finish { #a-delivery-from-start-to-finish }

On 31 December, [one script](../tests/airgap.sh) went through a whole delivery in 72 minutes, 49 of them spent hardening. It started by creating the
machines. The disk image and the two bundles were ready before.

| Step | Result |
|---|---|
| Install | Eight machines created and provisioned in 8 minutes. The images of all running Pods were in the bundle's lock file |
| Harden | 368 to 378 of 397 CIS Level 2 checks passed per machine, up from 197 to 201 |
| Active load balancer off | Local logins interrupted for 1.9 seconds, staff logins for 2.3 |
| Server with the PostgreSQL primary off | Local logins interrupted for 64 seconds, staff logins for 66 |
| Server with the new primary cut off from the network | Both interrupted for 44 seconds. All 883 confirmed database writes were still there at the end |
| Newer bundle | The lab was provisioned from it, and the full health check passed |
| Older bundle | Rejected |
| Outside address | Not reachable from any of the eight machines |

No login was lost in the three failures.

The script stops at the first step that fails, and this was its third attempt. In the first, [Argo CD couldn't fetch
Git](lessons.md#an-offline-install-could-never-finish). In the second, by my notes, the script's own comparison of image names was wrong.
[The log](../tests/results/airgap.jsonl) has the steps of all three.

To repeat it, you need two bundles and a second lab beside the first. Give it its own `LAB_PREFIX`, `LAB_VIP` and `LAB_STATE_DIR`, and go through
the same three setup steps for that state directory. Then:

```bash
tests/airgap.sh first.tar second.tar trusted-signers
```

## What still needs the internet

`./lab setup` downloads Ansible, its collections and a few Python packages to the Mac. They aren't in the bundle, so a site with no connection at all
would have to bring those in as well.
