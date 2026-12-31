# Credits

This project is by [Nesh Hari](https://github.com/NeshHari) and published under the [MIT licence](../LICENSE).

## On this website

| What | Made by | Licence |
|---|---|---|
| Bricolage Grotesque, the font of the headings | [Mathieu Triay and the project's authors](https://github.com/ateliertriay/bricolage) | [SIL Open Font License 1.1](assets/fonts/OFL-bricolage-grotesque.txt) |
| Atkinson Hyperlegible Next, the font of the text and the diagrams | [The Atkinson Hyperlegible Next project authors](https://github.com/googlefonts/atkinson-hyperlegible-next), for the Braille Institute | [SIL Open Font License 1.1](assets/fonts/OFL-atkinson-hyperlegible-next.txt) |
| The colours, Latte and Mocha | [Catppuccin](https://catppuccin.com) | MIT |
| The website's theme and builder | [Zensical](https://zensical.org) | MIT |
| Most icons | [Lucide](https://lucide.dev) | ISC |
| The Git icon | [Font Awesome Free](https://fontawesome.com) | CC BY 4.0 |

Both fonts were cut down to the characters used here, which their licence allows. The full notices are in
[one file](assets/licences.txt). The 3D model and the diagrams were made for this project, with no 3D library.

## Software the lab installs

The repository contains none of these. RHEL's packages come from its DVD, the container images and other files from their publishers, and the
Samba image is built in the lab from Fedora's packages. Each keeps its own licence.

| Program | What it does here | Licence |
|---|---|---|
| [HAProxy](https://www.haproxy.org) | Balances TCP connections | GPL 2.0, with LGPL 2.1 parts |
| [Keepalived](https://www.keepalived.org) | Moves the virtual IP between two machines | GPL 2.0 |
| [K3s](https://k3s.io) | Kubernetes distribution | Apache 2.0 |
| [etcd](https://etcd.io) | Stores Kubernetes objects | Apache 2.0 |
| [CoreDNS](https://coredns.io) | Cluster DNS | Apache 2.0 |
| [Traefik](https://traefik.io) | Terminates TLS and routes requests | MIT |
| [cert-manager](https://cert-manager.io) | Issues certificates | Apache 2.0 |
| [Keycloak](https://www.keycloak.org) | Identity provider | Apache 2.0 |
| [PostgreSQL](https://www.postgresql.org) | Keycloak's database | PostgreSQL Licence |
| [CloudNativePG](https://cloudnative-pg.io) and its Barman plugin | Run and back up PostgreSQL | Apache 2.0 |
| [Barman](https://pgbarman.org), inside that plugin | Makes PostgreSQL backups | GPL 3.0 |
| [Samba](https://www.samba.org) | Staff directory | GPL 3.0 |
| [Argo CD](https://argoproj.github.io/cd/) | Deploys from Git | Apache 2.0 |
| [Redis](https://redis.io), inside Argo CD | Argo CD's cache | RSALv2, SSPLv1 or AGPLv3, as the user chooses |
| [SeaweedFS](https://seaweedfs.com) | S3 storage for backups | Apache 2.0 |

## Tools

| Tool | What it does here | Licence |
|---|---|---|
| [Ansible](https://docs.ansible.com) and its collections | Configures the machines | GPL 3.0 |
| [k3s-ansible](https://github.com/k3s-io/k3s-ansible) | Installs K3s | Apache 2.0 |
| [Lima](https://lima-vm.io) | Runs the virtual machines | Apache 2.0 |
| [OpenSCAP](https://www.open-scap.org) | Scans the machines | LGPL 2.1 |
| [SCAP Security Guide](https://github.com/ComplianceAsCode/content) | The rules it scans for | BSD 3-Clause |
| [uv](https://docs.astral.sh/uv/) | Installs the Python tools | Apache 2.0 or MIT |
| [ShellCheck](https://www.shellcheck.net), [yamllint](https://github.com/adrienverge/yamllint), [ansible-lint](https://github.com/ansible/ansible-lint) | Lint the code | GPL 3.0 |

## Red Hat Enterprise Linux

The machines run RHEL under Red Hat's free developer subscription, within its limit of 16 machines. No part of RHEL is in this
repository or on this website. To build the project, you need your own copy, or Rocky Linux, which needs no account.

## Names

Product names belong to their owners and are used only to say what the project works with. None of these companies or
projects has reviewed or endorsed it.
