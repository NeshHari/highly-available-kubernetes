"""Runs inside a surviving node. Does one thing over and over, and prints a line per attempt:
"<epoch ms> ok|fail". Usage: probe_net.py dns|web|login|session|directory ADDRESS MAX_SECONDS

dns      look up a name
web      load a page
login    log in as a new session; at the end, print "lost" for each one that no longer works, and
         "unchecked" for each one that got no answer
session  keep 12 signed-in users busy; their number is added to each line
directory  like login, for a member of staff whose account and group are in the directory
"""

import base64
import http.client
import json
import os
import socket
import ssl
import struct
import subprocess
import sys
import threading
import time
import urllib.parse

KILLED = "/run/failover-killed"  # tests/failover.sh creates this once the kill is done
LOGIN_SITE = "login.hap.test"
USERS = 12  # enough that every Keycloak is sure to have some
SETTLE = 30  # keep testing this long after the kill, because some limits only run out later
ERRORS = (OSError, ValueError, http.client.HTTPException)


def dns(address):
    """Look up the cluster's own API name, with a fresh socket each time, like a new program would."""
    labels = "kubernetes.default.svc.cluster.local".split(".")
    name = b"".join(bytes([len(label)]) + label.encode() for label in labels) + b"\0"
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(1)
        sock.sendto(struct.pack(">6H", 1, 0x100, 1, 0, 0, 0) + name + struct.pack(">2H", 1, 1), (address, 53))
        reply = sock.recv(512)
    _, flags, _, answers = struct.unpack(">4H", reply[:8])
    return flags & 0xF == 0 and answers > 0


def web(address):
    """404 is Traefik's own answer for an unknown site, so it proves the whole path works."""
    connection = http.client.HTTPConnection(address, 80, timeout=2)
    try:
        connection.request("GET", "/")
        return connection.getresponse().status == 404
    finally:
        connection.close()


class Login:
    """Logs in over HTTPS. Needs root, to read the user's password from the cluster."""

    def __init__(self, realm="demo", user="tester", group=None):
        self.realm, self.user, self.group = realm, user, group

        def read(kind, name, key):
            kubectl = ["/usr/local/bin/k3s", "kubectl", "--namespace=keycloak", "get", kind, name]
            return json.loads(subprocess.check_output([*kubectl, "--output=json"]))["data"][key]

        self.tls = ssl.create_default_context(cadata=read("configmap", "platform-ca", "ca.crt"))
        self.password = base64.b64decode(read("secret", f"login-{user}", "password")).decode()
        self.confirmed = []

    def token(self, address, **form):
        """Ask for a login token. The certificate must be valid for the site's real name."""
        connection = http.client.HTTPConnection(LOGIN_SITE, timeout=2)
        try:
            plain = socket.create_connection((address, 443), timeout=2)
            connection.sock = self.tls.wrap_socket(plain, server_hostname=LOGIN_SITE)
            body = urllib.parse.urlencode({"client_id": "failure-test", **form})
            headers = {"Content-Type": "application/x-www-form-urlencoded"}
            connection.request("POST", f"/realms/{self.realm}/protocol/openid-connect/token", body, headers)
            response = connection.getresponse()
            if response.status >= 500:
                raise OSError(f"server error {response.status}")
            if response.status != 200:
                return None
            tokens = json.load(response)
            if self.group and self.group not in self.groups(tokens["access_token"]):
                return None
            return tokens["refresh_token"]
        finally:
            connection.close()

    @staticmethod
    def groups(token):
        """The directory groups that Keycloak lists in a login token, for applications to use."""
        content = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(content + "=" * (-len(content) % 4))).get("groups", [])

    def __call__(self, address):
        session = self.token(address, grant_type="password", username=self.user, password=self.password)
        if session:
            self.confirmed.append(session)
        return bool(session)

    def refresh(self, address, session):
        return bool(self.token(address, grant_type="refresh_token", refresh_token=session))

    def check(self, address):
        """Use every confirmed login again, from before and during the failure. Returns how many no
        longer work, and how many couldn't be checked: no answer doesn't mean the login is lost."""
        lost, unchecked, end = 0, list(self.confirmed), time.monotonic() + 60
        while unchecked and time.monotonic() < end:
            try:
                lost += not self.refresh(address, unchecked[-1])
                unchecked.pop()
            except ERRORS:
                time.sleep(1)
        return lost, len(unchecked)


def repeat(attempt, max_seconds, pause, label=""):
    """Try until it has settled after the kill: the same finish rule as tests/probe.sh."""
    end, killed_at, streak = time.monotonic() + max_seconds, None, 0
    while time.monotonic() < end:
        try:
            ok = attempt()
        except ERRORS:
            ok = False
        sys.stdout.write(f"{time.time_ns() // 1_000_000} {'ok' if ok else 'fail'}{label}\n")
        sys.stdout.flush()
        streak = streak + 1 if ok else 0
        if killed_at is None and os.path.exists(KILLED):
            killed_at = time.monotonic()
        if killed_at and time.monotonic() - killed_at > SETTLE and streak >= 50:
            break
        time.sleep(pause)


def main():
    kind, address, max_seconds = sys.argv[1], sys.argv[2], float(sys.argv[3])
    if kind == "session":
        login = Login()
        while len(login.confirmed) < USERS:
            login(address)
        threads = [
            threading.Thread(
                target=repeat,
                args=(lambda session=session: login.refresh(address, session), max_seconds, 0.2, f" {number}"),
            )
            for number, session in enumerate(login.confirmed)
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        return
    if kind == "login":
        attempt = Login()
    elif kind == "directory":
        attempt = Login("company", "employee", "engineers")
    else:
        attempt = {"dns": dns, "web": web}[kind]
    repeat(lambda: attempt(address), max_seconds, 0.04)
    if isinstance(attempt, Login):
        for result, count in zip(("lost", "unchecked"), attempt.check(address)):
            for _ in range(count):
                print(time.time_ns() // 1_000_000, result, flush=True)


main()
