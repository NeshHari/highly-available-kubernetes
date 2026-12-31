#!/usr/bin/env python3
"""Runs ./lab failover split and shows, while it happens, what the test's own logs say: what each copy of the
database answers, whether logins work and how many writes were confirmed. It changes nothing in the test.

To keep a recording: uvx asciinema rec --cols 46 --rows 24 --command tests/live.py split.cast
"""

import json
import os
import pathlib
import subprocess
import sys
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOGS = pathlib.Path(os.environ["LAB_STATE_DIR"]) / "logs"
SERVERS = {"cp1": "Server 1", "cp2": "Server 2", "cp3": "Server 3"}
WIDTH = 44
COLOURS = {"blue": "137;180;250", "teal": "148;226;213", "yellow": "249;226;175", "red": "243;139;168",
           "green": "166;227;161", "text": "205;214;244", "soft": "147;153;178", "line": "69;71;90"}


def paint(text, colour="text", bold=False):
    return f"\x1b[{'1;' if bold else ''}38;2;{COLOURS[colour]}m{text}\x1b[0m"


class Log:
    """A file that the test is still writing. Remembers its last answers."""

    def __init__(self, path):
        self.path, self.place, self.rest, self.confirmed = path, 0, "", 0
        self.role, self.answered, self.write = None, 0, None

    def new_lines(self):
        if not self.path or not self.path.exists():
            return []
        with self.path.open() as file:
            file.seek(self.place)
            text = self.rest + file.read()
            self.place = file.tell()
        *lines, self.rest = text.split("\n")
        return [line.split() for line in lines if line]


class Test:
    def __init__(self):
        self.began, self.cut, self.healed, self.target, self.result = time.time(), None, None, None, None
        self.copies = {node: Log(None) for node in SERVERS}
        self.logins, self.tape, self.last_login, self.story = Log(None), {}, None, []
        self.failed, self.in_a_row = False, 0
        self.process = subprocess.Popen(
            [os.environ.get("LAB", str(ROOT / "lab")), "failover", "split"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        for line in self.process.stdout:
            if line.startswith("==> Killing network of "):
                self.target, self.cut = line.split()[-1], time.time()
                self.tell(self.cut, f"{SERVERS[self.target]} loses its network", "yellow")
            elif line.startswith("==> Bringing"):
                self.healed = time.time()
                self.tell(self.healed, "The network is repaired", "soft")
            elif line.startswith("{"):
                self.result = json.loads(line)

    def tell(self, when, text, colour):
        if all(text != known for _, known, _ in self.story):
            self.story.append((when, text, colour))
            self.story.sort()

    def find_logs(self):
        """The test names its logs after the server and the time, so take the newest since this began."""
        found = [path for path in LOGS.glob("failover-*.login") if path.stat().st_mtime >= self.began]
        if found:
            base = str(max(found, key=lambda path: path.stat().st_mtime))[: -len(".login")]
            self.logins.path = pathlib.Path(base + ".login")
            for node, log in self.copies.items():
                log.path = pathlib.Path(f"{base}.database.{node}")

    def read(self):
        now = time.time()
        if not self.logins.path:
            self.find_logs()
        for node, log in self.copies.items():
            for _, _, kind, answer, *_ in log.new_lines():
                if kind == "write":
                    log.write, log.confirmed = answer, log.confirmed + (answer == "ok")
                elif answer != "down":
                    log.role, log.answered = answer, now
                    if answer == "primary" and self.cut and node != self.target:
                        self.tell(now, f"{SERVERS[node]} takes over", "blue")
                    if answer == "replica" and self.healed and node == self.target:
                        self.tell(now, f"{SERVERS[node]} is back, as a copy", "teal")
        if self.cut and not self.healed and self.silent(self.copies[self.target]):
            self.tell(self.copies[self.target].answered, f"{SERVERS[self.target]} gives its last answer", "red")
        for _, answer, *_ in self.logins.new_lines():
            if answer == "ok":
                if self.failed and not self.in_a_row:
                    self.tell(now, "Logins work again", "green")
                self.last_login, self.in_a_row = now, self.in_a_row + 1
            elif answer == "fail" and self.cut:
                self.failed, self.in_a_row = True, 0
        works = self.last_login is not None and now - self.last_login < 2
        if self.last_login and not self.finished():
            self.tape[int(now - self.cut) if self.cut else int(now - self.began) - 10_000] = works
        return works

    def finished(self):
        """The test's login client stops by itself after 50 good logins in a row, so silence isn't a failure then."""
        return self.failed and self.in_a_row >= 50

    def silent(self, log):
        """Whether this copy has stopped answering while another one still does."""
        return max(other.answered for other in self.copies.values()) - log.answered > 2

    def screen(self):
        works, now = self.read(), time.time()
        lines = [paint("$ ", "soft") + paint("./lab failover split", bold=True), ""]
        for node, name in SERVERS.items():
            log = self.copies[node]
            if not log.role:
                state = paint("…", "soft")
            elif self.silent(log):
                state = paint("no answer", "red", True)
            elif log.role == "primary":
                state = paint("PRIMARY".ljust(11), "blue", True) + (
                    paint("confirms writes", "green") if log.write == "ok" else paint("can't confirm writes", "yellow"))
            else:
                state = paint("copy".ljust(11), "teal") + (
                    paint("refuses writes", "soft") if log.write == "refused" else paint("can't confirm writes", "yellow"))
            lines.append(f" {paint(name.ljust(11), bold=node == self.target)}{state}")
        lines += ["", f" {paint('Confirmed writes'.ljust(22), 'soft')}{paint(format(sum(log.confirmed for log in self.copies.values()), ','), bold=True)}"]
        lines.append(f" {paint('Logins'.ljust(22), 'soft')}" + (
            paint("…", "soft") if not self.last_login
            else paint(f"{self.in_a_row} in a row worked", "green") if self.finished()
            else paint("working", "green", True) if works
            else paint(f"none for {int(now - self.last_login)} s", "red", True)))
        ticks = [self.tape[second] for second in sorted(self.tape)][-WIDTH + 1:]
        lines += [" " + "".join(paint("▇", "green" if ok else "red") for ok in ticks), ""]
        clock = f"{int(now - self.cut) // 60}:{int(now - self.cut) % 60:02}" if self.cut else "-:--"
        lines += [f" {paint('Time since the cut'.ljust(22), 'soft')}{paint(clock, bold=True)}", " " + paint("─" * (WIDTH - 1), "line")]
        for when, text, colour in self.story:
            after = int(when - self.cut)
            lines.append(f" {paint(f'{after // 60}:{after % 60:02}', 'soft')}  {paint(text, colour)}")
        if self.result:
            result = self.result
            lines += [" " + paint("─" * (WIDTH - 1), "line"), " " + paint("The test compares every write:", "soft")]
            for name, value, good in (
                ("Confirmed", result["confirmed_database_writes"], True),
                ("Lost", result["lost_database_writes"], result["lost_database_writes"] == 0),
                ("Confirmed by both sides", result["writes_confirmed_by_both"], result["writes_confirmed_by_both"] == 0),
            ):
                lines.append(f" {paint(name.ljust(26), 'text')}{paint(format(value, ',').rjust(6), 'green' if good else 'red', True)}")
        return lines


def main():
    test, done, shown = Test(), None, {}
    sys.stdout.write("\x1b[2J\x1b[?25l")
    while True:
        # Writes only the lines that changed, which keeps a recording small.
        for row, line in enumerate(test.screen(), 1):
            if shown.get(row) != line:
                shown[row] = line
                sys.stdout.write(f"\x1b[{row}H{line}\x1b[K")
        sys.stdout.flush()
        if test.process.poll() is not None:
            done = done or time.time()
            if time.time() - done > 8:
                break
        time.sleep(0.1)
    sys.stdout.write("\x1b[?25h")
    sys.exit(test.process.returncode)


main()
