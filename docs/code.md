# Map of the code

About 80 files, most of them short. Start with `lab`: it is the only program you run, and every command in it is one
readable Bash function.

```text
lab                 every command
lab.env             versions, sizes and addresses

image/              the answers for an unattended RHEL install
ansible/            sets up the machines
  inventory/          which machines there are, and K3s's settings
  playbooks/          site (build), verify, scan, backup, two restores
  roles/              one folder per job, see below
gitops/             what Argo CD installs inside the cluster, one folder per application
hardening/          the security rules that are skipped, with reasons
offline/            what an installation without internet needs to bring
tests/              kills machines, destroys data, measures
  results/            every measurement so far, explained in measurements.md
docs/               these pages, and the script that draws the pictures
zensical.toml       settings for the website, which ./lab docs builds from docs/
```

## What happens during `./lab provision`

It runs [site.yml](../ansible/playbooks/site.yml) from top to bottom. The order matters:

| Step | Role | Why there |
|---|---|---|
| 1 | `no_internet` | Only for offline installs. First, so that nothing after it can use the internet unnoticed |
| 2 | `dvd_repo`, `base` | Packages, SELinux, firewall, clocks, on all machines |
| 3 | `offline` | Only for offline installs. Time and images from inside the platform |
| 4 | `loadbalancer` | The shared address must exist before the servers join through it |
| 5 | `git_mirror` | Only for offline installs. A copy of Git for Argo CD |
| 6 | `backup_storage` | Ready before the first backup is sent |
| 7 | `directory` | The first server creates the directory, the second joins it |
| 8 | `failure_detection` | How fast the servers notice a dead one. K3s reads this when it starts |
| 9 | K3s's own installer | [k3s-ansible](https://github.com/k3s-io/k3s-ansible), pinned, one server at a time |
| 10 | `core_services` | DNS and a web router on every server |
| 11 | `platform_secrets`, `argocd` | Hands over the keys, then starts Argo CD, which installs the rest from `gitops/` |

## Where to change things

| You want to | Look at |
|---|---|
| Change a version of K3s, or a machine's size | [lab.env](../lab.env) |
| Change how fast a dead load balancer is replaced | [keepalived.conf.j2](../ansible/roles/loadbalancer/templates/keepalived.conf.j2) |
| Change how fast a dead server is skipped | [haproxy.cfg.j2](../ansible/roles/loadbalancer/templates/haproxy.cfg.j2) |
| Change when a server counts as dead | [k3s_cluster.yml](../ansible/inventory/group_vars/k3s_cluster.yml) |
| Change how the database replicates | [database.yaml](../gitops/keycloak/database.yaml) |
| Change Keycloak | [keycloak.yaml](../gitops/keycloak/keycloak.yaml) |
| Add an application | A new folder in `gitops/`. Argo CD finds it by itself |
| Skip a security rule | [exceptions.txt](../hardening/exceptions.txt), with a reason |
| Redraw the pictures on these pages | [draw.py](pictures/draw.py) |
| Change the top bar of the website | [bar.js](assets/bar.js) for the block that moves, [site.css](assets/site.css) for how it looks |
| Change the model on the home page | [lab.js](assets/lab.js) for what it shows, [scroll.js](assets/scroll.js) for how it follows the page, [model.js](assets/model.js) for how it is drawn |
| Change what a shared link to the website shows | [main.html](../docs/.theme/main.html), and [preview.jpg](assets/preview.jpg) for the picture |
| Change the colours of the website | [site.css](assets/site.css), and the top of [draw.py](pictures/draw.py) |

## How it is checked

`./lab check` runs on every pull request and takes no virtual machine. It lints the Bash, YAML and Ansible, and tests the
measuring scripts against simulated machines with a known outage.

`./lab verify` runs against the real machines. It checks some 20 things, from "the clocks are right" to "a member of staff
can log in, and brings their group along". Every kill test runs it first, so a test never starts on a system that was already
broken.
