# Map of the code

`./lab` is the entry point, a Bash script with one function per command. It starts Ansible to configure the machines. For tests, restarts and
status it also runs commands on them directly, over SSH.

| Path | Contents |
|---|---|
| [lab](../lab), [lab.env](../lab.env) | Every command, and the versions, sizes and addresses it uses |
| [ansible](../ansible) | Playbooks, inventory and one role per job |
| [gitops](../gitops) | The applications that Argo CD deploys, one folder each |
| [tests](../tests) | The failure and restore tests, with [all their results](../tests/results) |
| [hardening](../hardening) | The security rules that are skipped, with reasons |
| [offline](../offline) | The list of downloads for an installation without internet |
| [image](../image) | The kickstart file for the RHEL disk image |
| [docs](../docs) | These pages, and the script that draws the diagrams |

## What `./lab failover database` does { #from-a-failure-to-a-result }

1. `cmd_failover` in [lab](../lab) runs `./lab verify`, then calls `run_failover` in [tests/failover.sh](../tests/failover.sh).
2. `run_failover` finds the server with the PostgreSQL primary and starts six clients on another server. The Kubernetes client is
   [probe.sh](../tests/probe.sh), and the other five are in [probe_net.py](../tests/probe_net.py). Each writes a line with the time
   and result of every attempt.
3. When each client's log has ten successes, it stops the virtual machine with `limactl stop --force`. The 12 refresh loops share one log.
4. Each loop stops when more than 30 seconds have passed since then and its own last 50 requests have succeeded, or three minutes after it
   started. A login client then tries its saved refresh tokens for up to a minute.
5. The machine is started again, and the test waits until its main service is running.
6. `worst_gap` calculates the longest time between two successes for each client. If a client never succeeded again, its last attempt ends the gap.
7. One line is added to [failover.jsonl](../tests/results/failover.jsonl). Its `date` is the time of this step, minutes after the power cut.

[Run 96](../tests/results/failover.jsonl#L96) had the longest outage on the finished system. Its line, with some fields left out:

```json
{
  "date": "2026-12-31T10:48:41Z",
  "killed": "cp1",
  "etcd_leader": true,
  "database_primary": true,
  "settings": "offline, hardened",
  "outage_ms_max": 1761,
  "login_outage_ms_max": 64101,
  "directory_outage_ms_max": 65909,
  "session_outage_ms_max": 66289,
  "recovered": true,
  "failed_logins": 31,
  "lost_logins": 0,
  "unchecked_logins": 0
}
```

| Field | Meaning |
|---|---|
| `outage_ms_max` | Longest gap between two successful writes to the Kubernetes API, in milliseconds |
| `login_`, `directory_` and `session_outage_ms_max` | The same for local logins, staff logins and session refreshes |
| `recovered` | Whether the last attempt in each of the six logs succeeded. The 12 sessions share one log, so this doesn't check each of them |
| `failed_logins` | Local logins that failed during the whole run |
| `lost_logins` | Local logins that succeeded, but whose refresh token was refused at the end with an answer other than a server error |
| `unchecked_logins` | Local logins whose refresh token hadn't been checked when that minute was over |
| `failed_`, `lost_` and `unchecked_directory_logins` | The same for staff logins, which count only if the token names the group `engineers` |

`./lab failover split` adds the confirmed and lost database writes, and saves what each PostgreSQL instance answered around the cut in
[tests/results/split](../tests/results/split).

## Provisioning

`./lab provision` runs [site.yml](../ansible/playbooks/site.yml), which applies these roles in order. `loadbalancer`, `directory` and K3s itself take
one machine at a time, and the others take their whole group at once.

| Role | Job | Why at this point |
|---|---|---|
| `no_internet` | Rejects internet traffic, offline installs only | First, so that no later role can use the internet unnoticed |
| `dvd_repo`, `base` | Package source, SELinux, firewall, clocks, SSH | Everything else needs them |
| `offline` | Time server and container images, offline installs only | K3s needs both when it starts |
| `loadbalancer` | HAProxy and Keepalived | The servers join the cluster through the virtual IP |
| `git_mirror` | A copy of this repository, offline installs only | Argo CD reads from it later |
| `backup_storage` | SeaweedFS | K3s sends its first snapshot soon after it starts |
| `directory` | Samba | Keycloak connects to it |
| `failure_detection` | Heartbeat settings of the servers | K3s reads them when it starts |
| [k3s-ansible](https://github.com/k3s-io/k3s-ansible) | K3s | It forms the cluster that everything below runs in |
| `core_services` | CoreDNS and Traefik on every server | Argo CD needs DNS |
| `platform_secrets`, `argocd` | Secrets, then Argo CD, which deploys the rest | Applications need their secrets |

## Where to change things

| To change | Edit |
|---|---|
| K3s's version or a machine's size | [lab.env](../lab.env) |
| How soon the virtual IP moves | [keepalived.conf.j2](../ansible/roles/loadbalancer/templates/keepalived.conf.j2) |
| How soon HAProxy drops a server | [haproxy.cfg.j2](../ansible/roles/loadbalancer/templates/haproxy.cfg.j2) |
| How soon Kubernetes marks a server as lost | [k3s_cluster.yml](../ansible/inventory/group_vars/k3s_cluster.yml) |
| PostgreSQL's replication and failover | [database.yaml](../gitops/keycloak/database.yaml) |
| Keycloak | [keycloak.yaml](../gitops/keycloak/keycloak.yaml) |
| The set of applications | Add a folder to [gitops](../gitops). Argo CD finds it |
| The skipped security rules | [exceptions.txt](../hardening/exceptions.txt) |
| The diagrams on this site | [draw.py](../docs/pictures/draw.py) |
| The 3D model on the front page | [lab.js](../docs/assets/lab.js) for the scenes, [model.js](../docs/assets/model.js) for the drawing |
| The look of this site | [site.css](../docs/assets/site.css) and [bar.js](../docs/assets/bar.js) |

## Checks

`./lab check` needs no virtual machines. It runs in GitHub Actions on pull requests and on every push to `main`. It lints the Bash, YAML and Ansible
code. It also runs [selftest.sh](../tests/selftest.sh), which feeds the measuring scripts simulated logs with a known outage and checks the result.

`./lab verify` tests the running lab. Among other things, it checks that:

- chrony on every machine reports `Leap status : Normal`. This doesn't show which clock it follows
- exactly one load balancer holds the virtual IP
- all three servers vote in etcd, and both PostgreSQL replicas are streaming
- Argo CD shows every application as `Synced` and `Healthy`, at the newest commit that this clone knows from GitHub. If the two differ, run `git fetch`
  first. Offline, the commit is the one in the lab's own copy
- there are backups, and a local and a staff account can log in

The full list is in [verify.yml](../ansible/playbooks/verify.yml).
