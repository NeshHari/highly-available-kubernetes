# Unattended RHEL install. ./lab image boots the DVD with this file on a disk
# labelled OEMDRV, which the installer looks for by itself.
text
poweroff
lang en_US.UTF-8
keyboard us
timezone Etc/UTC --utc

# The DVD is the only package source, so nothing is registered or downloaded.
harddrive --partition=LABEL=RHEL-10-3-BaseOS-aarch64 --dir=/

network --bootproto=dhcp
rootpw --lock
selinux --enforcing
firewall --enabled --service=ssh
services --enabled=sshd,cloud-init-local,cloud-init,cloud-config,cloud-final

# Root comes last so cloud-init can grow it to each VM's disk size.
ignoredisk --only-use=vda
clearpart --all --initlabel --disklabel=gpt
part /boot/efi --fstype=efi --size=300 --ondisk=vda
part /boot --fstype=xfs --size=1024 --ondisk=vda
part / --fstype=xfs --size=6000 --grow --ondisk=vda
bootloader --timeout=1 --append="console=tty0 console=hvc0"

%addon com_redhat_kdump --disable
%end

%packages --exclude-weakdeps
@^minimal-environment
cloud-init
cloud-utils-growpart
python3
tar
%end

# There is no screen, so send progress to the serial log that Lima keeps.
%pre
echo "highly-available-kubernetes: kickstart found" >/dev/hvc0
setsid sh -c 'exec tail -n +1 -F /tmp/anaconda.log /tmp/packaging.log' >/dev/hvc0 2>/dev/null </dev/null &
%end

%onerror
{ echo "highly-available-kubernetes: install FAILED"; tail -n 60 /tmp/anaconda.log /tmp/program.log; } >/dev/hvc0
poweroff -f
%end

# Remove this machine's identity, so every VM made from the disk gets its own.
%post --erroronfail
rm -f /etc/NetworkManager/system-connections/* /etc/ssh/ssh_host_* /var/lib/systemd/random-seed
truncate -s 0 /etc/machine-id
cloud-init clean --logs
%end

%post --nochroot
echo "highly-available-kubernetes: install finished" >/dev/hvc0
%end
