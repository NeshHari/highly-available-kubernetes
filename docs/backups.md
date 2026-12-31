# Backups

PostgreSQL and etcd are backed up to an S3 server outside the cluster. I destroyed all three copies of each and restored them. That took 51 to 142
seconds, and the last 10 to 27 seconds of writes to PostgreSQL were lost.

![What is copied to the backup server, and how it comes back](pictures/backups.svg)

| Backup | Schedule | Kept |
|---|---|---|
| PostgreSQL write-ahead log (WAL) | A segment is closed when it is full, or after a minute if it has changes, and then uploaded | 7 days |
| PostgreSQL full backup | 02:00 UTC every night, from a replica if one is available | 7 days |
| etcd snapshot | Every hour on each server | The newest 72 on the S3 server, about 24 hours |

SeaweedFS provides the S3 storage on the `backup` machine.

**Not backed up:**

- The staff directory. Its two servers replicate to each other, but there is no older copy to go back to.
- The secrets on the operator's Mac. Restoring an etcd snapshot, for example, takes the original K3s token.

## Restore tests

| Destroyed | Restored after | Lost |
|---|---|---|
| PostgreSQL, minutes after a full backup (runs [2 to 4](../tests/results/restore.jsonl#L2-L4)) | 67 to 74&nbsp;s | The last 10 to 27&nbsp;s of writes |
| PostgreSQL, about five hours after a full backup (run [11](../tests/results/restore.jsonl#L11)) | 142&nbsp;s | The last 21&nbsp;s of writes |
| etcd, just after a snapshot (runs [8 to 10](../tests/results/restore.jsonl#L8-L10) and [12](../tests/results/restore.jsonl#L12)) | 51 to 74&nbsp;s | The marker object came back in 4 of 4 runs |

`./lab disaster database` keeps inserting rows, kills PostgreSQL on all three servers and deletes its data. The clock starts then. It stops when the
restored database has three instances and a new full backup, and a login has succeeded. The loss is the time between the last confirmed row and the
newest one that came back.

`./lab disaster cluster` creates a marker object, takes a snapshot and deletes the etcd data on all three servers. The clock stops when all three
are voting members again and a login has succeeded.

By my notes, 77 of the 142 seconds went into downloading 287 WAL files. I haven't tested a restore just before the next nightly
backup, or with a larger database. Either could take longer.

A real loss can also be bigger than in these tests. For PostgreSQL it is whatever hasn't been uploaded. For etcd it is everything since the
last good snapshot, although Argo CD and Ansible can recreate most of those objects.

[Four more restore runs](../tests/measurements.md#restoring-from-the-backup-machine) aren't in the table. In one the Mac went to sleep, and three
stopped the clock too early.

## How the database comes back

`./lab restore database` replaces the running database with the newest backup, without asking first. It runs
[restore_database.yml](../ansible/playbooks/restore_database.yml):

1. Find the newest full backup, and stop if there is none.
2. Pause Argo CD's automatic syncing of Keycloak and its database.
3. Delete what is left of the old database and its volumes.
4. Create a new database from the full backup and replay the archived WAL.
5. Wait until the primary and both replicas are running.
6. Take a new full backup, then let Argo CD sync again.

The restored database archives to a new folder, so it can't overwrite the backups that it came from. If the playbook fails partway, Argo CD
stays paused until it is run again successfully.

## How etcd comes back

`./lab restore cluster` runs [restore_cluster.yml](../ansible/playbooks/restore_cluster.yml). It stops K3s on all three servers and resets the
first one to the newest snapshot. Then it deletes K3s's database directory on the other two, `/var/lib/rancher/k3s/server/db`, and they rejoin
one at a time. PostgreSQL's data is stored elsewhere and isn't touched.

## If the backup server fails

Logins aren't affected while it is [switched off](failures.md#backup-off). PostgreSQL keeps its WAL on its own volume until it can be uploaded. That
volume has 5 GiB, and PostgreSQL stops if it fills up. I haven't tested an outage that long.

There is only one backup server. If its disk is lost, PostgreSQL can't be restored until a new full backup has been made. K3s also keeps the newest
etcd snapshots on each server, but the restore playbook doesn't use those.
