# Backups

Three copies protect against a dead machine but not against a mistake, because all three copy it at once. A separate backup
server keeps earlier versions.

![What is copied to the backup server, and how it comes back](pictures/backups.svg)

| What | How often | Kept for |
|---|---|---|
| Every change to the database | As it happens, and at least once a minute | 7 days |
| A full copy of the database | Every night at 02:00 UTC, read from a replica | 7 days |
| etcd | Every hour | 24 hours |

The copies go to S3 storage (SeaweedFS) on a machine that is not part of the cluster.

The machines themselves have no backup, because Ansible can build them again. Most of etcd could also be rebuilt from Git and
Ansible.

## Destroying it on purpose

`./lab disaster` deletes every copy of something at the same moment, restores it, and checks that everything is redundant again
and a user can log in.

| What was destroyed | Did it come back? | What was lost |
|---|---|---|
| All three copies of the login database | Yes, every time | The newest changes, which had not been sent yet |
| etcd on all three servers | Yes, every time | Nothing, as a copy was made just before. Otherwise up to an hour of changes |

A restore starts from the last full copy and then repeats every change made since. The older that copy is, the longer it
takes. Full copies are made once a day, so a disaster just before the next one is the slowest case. The longest gap tested so
far is five hours.

The times are in [tests/measurements.md](../tests/measurements.md). The database here is small, so a larger one would take
longer.

## How the database comes back

`./lab restore database` runs [one Ansible playbook](../ansible/playbooks/restore_database.yml):

1. It finds the newest full copy on the backup server, and stops if there is none.
2. It pauses Argo CD for the login service. Otherwise Argo CD would see a missing database and create an empty one.
3. It removes what is left of the old database and its disks.
4. It creates a new database from the full copy, followed by every change that was sent after it.
5. It waits until all three copies are running again.
6. It makes a new full backup straight away, and lets Argo CD look after the service again.

The restored database writes its own backups to a new folder, so it can never overwrite the ones it came from.

If a restore stops halfway, Argo CD stays paused. Finish the restore before switching it back on.

## How etcd comes back

`./lab restore cluster` runs [a second playbook](../ansible/playbooks/restore_cluster.yml). It stops Kubernetes on all three
servers and rebuilds the first from the newest copy. The other two then join with empty disks and copy from it. Containers
that are already running carry on for a while without it.

## If the backup server dies

There is one backup server. If it dies, the service carries on and nothing is lost, but there is no way back from a disaster
until it has been rebuilt. In production, keep a second copy somewhere else.
