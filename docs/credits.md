# Credits

**Highly available Kubernetes** is a project by [Nesh Hari](https://github.com/NeshHari), published under the
[MIT licence](../LICENSE). Anyone may use, change and share it, as long as that notice stays with it.

It stands on other people's work. This page says whose.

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

## Programs the project sets up

None of these are copied into the repository. The scripts download them from their makers, unchanged, and each keeps its own
licence.

| Program | What it does here | Licence |
|---|---|---|
| [HAProxy](https://www.haproxy.org) | Spreads connections | GPL 2.0, with LGPL 2.1 parts |
| [Keepalived](https://www.keepalived.org) | Shares one address between two machines | GPL 2.0 |
| [K3s](https://k3s.io) | Kubernetes | Apache 2.0 |
| [etcd](https://etcd.io) | Holds what Kubernetes knows | Apache 2.0 |
| [CoreDNS](https://coredns.io) | Looks up names in the cluster | Apache 2.0 |
| [Traefik](https://traefik.io) | Ends HTTPS | MIT |
| [cert-manager](https://cert-manager.io) | Makes certificates | Apache 2.0 |
| [Keycloak](https://www.keycloak.org) | The login service | Apache 2.0 |
| [PostgreSQL](https://www.postgresql.org) | The database | PostgreSQL Licence |
| [CloudNativePG](https://cloudnative-pg.io) and its Barman plugin | Run and back up the database | Apache 2.0 |
| [Barman](https://pgbarman.org), inside that plugin | Copies the database | GPL 3.0 |
| [Samba](https://www.samba.org) | The staff directory | GPL 3.0 |
| [Argo CD](https://argoproj.github.io/cd/) | Installs from Git | Apache 2.0 |
| [Redis](https://redis.io), inside Argo CD | Remembers what Argo CD has read | RSALv2, SSPLv1 or AGPLv3, as the user chooses |
| [SeaweedFS](https://seaweedfs.com) | Stores the backups | Apache 2.0 |

## Tools it is built with

| Tool | What it does here | Licence |
|---|---|---|
| [Ansible](https://docs.ansible.com) and its collections | Sets up the machines | GPL 3.0 |
| [k3s-ansible](https://github.com/k3s-io/k3s-ansible) | Installs K3s | Apache 2.0 |
| [Lima](https://lima-vm.io) | Runs the virtual machines | Apache 2.0 |
| [OpenSCAP](https://www.open-scap.org) | Scans the machines | LGPL 2.1 |
| [SCAP Security Guide](https://github.com/ComplianceAsCode/content) | The rules it scans for | BSD 3-Clause |
| [uv](https://docs.astral.sh/uv/) | Installs the Python tools | Apache 2.0 or MIT |
| [ShellCheck](https://www.shellcheck.net), [yamllint](https://github.com/adrienverge/yamllint), [ansible-lint](https://github.com/ansible/ansible-lint) | Find mistakes in the code | GPL 3.0 |
| [Codex](https://openai.com/codex/), by OpenAI | Helped edit and test the website and README | Hosted service |
| [Claude](https://claude.com), by Anthropic | An AI assistant that helped to write the code and these pages. Each commit it worked on says so | A paid service |

## Red Hat Enterprise Linux

The machines run RHEL under Red Hat's free developer subscription, within its limit of 16 machines. No part of RHEL is in this
repository or on this website. To build the project, you need your own copy, or Rocky Linux, which needs no account.

## Names

Product names belong to their owners and are used only to say what the project works with. None of these companies or
projects has reviewed or endorsed it. The security scans are measurements, and not a certificate from anyone.
