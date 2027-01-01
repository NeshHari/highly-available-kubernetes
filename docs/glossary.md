# Glossary

**Ansible.** Configures machines over SSH from playbooks that describe the desired state. Here it sets up the operating systems, K3s and
Argo CD.

**Argo CD.** A controller that compares Kubernetes objects with a Git repository and corrects differences. It deploys everything under
`gitops`.

**cert-manager.** Issues and renews certificates inside Kubernetes. Here it provides the certificates of the login site and PostgreSQL.

**CIS Level 2.** The stricter of the two levels in the Center for Internet Security's benchmark for RHEL.

**CloudNativePG.** An operator that runs PostgreSQL on Kubernetes, including replication, failover and backups.

**etcd.** A distributed key-value store that holds the state of a Kubernetes cluster.

**Failover.** Moving a service from a failed instance to a healthy one.

**Fencing.** Forcing an unreachable server off, or cutting it off from its storage, before another one takes over. This lab has none.

**GitOps.** Keeping the desired state of a system in Git, with a controller such as Argo CD applying it.

**HAProxy.** A load balancer. Here it forwards TCP connections to healthy servers without decrypting them.

**K3s.** A Kubernetes distribution packaged as a single binary. It includes etcd.

**Keepalived.** Moves a virtual IP between machines using VRRP.

**Keycloak.** An identity provider. It handles logins and sessions for other applications.

**LDAPS.** The directory protocol LDAP over TLS. Keycloak uses it to check staff passwords.

**Leader.** The member of a group that coordinates it, chosen by election. etcd and the Kubernetes controller manager each have one.

**Lease.** A claim with a time limit, which its holder has to keep renewing. The PostgreSQL primary holds one, stored as a Kubernetes object.

**OpenSCAP.** Scans a machine against a security profile and reports which rules pass.

**Operator.** A Kubernetes controller for one particular application. CloudNativePG is an operator for PostgreSQL.

**Pod.** One or more containers that Kubernetes runs together on the same server.

**Primary.** The PostgreSQL instance that accepts writes.

**Quorum.** The number of members that must agree before a group acts. etcd needs a majority, which is two of three here.

**Replica.** A PostgreSQL instance that follows the primary and can be promoted to replace it.

**S3.** Amazon's API for object storage. SeaweedFS provides the same API on the backup server.

**Samba.** Implements Windows file sharing and Active Directory. Here it is the domain controller for staff accounts.

**SELinux.** Mandatory access control in the Linux kernel. It restricts processes even if they run as root.

**Split-brain.** Two servers acting as primary at the same time and accepting different writes.

**STIG.** A Security Technical Implementation Guide, published by the US Department of Defense.

**Synchronous replication.** The primary confirms a write only after a replica has it.

**Traefik.** The reverse proxy inside the cluster. It terminates TLS and routes requests to Keycloak.

**Virtual IP.** An IP address that can move between machines. Here it is `192.168.104.250`.

**VRRP.** Virtual Router Redundancy Protocol. The active load balancer sends VRRP announcements to the standby, which takes over when they stop.

**WAL.** PostgreSQL's write-ahead log. Replaying it on top of a full backup restores the database to a later point.
