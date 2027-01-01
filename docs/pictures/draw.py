#!/usr/bin/env python3
"""Draws every picture in the documentation. Needs only Python.

docs/pictures/draw.py           draw them again, after changing this file
docs/pictures/draw.py LOGS      first read the login attempts again from the logs of ./lab failover

Every colour is Catppuccin Latte or Mocha, as on the website: blue is in charge, teal is a copy, yellow is waiting, red has stopped.
"""

import base64
import json
import pathlib
import sys
from html import escape as escape_html

HERE = pathlib.Path(__file__).parent
FONTS = HERE.parent / "assets" / "fonts"
ATTEMPTS = HERE / "logins.jsonl"

FLOOR, EDGE, FACE, WHITE = "#DCE0E8", "#BCC0CC", "#EFF1F5", "#EFF1F5"
INK, SOFT, LINE = "#4C4F69", "#5C5F77", "#BCC0CC"
BLUE, PALE, RED, YELLOW, TEAL = "#1E66F5", "#E6E9EF", "#D20F39", "#DF8E1D", "#179299"
W = 960

ICONS = {  # each on a grid of 24 by 24
    "split": "M3 12h6L15 5h6M9 12l6 7h6",
    "sign": "M12 3v18M5 5.5h11l3.5 3.25L16 12H5z",
    "key": "M12.5 8a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0M11.2 11.2L20 20M15.5 15.5l3-3M19 19l2-2",
    "database": "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
    "trio": "M14.6 5a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0M7.6 18.5a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0"
    "M21.6 18.5a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0M10.7 7.3L6.3 16.2M13.3 7.3l4.4 8.9M7.6 18.5h8.8",
    "person": "M16 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4 21c0-9 16-9 16 0",
    "box": "M4.5 8v12h15V8M3 4h18v4H3zM9.5 12.5h5",
    "window": "M3 4.5h18v15H3zM3 9.5h18M6 7h.1M9 7h.1",
    "branch": "M8.4 5a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 1 1 4.8 0M8.4 19a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 1 1 4.8 0"
    "M20.4 8a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 1 1 4.8 0M6 7.4v9.2M18 10.4c0 4.6-12 1.6-12 6.2",
    "shield": "M12 3l7.5 3v5.5c0 5-3.5 8-7.5 9.5c-4-1.5-7.5-4.5-7.5-9.5V6zM8.5 12l2.5 2.5l4.5-5",
    "laptop": "M5 5h14v10.5H5zM2 19h20",
    "terminal": "M3 4.5h18v15H3zM7 9l3.5 3L7 15M12.5 15.5h4.5",
    "loop": "M20 12a8 8 0 1 1-2.5-5.8M18 2.5v4h-4",
    "server": "M4 4h16v7H4zM4 13h16v7H4zM7.5 7.5h.1M7.5 16.5h.1",
}


def escape(text):
    return escape_html(text.replace("'", "’"))


NORMAL = 330  # before any of the failures, logins were up to 327 ms apart


def seconds(milliseconds):
    if milliseconds < 950:
        return f"{milliseconds / 1000:.2f} s"
    return f"{milliseconds / 1000:.1f} s" if milliseconds < 10000 else f"{milliseconds / 1000:.0f} s"


# The embedding page sets color-scheme on the image. Attribute selectors keep
# standalone drawings usable in viewers that only understand SVG attributes.
MOCHA = {
    FLOOR: "#11111B", EDGE: "#45475A", FACE: "#1E1E2E", INK: "#CDD6F4",
    SOFT: "#BAC2DE", BLUE: "#89B4FA", PALE: "#313244", RED: "#F38BA8",
    YELLOW: "#F9E2AF", TEAL: "#94E2D5", "#7287FD": "#B4BEFE",
}
DARK = "@media(prefers-color-scheme:dark){" + "".join(
    f'[{prop}="{day}"]{{{prop}:{night}}}' for day, night in MOCHA.items() for prop in ("fill", "stroke")
) + "}"


class Picture:
    def __init__(self, name, height, title, text, width=W):
        self.name, self.height, self.title, self.text, self.width, self.parts = name, height, title, text, width, []

    def add(self, part):
        self.parts.append(part)

    def box(self, x, y, w, h, fill=FACE, stroke=None, r=8, width=2):
        line = f' stroke="{stroke}" stroke-width="{width}"' if stroke else ""
        self.add(f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="{r}" fill="{fill}"{line}/>')

    def say(self, x, y, text, size=16, weight=400, fill=INK, anchor="start", over=None):
        """One line of text, or several if given a list. "over" is a colour that keeps it readable on top of lines."""
        halo = f' stroke="{over}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"' if over else ""
        for number, line in enumerate([text] if isinstance(text, str) else text):
            self.add(
                f'<text x="{x:g}" y="{y + number * size * 1.3:g}" font-size="{size}" font-weight="{weight}"'
                f' fill="{fill}" text-anchor="{anchor}"{halo}>{escape(line)}</text>'
            )

    def line(self, points, color=LINE, width=1.5, dash=None):
        path = "M" + " L".join(f"{x:g} {y:g}" for x, y in points)
        dots = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="{width}"{dots}/>')

    def icon(self, x, y, name, size=22, color=INK):
        self.add(
            f'<path transform="translate({x:g} {y:g}) scale({size / 24:g})" d="{ICONS[name]}" fill="none" stroke="{color}"'
            f' stroke-width="{2 * 24 / max(size, 20):.2g}" stroke-linecap="round" stroke-linejoin="round"/>'
        )

    def lamp(self, x, y, color=BLUE, lit=True):
        if lit:
            self.add(f'<circle cx="{x:g}" cy="{y:g}" r="11" fill="{color}" opacity=".2"/>')
        self.add(f'<circle cx="{x:g}" cy="{y:g}" r="6" fill="{color if lit else FACE}" stroke="{color}" stroke-width="2"/>')

    def plate(self, x, y, name, size=16):
        """An engraved name plate. Returns its width."""
        width = len(name) * size * 0.56 + 22
        self.box(x, y, width, size * 1.75, INK, r=5)
        self.say(x + width / 2, y + size * 1.22, name, size, 600, WHITE, "middle")
        return width

    def module(self, x, y, w, h, name, lit=True, color=BLUE):
        """One machine: a panel with a name plate and a lamp."""
        self.box(x, y + 5, w, h, EDGE, r=12)
        self.box(x, y, w, h, FACE, INK, r=12)
        self.plate(x + 14, y + 13, name)
        if lit is not None:
            self.lamp(x + w - 26, y + 27, color, lit)

    def program(self, x, y, w, icon, name, note="", working=True):
        """A program on a machine: filled if it is doing the work, outlined if it is ready to."""
        self.box(x, y, w, 40, BLUE if working else PALE, None if working else BLUE, 7, 1.5)
        ink = WHITE if working else INK
        self.icon(x + 11, y + 9.5, icon, 21, ink)
        self.say(x + 42, y + 26, name, 16.5, 600, ink)
        self.say(x + w - 13, y + 25.5, note, 14.5, 400, ink, "end")

    def cable(self, points, color=INK, arrow=True, dash=None, width=4, start=False):
        """A cable with round corners, between points that share an x or a y."""
        points = [point for point, before in zip(points, [None, *points]) if point != before]
        (ax, ay), (bx, by) = points[-2:]
        dx, dy = (bx > ax) - (bx < ax), (by > ay) - (by < ay)
        if arrow:
            tip = [(bx, by), (bx - dx * 13 - dy * 8, by - dy * 13 - dx * 8), (bx - dx * 13 + dy * 8, by - dy * 13 + dx * 8)]
            self.add(f'<path d="M{" L".join(f"{x:g} {y:g}" for x, y in tip)}z" fill="{color}"/>')
            points = [*points[:-1], (bx - dx * 10, by - dy * 10)]
        path = f"M{points[0][0]:g} {points[0][1]:g}"
        for before, corner, after in zip(points, points[1:], points[2:]):
            bend = []
            for other in (before, after):
                far = abs(other[0] - corner[0]) + abs(other[1] - corner[1])
                part = min(14, far / 2) / far
                bend.append((corner[0] + (other[0] - corner[0]) * part, corner[1] + (other[1] - corner[1]) * part))
            path += f" L{bend[0][0]:g} {bend[0][1]:g} Q{corner[0]:g} {corner[1]:g} {bend[1][0]:g} {bend[1][1]:g}"
        path += f" L{points[-1][0]:g} {points[-1][1]:g}"
        dots = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="{width}"{dots}/>')
        if start:
            self.add(f'<circle cx="{points[0][0]:g}" cy="{points[0][1]:g}" r="6" fill="{FACE}" stroke="{color}" stroke-width="3"/>')

    def save(self):
        faces = "".join(
            f"@font-face{{font-family:Atkinson;font-weight:{weight};src:url(data:font/woff2;base64,"
            f"{base64.b64encode((FONTS / f'atkinson-{file}.woff2').read_bytes()).decode()})}}"
            for weight, file in ((400, "regular"), (600, "semibold"))
        )
        stripes = (
            '<pattern id="stripes" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
            f'<rect width="14" height="14" fill="{YELLOW}"/><rect width="5" height="14" fill="{INK}" opacity=".26"/></pattern>'
        )
        (HERE / f"{self.name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.width} {self.height}" width="{self.width}" height="{self.height}"'
            f' role="img" aria-labelledby="t d" font-family="Atkinson, \'Helvetica Neue\', Arial, sans-serif">\n'
            f'<title id="t">{escape(self.title)}</title>\n<desc id="d">{escape(self.text)}</desc>\n'
            f"<style>{faces}{DARK}</style>\n<defs>{stripes}</defs>\n"
            f'<rect width="{self.width}" height="{self.height}" rx="16" fill="{FLOOR}"/>\n' + "\n".join(self.parts) + "\n</svg>\n"
        )


# --- The login attempts around each kill -------------------------------------------------------------------------

RUNS = [  # log name, what was killed, which client saw it first (some kills never reach the login client)
    ("dc1-20261219T211611", "A directory server", "directory"),
    ("lb2-20261219T211731", "The active load balancer", "directory"),
    ("lb1-20261219T211847", "HAProxy only", "directory"),
    ("cp2-20261219T211954", "A PostgreSQL replica", "api"),
    ("cp1-20261219T212227", "The PostgreSQL primary", "directory"),
    ("cp3-20261219T212507", "The new primary", "directory"),
]


def read_attempts(logs):
    """Times count from the last success before the longest gap. The machine died shortly after it."""

    def rows(run, client):
        for line in (logs / f"failover-{run}.{client}").read_text().splitlines():
            time, result, *_ = line.split()
            if result in ("ok", "fail"):
                yield int(time), result

    def gap(run, client):
        good = [time for time, result in rows(run, client) if result == "ok"]
        return max((after - before, before) for before, after in zip(good, good[1:]))

    with ATTEMPTS.open("w") as out:
        for run, what, client in RUNS:
            _, zero = gap(run, client)
            attempts = list(rows(run, "directory"))
            record = {"run": run, "machine": run.split("-")[0], "killed": what}
            record["longest_gap_ms"] = gap(run, "directory")[0]
            for key, result in (("worked_ms", "ok"), ("failed_ms", "fail")):
                record[key] = [time - zero for time, outcome in attempts if outcome == result]
            out.write(json.dumps(record) + "\n")


def read_runs():
    """Each test, with the gap between two logins that was the longest."""
    for line in ATTEMPTS.read_text().splitlines():
        run = json.loads(line)
        worked = run["worked_ms"]
        run["gap"] = max(zip(worked, worked[1:]), key=lambda pair: pair[1] - pair[0])
        run["normal"] = run["longest_gap_ms"] <= NORMAL
        yield run


def logins():
    runs = list(read_runs())
    top, step, left, start, scale = 134, 66, 322, -3, 7.35
    bottom = top + step * len(runs)
    gaps = [seconds(run["longest_gap_ms"]) for run in runs]
    p = Picture(
        "logins", bottom + 78, "Staff logins while a machine is killed, one mark for each attempt",
        "Six strips, one per test. Each mark is one login attempt. A red line marks the last success before the gap, and a strip"
        " turns grey where its test ended. The longest time without a login: "
        + ", ".join(f"{gap} for {run['killed'][0].lower()}{run['killed'][1:]}" for gap, run in zip(gaps, runs)) + ".",
    )  # fmt: skip

    def x(second):
        return left + (second - start) * scale

    p.say(28, 46, "Staff logins during each failure", 26, 600)
    p.say(28, 74, "Each mark is one login attempt by a member of staff, read from the test logs.", 16, fill=SOFT)
    p.box(x(start) - 10, top - 10, 69 * scale + 20, step * len(runs) + 12, WHITE, INK, r=6)
    for second in range(0, 66, 5):
        p.line([(x(second), top - 9), (x(second), bottom + 1)], LINE if second % 10 == 0 else PALE, 1.2)
    for second in range(10, 61, 10):
        p.say(x(second), bottom + 26, f"{second} s", 15, fill=SOFT, anchor="middle")
    p.say(932, top - 20, "Longest gap", 15, fill=SOFT, anchor="end")
    for number, (run, gap) in enumerate(zip(runs, gaps)):
        y = top + step * number
        if number:
            p.line([(x(start) - 9, y - 4), (x(66) + 9, y - 4)], PALE, 1.2)
        wide = p.plate(28, y + 13, run["machine"])
        p.say(38 + wide, y + 32, run["killed"], 16.5, 600)
        if run["normal"]:
            p.say(38 + wide, y + 51, "Line: last Kubernetes API success", 13.5, fill=SOFT)
        else:
            begin, end = (time / 1000 for time in run["gap"])
            p.add(f'<rect x="{x(begin):.1f}" y="{y + 4}" width="{(end - begin) * scale:.1f}" height="46" fill="{RED}" opacity=".16"/>')
        ended = max(run["worked_ms"] + run["failed_ms"]) / 1000
        if ended < 66:
            p.add(f'<rect x="{x(ended) + 2:.1f}" y="{y - 4 + (number == 0) * -4}" width="{x(66) + 8 - x(ended) - 2:.1f}" height="{step - 2 + (number == 0) * 4}" fill="{FLOOR}"/>')
        for key, color, height in (("worked_ms", BLUE, 38), ("failed_ms", RED, 16)):
            marks = "".join(
                f"M{x(time / 1000):.1f} {y + 27 - height / 2:g}v{height}"
                for time in run[key]
                if start * 1000 <= time <= 66000
            )
            p.add(f'<path d="{marks}" stroke="{color}" stroke-width="1.2" fill="none"/>')
        p.say(932, y + 35, gap, 24, 600, SOFT if run["normal"] else RED, "end")
    p.line([(x(0), top - 18), (x(0), bottom + 8)], RED, 3)
    p.say(x(0), bottom + 26, "Last success", 15, 600, RED, "middle")
    p.box(28, bottom + 46, 3, 16, BLUE, r=0)
    p.say(38, bottom + 59, "Worked", 15, fill=SOFT)
    p.box(104, bottom + 50, 3, 8, RED, r=0)
    p.say(114, bottom + 59, "Failed", 15, fill=SOFT)
    p.box(176, bottom + 46, 26, 16, FLOOR, LINE, r=2, width=1)
    p.say(210, bottom + 59, "Test ended", 15, fill=SOFT)
    p.say(932, bottom + 59, "One run each. The moment of the power cut wasn't recorded: it follows the last success.", 14.5, fill=SOFT, anchor="end")
    p.save()


def logins_small():
    """The same for a phone, with each name above its strip."""
    runs = list(read_runs())
    top, step, left, start, scale, width = 84, 82, 20, -3, 5.07, 390
    bottom = top + step * len(runs)
    p = Picture("logins-small", bottom + 104, "Staff logins while a machine is killed", "A narrow version of logins.svg.", width)

    def x(second):
        return left + (second - start) * scale

    p.say(20, 36, "Staff logins during each failure", 20, 600)
    p.say(20, 60, "Each mark is one login attempt.", 15, fill=SOFT)
    for number, run in enumerate(runs):
        y, gap = top + step * number, seconds(run["longest_gap_ms"])
        wide = p.plate(20, y, run["machine"], 14)
        p.say(28 + wide, y + 17, run["killed"], 15, 600)
        p.say(370, y + 17, gap, 17, 600, SOFT if run["normal"] else RED, "end")
        p.box(x(start), y + 31, 69 * scale, 36, FLOOR, LINE, r=3, width=1)
        ended = min(max(run["worked_ms"] + run["failed_ms"]) / 1000, 66)
        p.box(x(start), y + 31, (ended - start) * scale + 2, 36, WHITE, r=3)
        if not run["normal"]:
            begin, end = (time / 1000 for time in run["gap"])
            p.add(f'<rect x="{x(begin):.1f}" y="{y + 31}" width="{(end - begin) * scale:.1f}" height="36" fill="{RED}" opacity=".16"/>')
        for key, color, height in (("worked_ms", BLUE, 28), ("failed_ms", RED, 12)):
            marks = "".join(f"M{x(time / 1000):.1f} {y + 49 - height / 2:g}v{height}" for time in run[key] if start * 1000 <= time <= 66000)
            p.add(f'<path d="{marks}" stroke="{color}" stroke-width="1" fill="none"/>')
        p.line([(x(0), y + 28), (x(0), y + 70)], RED, 2.5)
    p.say(x(start), bottom + 8, "Last success", 14, 600, RED)
    for second in range(20, 61, 20):
        p.say(x(second), bottom + 8, f"{second} s", 14, fill=SOFT, anchor="middle")
    p.box(20, bottom + 28, 3, 16, BLUE, r=0)
    p.say(30, bottom + 41, "Worked", 14, fill=SOFT)
    p.box(96, bottom + 32, 3, 8, RED, r=0)
    p.say(106, bottom + 41, "Failed", 14, fill=SOFT)
    p.box(164, bottom + 28, 24, 16, FLOOR, LINE, r=2, width=1)
    p.say(196, bottom + 41, "Test ended", 14, fill=SOFT)
    p.say(20, bottom + 68, ["One run each. The moment of the power cut wasn't", "recorded: it follows the last success."], 14, fill=SOFT)
    p.save()


def small_ones():
    """The website's icon: a server as a stack of programs, with one of them in charge."""
    parts = []
    for y, top, left, right in ((20, WHITE, "#BCC0CC", "#9CA0B0"), (14.5, "#7287FD", BLUE, "#4C4F69"), (9, WHITE, "#BCC0CC", "#9CA0B0")):
        parts.append(f'<path d="M5 {y}l11 5.5v3.5l-11-5.5z" fill="{left}"/><path d="M27 {y}l-11 5.5v3.5l11-5.5z" fill="{right}"/>')
        parts.append(f'<path d="M16 {y - 5.5:g}l11 5.5l-11 5.5l-11-5.5z" fill="{top}"/>')
    (FONTS.parent / "icon.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">{"".join(parts)}</svg>\n')


# --- The machines ------------------------------------------------------------------------------------------------


def machines():
    p = Picture(
        "machines", 786, "The eight machines and what runs on each",
        "Two load balancers share a virtual IP. Behind them, three servers each run Traefik, Keycloak, PostgreSQL and etcd."
        " Below, outside the cluster: two directory servers and a backup server.",
    )  # fmt: skip
    p.cable([(480, 66), (480, 86), (300, 86), (300, 112)])
    p.cable([(490, 86), (660, 86), (660, 112)], SOFT, dash="7 6", width=2.5)
    p.box(292, 22, 376, 46, INK, r=10)
    p.icon(310, 33, "window", 24, WHITE)
    p.say(346, 51, "Clients connect to 192.168.104.250", 17.5, 600, WHITE)

    p.cable([(300, 212), (300, 244), (180, 244), (180, 274)])
    p.cable([(300, 212), (300, 244), (780, 244), (780, 274)])
    p.cable([(480, 244), (480, 274)])
    p.cable([(152, 168), (20, 168), (20, 568), (180, 568), (180, 606)])
    p.cable([(170, 568), (480, 568), (480, 606)])
    p.module(150, 116, 300, 100, "lb1")
    p.program(164, 162, 272, "split", "HAProxy", "Holds the virtual IP")
    p.module(510, 116, 300, 100, "lb2")
    p.program(524, 162, 272, "split", "HAProxy", "Standby", False)

    rows = [
        ("sign", "Traefik", ("", "", ""), (1, 1, 1)),
        ("key", "Keycloak", ("", "", ""), (1, 1, 1)),
        ("database", "PostgreSQL", ("Primary", "Replica", "Replica"), (1, 0, 0)),
        ("trio", "etcd", ("Follower", "Leader", "Follower"), (0, 1, 0)),
    ]
    for column, name in enumerate(("cp1", "cp2", "cp3")):
        x = 40 + column * 300
        p.module(x, 278, 280, 248, name)
        for row, (icon, program, notes, working) in enumerate(rows):
            p.program(x + 14, 326 + row * 47, 252, icon, program, notes[column], working[column])
    for y in (440, 487):  # what is copied between the servers
        for x in (306, 606):
            p.cable([(x, y), (x + 48, y)], BLUE, False, start=True)
            p.add(f'<circle cx="{x + 48}" cy="{y}" r="6" fill="{FACE}" stroke="{BLUE}" stroke-width="3"/>')

    p.say(204, 556, "Staff passwords are checked through lb1", 15, fill=SOFT)
    p.module(40, 610, 280, 100, "dc1")
    p.program(54, 656, 252, "person", "Samba", "Staff accounts")
    p.module(340, 610, 280, 100, "dc2")
    p.program(354, 656, 252, "person", "Samba", "Staff accounts")
    p.cable([(780, 531), (780, 606)], YELLOW, width=6)
    p.say(800, 574, "Backups", 15, fill=SOFT)
    p.module(640, 610, 280, 100, "backup")
    p.program(654, 656, 252, "box", "SeaweedFS", "S3 storage")

    p.box(40, 742, 22, 22, BLUE, r=5)
    p.say(70, 759, "Active", 15.5, fill=SOFT)
    p.box(142, 742, 22, 22, PALE, BLUE, 5, 1.5)
    p.say(172, 759, "Replica, follower or standby", 15.5, fill=SOFT)
    p.cable([(398, 753), (438, 753)], BLUE, False, start=True)
    p.add(f'<circle cx="438" cy="753" r="6" fill="{FACE}" stroke="{BLUE}" stroke-width="3"/>')
    p.say(454, 759, "Replication. The roles can move to another machine.", 15.5, fill=SOFT)
    p.save()


# --- One staff login ---------------------------------------------------------------------------------------------


def login_path():
    lanes = [
        ("window", "Client"), ("split", "Load balancer"), ("sign", "Traefik"), ("key", "Keycloak"),
        ("person", "Directory server"), ("database", "PostgreSQL primary"), ("database", "PostgreSQL replica"),
    ]  # fmt: skip
    xs = [122 + 127 * number for number in range(len(lanes))]
    steps = [  # the numbers match the list on the page. Then: from, to, text, is an answer
        (1, 0, 1, "Name, password", False),
        (2, 1, 2, "TLS, not opened", False),
        (3, 2, 3, "Same server", False),
        (4, 3, 4, "Check password", False),
        (4, 4, 3, "Valid, groups", True),
        (5, 3, 5, "Write session", False),
        (5, 5, 6, "Replicate", False),
        (5, 6, 5, "Stored", True),
        (5, 5, 3, "Committed", True),
        (6, 3, 0, "Login succeeded", True),
    ]
    top, gap = 164, 47
    height = top + gap * len(steps) + 8
    p = Picture(
        "login-path", height, "What happens during one staff login",
        "The client connects to the load balancer, which forwards it to Traefik and Keycloak on one server. Keycloak checks the"
        " password with a directory server and writes the session to the PostgreSQL primary, which waits for a replica.",
    )  # fmt: skip
    groups = {}
    for number, step in enumerate(steps):
        groups.setdefault(step[0], []).append(top + gap * number)
    for name, ys in groups.items():
        p.box(20, ys[0] - 30, 920, ys[-1] - ys[0] + 43, FACE if name % 2 else FLOOR, r=8)
        middle = (ys[0] + ys[-1]) / 2 - 8
        p.add(f'<circle cx="46" cy="{middle:g}" r="15" fill="{INK}"/>')
        p.say(46, middle + 6, str(name), 17, 600, WHITE, "middle")
    for x, (icon, name) in zip(xs, lanes):
        p.line([(x, 66), (x, height - 22)], EDGE, 3)
        p.box(x - 24, 20, 48, 48, INK, r=11)
        p.icon(x - 14, 30, icon, 28, WHITE)
        first, _, rest = name.partition(" ")
        p.say(x, 90, [first, rest] if rest else first, 15.5, 600, anchor="middle", over=FLOOR)
    for number, (group, start, end, text, answer) in enumerate(steps):
        y = top + gap * number
        way = 1 if end > start else -1
        back = FACE if group % 2 else FLOOR
        p.cable([(xs[start], y), (xs[end] - way * 3, y)], BLUE if answer else INK, dash="8 5" if answer else None, width=3)
        p.say((xs[start] + xs[end]) / 2 - way * 3, y - 10, text, 15.5, 600 if group == 6 else 400, anchor="middle", over=back)
    p.save()


# --- How the database moves --------------------------------------------------------------------------------------


def takeover():
    """Run 79, to scale. The times come from the logs quoted in tests/measurements.md."""
    left, scale = 30, 15
    p = Picture(
        "takeover", 262, "Where a 60-second outage went",
        "A time line of run 79. Until 19 seconds, a new Kubernetes controller manager waits to become leader. At 30 seconds the"
        " node is marked NotReady. At 33 seconds the failover starts, and the replica waits for the old lease until 49 seconds."
        " It is promoted at 50 seconds, the other replica follows at 55, and the first login succeeds at 60.",
    )  # fmt: skip
    p.say(left, 46, "Where a 60-second outage went (run 79)", 24, 600)
    for begin, end, fill, text in (
        (0, 19, "url(#stripes)", ["Waiting for a new", "controller manager"]),
        (19, 30, "url(#stripes)", ["Waiting for the", "node’s heartbeat"]),
        (33, 49, "url(#stripes)", ["The replica waits for", "the old primary’s lease"]),
        (30, 33, BLUE, None),
        (49, 55, BLUE, None),
        (55, 60, BLUE, None),
    ):
        p.box(left + begin * scale, 122, (end - begin) * scale - 2, 56, fill, None, 4)
        if text:
            p.say(left + begin * scale + 2, 86, text, 15.5)
    for second, text, anchor in (
        (0, ["Power", "cut"], "start"), (19, ["New", "leader"], "middle"), (30, ["Node", "NotReady"], "end"), (33, ["Failover", "starts"], "start"),
        (49, ["Lease", "taken"], "end"), (55, ["Replica", "follows"], "end"), (60, ["First", "login"], "end"),
    ):  # fmt: skip
        x = left + second * scale - 1
        p.line([(x, 118), (x, 190)], INK, 2)
        shift = {"start": -1, "middle": 0, "end": 1}[anchor]
        p.say(x + shift, 210, f"{second} s", 16, 600, anchor=anchor)
        p.say(x + shift, 230, text, 14.5, fill=SOFT, anchor=anchor)
    p.save()


def takeover_small():
    """The same for a phone, from top to bottom."""
    top, scale = 84, 7.4
    p = Picture("takeover-small", 560, "Where a 60-second outage went", "A narrow version of takeover.svg.", 390)
    p.say(20, 36, "Where a 60-second outage went", 20, 600)
    p.say(20, 58, "Run 79", 15, fill=SOFT)
    for begin, end, text in (
        (0, 19, ["Waiting for a new", "controller manager"]), (19, 30, ["Waiting for the", "node’s heartbeat"]), (30, 33, None),
        (33, 49, ["The replica waits for", "the old primary’s lease"]), (49, 55, None), (55, 60, None),
    ):  # fmt: skip
        p.box(20, top + begin * scale, 46, (end - begin) * scale - 2, "url(#stripes)" if text else BLUE, None, 4)
        if text:
            p.say(146, top + (begin + end) / 2 * scale, text, 14.5, fill=SOFT)
    for second, text in (
        (0, "Power cut"), (19, "New leader"), (30, "Node NotReady"), (33, "Failover starts"), (49, "Lease taken"), (55, "Replica follows"), (60, "First login"),
    ):  # fmt: skip
        y = top + second * scale - 1
        p.line([(16, y), (78, y)], INK, 2)
        p.say(88, y + 5, f"{second} s", 15.5, 600)
        p.say(146, y + 5, text, 15.5, 600)
    p.save()


# --- How a change gets there -------------------------------------------------------------------------------------


def changes():
    p = Picture(
        "changes", 452, "Two ways in: Ansible for the machines, Git for the cluster",
        "On the operator's Mac, ./lab provision runs Ansible, which configures the machines over SSH. A push to GitHub is picked up by"
        " Argo CD, which deploys it and reverts manual changes.",
    )  # fmt: skip
    p.module(30, 30, 224, 350, "Operator\u2019s Mac", None)
    for y, icon, name, notes in (
        (82, "terminal", "ansible/", ["The machines, K3s,", "keys and passwords"]),
        (230, "branch", "gitops/", ["Applications, and", "Argo CD itself"]),
    ):
        p.box(46, y, 192, 122, PALE, BLUE, 8, 1.5)
        p.icon(60, y + 15, icon, 26, BLUE)
        p.say(96, y + 35, name, 18.5, 600)
        p.say(60, y + 72, notes, 15.5, fill=SOFT)

    p.module(604, 30, 326, 350, "Eight machines", None)
    p.box(620, 82, 294, 106, BLUE, r=8)
    p.icon(636, 97, "server", 26, WHITE)
    p.say(674, 117, "RHEL, HAProxy, Samba", 17.5, 600, WHITE)
    p.say(636, 152, ["Users, firewall, hardening, backups", "and K3s itself"], 15.5, fill=WHITE)
    p.box(620, 206, 294, 158, PALE, BLUE, 8, 1.5)
    p.say(636, 234, "Kubernetes", 17.5, 600)
    for x, width, icon, name, note in ((636, 116, "loop", "Argo CD", "Compares"), (790, 108, "key", "Keycloak", "And the rest")):
        p.box(x, 250, width, 98, BLUE, r=8)
        p.icon(x + width / 2 - 12, 261, icon, 24, WHITE)
        p.say(x + width / 2, 309, name, 16, 600, WHITE, "middle")
        p.say(x + width / 2, 331, note, 14.5, 400, WHITE, "middle")
    p.cable([(752, 299), (788, 299)])

    p.cable([(240, 135), (618, 135)])
    p.say(426, 118, "./lab provision", 19, 600, anchor="middle")
    p.say(426, 164, "Ansible, over SSH", 15.5, fill=SOFT, anchor="middle")
    p.box(340, 250, 160, 103, EDGE, r=12)
    p.box(340, 246, 160, 102, FACE, INK, r=12)
    p.icon(407, 259, "branch", 27)
    p.say(420, 309, "GitHub", 18, 600, anchor="middle")
    p.say(420, 331, "Keeps the history", 14.5, fill=SOFT, anchor="middle")
    p.cable([(240, 299), (336, 299)], BLUE)
    p.say(290, 285, "git push", 16, 600, anchor="middle")
    p.cable([(634, 299), (504, 299)], BLUE)
    p.say(562, 285, "Reads", 16, 600, anchor="middle")
    p.say(30, 424, "If someone changes a managed object by hand, Argo CD changes it back.", 16)
    p.save()


# --- Backups -----------------------------------------------------------------------------------------------------


def backups():
    p = Picture(
        "backups", 436, "What is copied to the backup server, and how it comes back",
        "PostgreSQL sends its write-ahead log continuously and a full backup each night. etcd sends a snapshot each hour. A database"
        " restore starts from the last full backup and replays the log.",
    )  # fmt: skip
    p.module(30, 30, 250, 366, "The cluster")
    p.module(680, 30, 250, 366, "backup", color=TEAL)
    for y, icon, name, notes, folder, kept, there, often, back in (
        (80, "database", "PostgreSQL", ["Users, sessions,", "settings"], "database/", "7-day recovery window",
         "Write-ahead log, continuously", "Full backup at 02:00 UTC", "full backup, then the log"),
        (238, "trio", "etcd", ["Kubernetes objects"], "cluster/", "72 kept, about 24 hours",
         "Snapshot", "Every hour", "newest snapshot"),
    ):  # fmt: skip
        p.box(46, y, 218, 140, BLUE, r=8)
        p.icon(62, y + 16, icon, 26, WHITE)
        p.say(98, y + 36, name, 18.5, 600, WHITE)
        p.say(62, y + 72, notes, 15.5, fill=WHITE)
        p.box(696, y, 218, 140, PALE, INK, 8, 1.5)
        p.icon(712, y + 16, "box", 26)
        p.say(748, y + 36, folder, 18.5, 600)
        p.say(712, y + 72, kept, 15.5, fill=SOFT)
        p.cable([(264, y + 34), (692, y + 34)], TEAL, width=6)
        p.say(472, y + 22, there, 16, 600, anchor="middle")
        p.say(472, y + 58, often, 15.5, fill=SOFT, anchor="middle")
        p.cable([(696, y + 114), (268, y + 114)], BLUE, dash="9 6")
        p.say(472, y + 102, f"Restore: {back}", 16, 600, anchor="middle")
    p.save()


# --- Without internet --------------------------------------------------------------------------------------------


def offline():
    p = Picture(
        "offline", 432, "How everything gets to machines without internet",
        "On the connected side, ./lab bundle packs pinned images, programs and the Git repository into one signed bundle. On the"
        " offline side, ./lab provision verifies its signature and age, then installs from the bundle and the DVD.",
    )  # fmt: skip
    p.add(f'<path d="M520 0h424a16 16 0 0 1 16 16v400a16 16 0 0 1-16 16H520z" fill="{INK}"/>')
    p.say(30, 46, "Connected side", 20, 600)
    p.say(930, 46, "Offline side", 20, 600, WHITE, "end")
    for number, (icon, name, note) in enumerate(
        (
            ("box", "20 public images", "And one built here"),
            ("server", "K3s and SeaweedFS", "And nine manifests"),
            ("branch", "This repository", "One commit, with history"),
        )
    ):
        y = 76 + number * 96
        p.cable([(250, y + 38), (292, y + 38), (292, 210), (338, 210)], SOFT, number == 1)
        p.box(30, y + 4, 232, 76, EDGE, r=10)
        p.box(30, y, 232, 76, FACE, INK, r=10)
        p.icon(44, y + 14, icon, 24, BLUE)
        p.say(78, y + 32, name, 17, 600)
        p.say(78, y + 55, note, 15, fill=SOFT)
    p.cable([(462, 210), (566, 210)], YELLOW, width=6)
    p.box(342, 150, 124, 126, INK, r=12)
    p.box(342, 146, 124, 124, YELLOW, INK, 12)
    p.icon(389, 160, "box", 30, "#11111B")
    p.say(404, 216, "Bundle", 18.5, 600, fill="#11111B", anchor="middle")
    p.say(404, 240, ".tar and .sig", 15, fill="#11111B", anchor="middle")
    p.say(404, 306, ["Moved across", "by hand"], 15.5, 600, anchor="middle")
    for number, (name, note) in enumerate(
        (
            ("Kubernetes servers", "Hold their own images"),
            ("Both load balancers", "Serve Git and the time"),
            ("Every machine", "Rejects internet traffic"),
        )
    ):
        y = 76 + number * 96
        p.cable([(680, 210), (706, 210), (706, y + 38), (728, y + 38)], "#7287FD")
        p.box(732, y, 198, 76, FACE, r=10)
        p.say(748, y + 32, name, 17, 600)
        p.say(748, y + 55, note, 15, fill=SOFT)
    p.box(570, 146, 118, 128, FACE, r=12)
    p.icon(614, 158, "shield", 30, BLUE)
    p.say(629, 212, ["Signature", "and age"], 16.5, 600, anchor="middle")
    p.say(629, 258, "Wrong: stop", 15, 600, RED, "middle")
    p.say(30, 396, "RHEL\u2019s packages are not in the bundle.", 15.5)
    p.say(930, 396, "They come from the DVD.", 15.5, fill=WHITE, anchor="end")
    p.save()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        read_attempts(pathlib.Path(sys.argv[1]))
    for draw in (logins, logins_small, small_ones, machines, login_path, takeover, takeover_small, changes, backups, offline):
        draw()
