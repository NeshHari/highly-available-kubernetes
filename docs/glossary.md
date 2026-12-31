# Words used here

**Ansible.** Sets up machines over SSH from a description of how they should end up. Running it twice does no harm.

**Argo CD.** Runs inside Kubernetes, compares the cluster with a Git repository, and fixes any difference.

**cert-manager.** Issues certificates inside the cluster and renews them in time.

**CIS Level 2.** The stricter of two security checklists for RHEL from the Center for Internet Security, a non-profit.
RHEL's scanner can check a machine against it.

**CloudNativePG.** The operator that looks after PostgreSQL: it creates the copies and replaces the main one when it dies.

**etcd.** The small database in which Kubernetes keeps its state. It needs more than half of its copies to agree
before it changes anything, so three copies survive the loss of one.

**Failover.** Moving a job from a dead machine to a working one.

**Fencing.** Cutting the power of a server that can't be reached, so that it certainly does nothing more.

**GitOps.** Git says what should be running, and a program makes it so. Nobody changes the cluster by hand.

**Hardening.** Switching off what isn't needed and tightening what is.

**HAProxy.** A load balancer. It receives connections and passes each one to a healthy server.

**High availability.** Enough copies of everything that losing one machine doesn't stop the service.

**K3s.** A complete Kubernetes in a single program.

**Keepalived.** Lets two machines share one IP address, so that one takes over when the other goes silent.

**Keycloak.** A login service. Applications send people there instead of checking passwords themselves.

**Kubernetes.** Runs containers on a group of machines, and starts them elsewhere when one is lost.

**Leader.** The one copy that makes decisions at the moment. The others follow, and choose a new one when it disappears.

**Lease, or lock.** A claim that expires. Whoever holds it has to renew it every few seconds. If they die, everyone knows when
it runs out.

**Operator.** A program that runs inside Kubernetes and does the work of someone who knows the application well.

**Pod.** One or more containers that Kubernetes runs together on one server.

**Replica.** A copy that follows the main one and can replace it.

**S3.** Amazon's way of storing files over the network. Many other programs, such as SeaweedFS, speak it too.

**Samba.** Free software that can act as a Windows Active Directory server.

**SELinux.** The part of RHEL that limits what each program may touch, even if it runs as root.

**STIG.** A security checklist published by the US Department of Defense. RHEL comes with a scanner for it.

**Traefik.** The web router inside the cluster. It holds the HTTPS certificate and finds the right application.

**Virtual IP.** An address that belongs to no single machine, so it can move. Here it is 192.168.104.250.

**WAL.** PostgreSQL's write-ahead log. Every change is written there first, which makes it possible to replay them on another
machine.
