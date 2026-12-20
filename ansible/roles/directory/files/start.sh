#!/usr/bin/env bash
# Runs inside the container. The first start creates the directory, or joins the one that another
# server already runs. Every later start only serves it.
set -euo pipefail

private=/run/directory # the passwords and the certificate, from Ansible
secret() { cat "$private/directory-$1"; }
done=/var/lib/samba/setup-finished

if [[ ! -e $done ]]; then
  # Clear what an interrupted first start may have left behind.
  find /etc/samba /var/lib/samba -mindepth 1 -delete
  options=(
    --option="netbios name=$DC_NAME"
    --option="interfaces=lo eth0" --option="bind interfaces only=yes"
    --option="dns forwarder=$DNS_FORWARDER"
    --option="tls certfile=$private/tls.crt"
    --option="tls keyfile=$private/tls.key"
    --option="tls cafile=$private/ca.crt"
  )
  if [[ $JOIN == true ]]; then
    samba-tool domain join "$REALM" DC --username=Administrator --password="$(secret admin-password)" \
      --dns-backend=SAMBA_INTERNAL "${options[@]}"
  else
    samba-tool domain provision --server-role=dc --realm="${REALM^^}" --domain=CORP \
      --dns-backend=SAMBA_INTERNAL --adminpass="$(secret admin-password)" "${options[@]}"
    # Expiring passwords would stop the lab's logins after 42 days.
    samba-tool domain passwordsettings set --max-pwd-age=0
    samba-tool ou add OU=Staff
    samba-tool group add engineers --groupou=OU=Staff
    # Keycloak looks people up with this account. It has no rights beyond reading.
    samba-tool user create keycloak "$(secret keycloak-password)" --description="Looks people up for Keycloak"
    samba-tool user create employee "$(secret employee-password)" --userou=OU=Staff \
      --given-name=Example --surname=Employee --mail-address="employee@$REALM"
    samba-tool group addmembers engineers employee
  fi
  touch "$done"
fi

cp /var/lib/samba/private/krb5.conf /etc/krb5.conf
# A change that could not be copied, such as during a restart, is tried again after 30 seconds
# instead of Samba's 5 minutes.
exec samba --foreground --no-process-group --debug-stdout --option="dreplsrv:periodic_interval=30"
