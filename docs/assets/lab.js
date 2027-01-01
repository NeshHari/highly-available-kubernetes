// The model on the home page. Each part of the text has its own scene, which acts out what the text says.
// It shows what happens and in which order. It says nothing about how long it takes on real machines.
import { axes, createRenderer, look, project } from "./model.js";
import { tour } from "./scroll.js";

const CALM = matchMedia("(prefers-reduced-motion: reduce)");
const NARROW = matchMedia("(max-width: 30rem), (max-width: 59.99rem) and (orientation: portrait)"); // as in site.css
const [WIDE, THICK] = [0.92, 0.46]; // half the width of a machine, and how thick one program is
const [ETCD, POSTGRES, KEYCLOAK, TRAEFIK] = [0, 1, 2, 3];
const PROGRAMS = ["etcd", "PostgreSQL", "Keycloak", "Traefik"];

const MACHINES = {
  lb1: { name: "Load balancer lb1", layers: 2 },
  lb2: { name: "Load balancer lb2", layers: 2 },
  cp1: { name: "Kubernetes server cp1", layers: 4 },
  cp2: { name: "Kubernetes server cp2", layers: 4 },
  cp3: { name: "Kubernetes server cp3", layers: 4 },
  dc1: { name: "Directory server dc1", layers: 1 },
  dc2: { name: "Directory server dc2", layers: 1 },
  backup: { name: "Backup server", layers: 1 },
};
const [BALANCERS, SERVERS, DIRECTORIES] = [["lb1", "lb2"], ["cp1", "cp2", "cp3"], ["dc1", "dc2"]];
const ROW = { cp1: [-3.1, 0], cp2: [0, 0], cp3: [3.1, 0] };

const make = (tag, name, text) => {
  const element = document.createElement(tag);
  if (name) element.className = name;
  if (text) element.textContent = text;
  return element;
};
const mix = (a, b, part) => a + (b - a) * part;

// A value that moves like something with weight: it speeds up, slows down and settles.
class Spring {
  constructor(value, stiffness = 60, damping = 14) {
    Object.assign(this, { value, goal: value, speed: 0, stiffness, damping });
  }
  step(time) {
    if (CALM.matches) [this.value, this.speed] = [this.goal, 0];
    this.speed += ((this.goal - this.value) * this.stiffness - this.speed * this.damping) * time;
    this.value += this.speed * time;
    return Math.abs(this.speed) > 0.0005 || Math.abs(this.goal - this.value) > 0.0005;
  }
}

function start(stage) {
  const canvas = make("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const renderer = createRenderer(canvas);
  if (!renderer) throw new Error("no WebGL 2");
  const steps = [...document.querySelectorAll(".step")];
  const drawing = [...stage.childNodes];

  const picture = make("div", "picture");
  const names = make("div", "names");
  const desk = make("div", "desk");
  const strip = make("div", "live");
  strip.setAttribute("aria-hidden", "true"); // the caption says the same in words
  const tape = make("div", "tape");
  const verdict = make("span", "verdict");
  verdict.textContent = "succeeding";
  strip.append(make("span", "", "Simulated staff logins"), tape, verdict);
  const caption = make("div", "caption");
  const words = make("p");
  const control = make("button", "control");
  control.type = "button";
  caption.append(words, control);
  const foot = make("div", "foot");
  const measured = make("span");
  const hold = make("button", "hold");
  hold.type = "button";
  const back = make("button", "hold", "Back to result"); // shown when a result further down has started this
  back.type = "button";
  back.hidden = true;
  foot.append(measured, back, hold);
  picture.append(canvas, names);
  desk.append(strip, caption, foot);
  stage.replaceChildren(picture, desk);

  const machines = {};
  for (const [id, { name, layers }] of Object.entries(MACHINES)) {
    const tag = make("button", "tag");
    tag.type = "button";
    if (DIRECTORIES.includes(id)) tag.dataset.role = "directory";
    if (id === "backup") tag.dataset.role = "backup";
    tag.addEventListener("click", () => toggle(id));
    for (const [type, over] of [["pointerenter", id], ["pointerleave", null], ["focus", id], ["blur", null]]) tag.addEventListener(type, () => raise(over));
    names.append(tag);
    machines[id] = {
      id, name, tag,
      x: new Spring(0, 34, 10.5), z: new Spring(0, 34, 10.5),
      here: new Spring(0, 46, 13), power: new Spring(1, 90, 13), open: new Spring(0, 42, 11), lift: new Spring(0, 120, 13),
      layers: Array.from({ length: layers }, () => ({ there: new Spring(1, 46, 13), busy: new Spring(0), replica: new Spring(0), wait: new Spring(0), dead: new Spring(0) })),
    };
  }
  const tray = { wide: new Spring(1.75, 34, 10.5), deep: new Spring(4.85, 34, 10.5), here: new Spring(0, 46, 13) };
  const address = { x: new Spring(0, 30, 8.5), y: new Spring(2, 30, 10), z: new Spring(0, 30, 8.5), here: new Spring(0, 46, 13) };
  const wires = { here: new Spring(0, 46, 13) };
  const lock = { here: new Spring(0, 60, 15), left: new Spring(1, 60, 15) };
  const pull = new Spring(0, 38, 12); // the visitor's own turn of the model
  const pool = []; // the labels of a scene
  const camera = {};
  let [colors, night] = [null, 0];
  let dots = [];
  let off = new Set();
  let [front, main] = ["lb1", "cp1"];
  let [asked, nextDot] = [0, 0];

  // --- What each scene shows, and what happens in it -------------------------------------------------------------

  const other = (list, name) => list[(list.indexOf(name) + 1) % list.length];
  const alive = (list) => list.filter((id) => !off.has(id));
  const at = (id, layer = 0) => () => [machines[id].x.value, layerAt(id, layer).y, machines[id].z.value];
  const fixed = (...point) => () => point;
  const send = (route, color = "work", more = {}) => dots.push({ route, color, age: 0, ...more });
  const copies = () => SERVERS.filter((id) => id !== main && !off.has(id));

  const ROLES = { front: "Virtual IP", main: "Primary" };
  const SCENES = {
    all: {
      turn: 0.62, tilt: 0.56, tray: [1.5, 4.2],
      show: { lb1: [-4.3, -1.35], lb2: [-4.3, 1.35], cp1: [0, -2.7], cp2: [0, 0], cp3: [0, 2.7], dc1: [4.3, -2.7], dc2: [4.3, 0], backup: [4.3, 2.9] },
      people: [-7.4, 0],
      wires: [[-7, 0, -1.5, 0], [-4.3, -1.35, -4.3, 1.35], [1.5, 0, 4.3, 0], [4.3, -2.7, 4.3, 2.9]],
      labels: [["Load balancers", -4.3, 3], ["Kubernetes", 0, 4.95], ["Directories", 6.2, -1.2], ["Backup", 4.3, 4.5], ["Users", -7.4, 1.6], ["", "front"], ["", "main", 0, "0%"]],
      every: 0.7,
      dot: login,
      small: {
        turn: 0.32, tilt: 0.76, tray: [1.6, 4.9],
        show: { lb1: [-3.5, -1.7], lb2: [-3.5, 1.7], cp1: [0, -3.2], cp2: [0, 0], cp3: [0, 3.2], dc1: [3.5, -3.2], dc2: [3.5, -0.4], backup: [3.6, 4.3] },
        people: null, wires: [[-6, 0, -1.6, 0], [-3.5, -1.7, -3.5, 1.7], [1.6, 0, 3.5, 0], [3.5, -3.2, 3.5, 4.3]],
        labels: [["Load balancers", -4.6, 3.75, "var(--balancer-offset, -50%)"], ["Kubernetes", 0, 5.8], ["Directories", 4.1, 1.25], ["Backup", 3.6, 6], ["", "front", 0, "-100%"], ["", "main"]],
      },
    },
    front: {
      turn: -0.35, tilt: 0.5,
      show: { lb1: [-2.3, 0], lb2: [2.3, 0] },
      labels: [["lb1", -2.3, 1.95], ["lb2", 2.3, 1.95], ["Virtual IP", "address"]],
      extra: [[0, 3.1, 0], [4.4, 0, 0]],
      every: 0.85,
      dot() {
        const spare = other(BALANCERS, front);
        if (!off.has(front) && !off.has(spare) && asked++ % 2) return send([at(front, 0), at(spare, 0)], "signal");
        const holder = [address.x.value, address.y.value, address.z.value];
        send([fixed(holder[0] - 1.2, 0.3, 3), () => [address.x.value, address.y.value, address.z.value], at(front, 1)], "work", { failed: off.has(front) });
      },
      story: () => {
        const [holder, spare] = [front, other(BALANCERS, front)];
        return [
          [4.5, `${holder} holds the virtual IP. ${spare} listens for its announcements.`],
          [2.4, `The announcements from ${holder} stop.`, () => off.add(holder)],
          [4.2, `${spare} takes over the virtual IP.`, () => (front = spare)],
          [3.6, `${holder} returns as the standby.`, () => off.delete(holder)],
        ];
      },
    },
    servers: {
      turn: 0.32, tilt: 0.34, tray: [4.45, 1.6],
      show: ROW, open: SERVERS, parts: true,
      labels: [["cp1", -3.1, 2.75], ["cp2", 0, 2.75], ["cp3", 3.1, 2.75]],
      extra: [[-6.7, 1, 0.92]],
      every: 0.5,
      light: () => ({ layer: scene.layer }),
      dot() {
        const ready = alive(SERVERS);
        const id = ready[asked++ % ready.length];
        if (scene.layer === undefined || scene.layer === ETCD) return;
        const top = () => [machines[id].x.value, layerAt(id, TRAEFIK).y + 1.1, machines[id].z.value];
        send([top, at(id, scene.layer)]);
      },
      extraTop: 1.2,
      story: () => [
        [3.2, "Traefik terminates TLS.", () => (scene.layer = TRAEFIK)],
        [3.2, "Keycloak checks the password.", () => (scene.layer = KEYCLOAK)],
        [3.2, "PostgreSQL stores the session.", () => (scene.layer = POSTGRES)],
        [3.2, "etcd stores the state of the Kubernetes cluster.", () => (scene.layer = ETCD)],
        [4.4, "cp2 is off. cp1 and cp3 still run all four services.", () => { off.add("cp2"); scene.layer = TRAEFIK; }],
        [2, "cp2 is back.", () => off.delete("cp2")],
      ],
    },
    database: {
      turn: 0.3, tilt: 0.52, only: POSTGRES,
      show: ROW,
      labels: [["cp1", -3.1, 1.65], ["cp2", 0, 1.65], ["cp3", 3.1, 1.65], ["Primary’s lease", "lock"]],
      extra: [[0, 0, 4]],
      every: 0.55,
      dot: () => {
        if (!off.has(main)) for (const id of copies()) send([at(main, POSTGRES), at(id, POSTGRES)], "copy");
      },
      story: () => {
        const [old, next] = [main, other(SERVERS, main)];
        return [
          [4.5, `The primary on ${old} sends each change to both replicas.`, () => { lock.here.goal = 1; lock.left.goal = 1; }],
          [2.8, `The primary on ${old} stops.`, () => off.add(old)],
          [3.8, "The replicas wait until the old primary’s lease has expired.", () => { scene.waiting = true; lock.left.goal = 0; }],
          [4.2, `The replica on ${next} is promoted to primary.`, () => { scene.waiting = false; main = next; lock.left.goal = 1; }],
          [3, `PostgreSQL on ${old} rejoins as a replica.`, () => off.delete(old)],
        ];
      },
    },
    accounts: {
      turn: 0.42, tilt: 0.5,
      show: { cp1: [-3.6, 0], dc1: [2.9, -1.6], dc2: [2.9, 1.6] },
      labels: [["Keycloak", -3.6, 1.75], ["Directories", 2.9, 3.35]],
      every: 0.9,
      light: () => ({ layer: KEYCLOAK }),
      dot: () => {
        const ready = alive(DIRECTORIES);
        const id = ready[asked++ % ready.length];
        send([at("cp1", KEYCLOAK), at(id), at("cp1", KEYCLOAK)]);
      },
      story: () => {
        const gone = scene.turn++ % 2 ? "dc2" : "dc1";
        return [
          [4.5, "Keycloak checks staff passwords with either directory server, through HAProxy (not shown)."],
          [4.5, `${gone} stops. HAProxy sends every check to ${other(DIRECTORIES, gone)}.`, () => off.add(gone)],
          [3, `${gone} is back and copies the changes it missed.`, () => off.delete(gone)],
        ];
      },
    },
    backups: {
      turn: 0.36, tilt: 0.5, only: POSTGRES,
      show: { cp1: [-3.4, -2.5], cp2: [-3.4, 0], cp3: [-3.4, 2.5], backup: [3.4, 0] },
      labels: [["PostgreSQL", -3.4, 4.25], ["Backup server", 3.4, 1.95]],
      every: 0.5,
      dot: () => {
        if (scene.restoring) for (const id of SERVERS) send([at("backup"), at(id, POSTGRES)], "copy");
        else if (!off.has(main)) send([at(main, POSTGRES), at("backup")], "copy");
      },
      story: () => [
        [4.5, "PostgreSQL archives its write-ahead log on the backup server."],
        [3, "All three PostgreSQL instances are deleted.", () => SERVERS.forEach((id) => off.add(id))],
        [3.4, "The restore starts from the last full backup, then replays the log.", () => (scene.restoring = true)],
        [3.6, "Three new instances are running, and logins succeed again.", () => { scene.restoring = false; off.clear(); }],
      ],
    },
  };
  let view = "all";
  let small = false; // small pictures get a tighter arrangement, where a scene has one
  const scenery = (name = view) => ({ ...SCENES[name], ...(small ? SCENES[name].small : {}) });
  let scene = {};
  let story = null;
  let paused = CALM.matches;

  // --- The first scene: the visitor decides what dies ------------------------------------------------------------

  let handover = null;
  const majority = () => alive(SERVERS).length >= 2;
  function login() {
    const servers = alive(SERVERS);
    const people = small ? fixed(-6.4, 0.5, 0) : fixed(SCENES.all.people[0], 0.35, (asked % 3 - 1) * 0.75);
    const server = servers.length ? servers[asked++ % servers.length] : main;
    const directory = alive(DIRECTORIES)[asked % Math.max(alive(DIRECTORIES).length, 1)];
    const fail = (...way) => { // the strip shows it at once, and the light goes red where it gets stuck
      record(false);
      send(way, "work", { failed: true });
    };
    const inside = [people, at(front, 1), at(server, TRAEFIK)];
    if (off.has(front)) return fail(people, at(front, 1));
    if (!majority()) return fail(...inside);
    // HAProxy picks the directory server, so the password check passes through the load balancer once more.
    inside.push(at(server, KEYCLOAK), at(front, 1), at(directory ?? "dc1"));
    if (!directory) return fail(...inside);
    inside.push(at(front, 1), at(server, KEYCLOAK), at(main, POSTGRES));
    if (off.has(main)) return fail(...inside);
    const reply = [at(main, POSTGRES), at(server, KEYCLOAK), at(server, TRAEFIK), at(front, 1), people];
    send([...inside, at(copies()[0], POSTGRES), ...reply], "work", { through: [front, server, directory, main], safe: inside.length });
  }
  // The strip under the model gets one block for each login: full if it got through, low and red if not
  const BLOCKS = 32;
  for (let i = 0; i < BLOCKS; i++) tape.append(make("i"));
  function record(good) {
    tape.append(make("i", good ? "" : "no"));
    tape.firstChild.remove();
    tape.animate([{ translate: `${100 / BLOCKS}%` }, { translate: "0" }], { duration: 320, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    verdict.textContent = good ? "succeeding" : "failing";
    strip.classList.toggle("bad", !good);
  }
  function restore() {
    off.clear();
    [front, main, dots] = ["lb1", "cp1", []];
    verdict.textContent = "succeeding";
    strip.classList.remove("bad");
    handover = null;
    scene.waiting = false;
    invite();
    settle();
  }
  // A test result further down the page can be tried here. Its name says which role stops.
  const roles = { balancer: () => front, primary: () => main, server: () => SERVERS.find((id) => id !== main), directory: () => "dc1", backup: () => "backup" };
  // What the tests on the finished system measured (docs/failures.md). The model itself is much faster.
  const MEASURED = {
    balancer: "Measured gap in staff logins: 1.2 to 2.3 s.",
    primary: "Measured gap in staff logins: 44 to 66 s.",
    server: "Measured gap in staff logins: 0.31 to 0.71 s.",
    directory: "Measured gap in staff logins: 1.2 to 2.3 s.",
    backup: "Measured gap in staff logins: 0.32 s.",
  };
  let tried = 0;
  function attempt(role) {
    if (view !== "all") return;
    if (off.size) restore();
    toggle(roles[role]());
  }
  function toggle(id) {
    if (view !== "all") return;
    const role = id === front ? "balancer" : id === main ? "primary" : id === "backup" ? id : SERVERS.includes(id) ? "server" : DIRECTORIES.includes(id) ? "directory" : "";
    if (!off.delete(id)) off.add(id);
    measured.textContent = (off.size === 1 && off.has(id) && MEASURED[role]) || SIMULATED;
    // Logins on their way through this machine stop where they are, unless two copies of the database already have them
    for (const dot of dots) if (off.has(id) && dot.safe && !dot.over && dot.through.includes(id)) Object.assign(dot, { failed: true, stuck: true });
    nextDot = Math.min(nextDot, 0.15);
    handover = null;
    const gone = off.has(id);
    const spare = alive(BALANCERS)[0];
    let text = `${id} is back on.`;
    if (!spare) text = "Both load balancers are off. All logins fail.";
    else if (!majority()) text = "Only one server or none is left. All logins fail.";
    else if (!alive(DIRECTORIES).length) text = "Both directory servers are off. No staff password can be checked.";
    else if (off.has(front)) {
      text = `${front} held the virtual IP. ${spare} waits for its announcements.`;
      handover = { wait: 1.5, act: () => (front = spare), text: `${spare} holds the virtual IP now.` };
    } else if (off.has(main)) {
      const next = alive(SERVERS)[0];
      scene.waiting = true;
      text = `${main} ran the PostgreSQL primary. The replicas wait until its lease has expired.`;
      handover = { wait: 5, act: () => { main = next; scene.waiting = false; }, text: `The replica on ${next} is the primary now.` };
    } else if (gone) {
      text = {
        lb: `${id} was the standby. Logins continue.`,
        cp: `${id} is off. The other two servers handle the logins.`,
        dc: `${id} is off. HAProxy sends password checks to ${other(DIRECTORIES, id)}.`,
        ba: "The backup server is off. Logins don’t need it.",
      }[id.slice(0, 2)];
    }
    if (!off.has(main) || !majority()) scene.waiting = false;
    tell(text);
    if (handover && CALM.matches) passOn();
    settle();
  }
  function passOn() {
    handover.act();
    if (off.has(main)) {
      const next = alive(SERVERS)[0];
      scene.waiting = true;
      tell("The virtual IP has moved. The replicas wait until the old primary’s lease has expired.");
      handover = { wait: 5, act: () => { main = next; scene.waiting = false; }, text: `The replica on ${next} is the primary now.` };
      if (CALM.matches) return passOn();
      return settle();
    }
    tell(handover.text);
    if (strip.classList.contains("bad")) verdict.textContent = "recovering";
    strip.classList.remove("bad");
    handover = null;
    settle();
  }

  // --- Stories --------------------------------------------------------------------------------------------------

  function tell(text) {
    if (words.textContent === text) return;
    words.textContent = text;
    words.classList.remove("new");
    void words.offsetWidth; // so that the same small animation starts again
    words.classList.add("new");
    for (const [id, machine] of Object.entries(machines)) machine.tag.classList.toggle("told", view === "all" && new RegExp(`\\b${id}\\b`).test(text));
  }
  function act(number) {
    story.number = number;
    const [time, text, change] = story.list[number];
    story.left = time;
    change?.();
    nextDot = Math.max(nextDot, 0.35);
    tell(text);
    settle();
  }
  function next() {
    if (story.number + 1 < story.list.length) return act(story.number + 1);
    story.list = SCENES[view].story();
    act(0);
  }
  function label() {
    const has = Boolean(SCENES[view].story);
    control.textContent = has ? (CALM.matches ? "Next" : paused ? "Play" : "Pause") : off.size ? "Switch back on" : "Switch one off";
    strip.hidden = has || CALM.matches;
    hold.hidden = has || CALM.matches;
    hold.textContent = paused ? "Play" : "Pause";
    hold.setAttribute("aria-label", paused ? "Play the animation" : "Pause the animation");
  }
  control.addEventListener("click", () => {
    if (!SCENES[view].story) {
      if (off.size) return restore();
      back.hidden = true;
      attempt(["primary", "balancer", "directory", "server"][tried++ % 4]);
    } else if (CALM.matches) next();
    else {
      paused = !paused;
      label();
      wake();
    }
  });
  hold.addEventListener("click", () => {
    paused = !paused;
    label();
    wake();
  });
  let result = null; // the button of the test result that the visitor came from
  back.addEventListener("click", () => {
    back.hidden = true;
    result.closest(".run").scrollIntoView({ block: "center", behavior: CALM.matches ? "auto" : "smooth" });
    result.focus({ preventScroll: true });
  });
  const SIMULATED = "A simulation. Time is compressed.";
  const invite = () => {
    measured.textContent = SIMULATED;
    tell(CALM.matches ? "Press a power button to switch a machine off." : small ? "Each light is a staff login." : "Each light is a staff login. Press a power button to switch a machine off.");
  };

  function open(name, now) {
    view = name;
    small = canvas.clientWidth < 620;
    const shown = scenery();
    stage.dataset.view = view;
    words.setAttribute("aria-live", view === "all" ? "polite" : "off");
    if (!now && !CALM.matches) {
      names.getAnimations().forEach(animation => animation.cancel());
      names.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 460, duration: 220, fill: "backwards" });
    }
    measured.textContent = SIMULATED;
    back.hidden = true;
    [off, dots, scene, handover, paused] = [new Set(), [], { turn: 0 }, null, CALM.matches];
    [front, main, nextDot, asked] = ["lb1", "cp1", 0.5, 0];
    [lock.here.goal, lock.left.goal] = [0, 1];
    for (const element of pool.splice(0)) element.remove();
    for (const [text, x, z, align] of shown.labels) {
      const element = make("span", x === "front" || x === "main" ? "name role" : "name", text);
      if (align) element.style.setProperty("--x", align);
      Object.assign(element, { spot: [x, z] });
      pool.push(element);
      names.append(element);
    }
    if (shown.parts) {
      PROGRAMS.forEach((text, layer) => {
        const element = make("span", "name part", text);
        Object.assign(element, { layer });
        pool.push(element);
        names.append(element);
      });
    }
    if (now) {
      aims.clear();
      blend(true);
    }
    if (shown.story) {
      story = { list: shown.story(), number: 0, left: 0 };
      act(0);
    } else {
      story = null;
      invite();
      settle();
    }
  }

  // Passes the state of the scene on to everything that moves
  function settle() {
    const shown = SCENES[view];
    const light = shown.light?.();
    for (const [id, machine] of Object.entries(machines)) {
      const gone = off.has(id);
      machine.power.goal = gone ? 0 : 1;
      machine.layers.forEach((layer, number) => {
        const server = SERVERS.includes(id);
        layer.dead.goal = gone ? 1 : 0;
        let busy = view !== "servers" && view !== "accounts" && ((id === front && number === 1) || (id === main && number === POSTGRES));
        if (light && server) busy = number === light.layer;
        layer.busy.goal = busy && !gone ? 1 : 0;
        layer.replica.goal = Number(server && number === POSTGRES && id !== main && !light);
        layer.wait.goal = scene.waiting && server && number === POSTGRES && !gone ? 1 : 0;
      });
      const top = machine.layers.length - 1;
      machine.tag.classList.toggle("lit", machine.layers[top].busy.goal > 0 && shown.only === undefined);
      machine.tag.classList.toggle("off", gone);
      machine.tag.disabled = view !== "all";
      machine.tag.title = `${machine.name} · Switch ${gone ? "on" : "off"}`;
      machine.tag.setAttribute("aria-label", machine.tag.title);
    }
    address.here.goal = view === "front" ? 1 : 0;
    if (view === "front") [address.x.goal, address.y.goal, address.z.goal] = [SCENES.front.show[front][0], 1.75, 0];
    if (view === "front" && address.here.value < 0.05) [address.x.value, address.y.value] = [address.x.goal, 2.6];
    label();
    blend();
  }

  // Give the springs one complete scene to settle on, even halfway through a scroll.
  function blend(now = false) {
    const shown = scenery();
    for (const [id, machine] of Object.entries(machines)) {
      const spot = shown.show[id];
      machine.here.goal = Number(Boolean(spot));
      machine.open.goal = Number(!off.has(id) && Boolean(shown.open?.includes(id)));
      machine.layers.forEach((layer, number) => {
        layer.there.goal = Number(shown.only === undefined || !SERVERS.includes(id) || number === shown.only);
      });
      if (!spot) continue;
      if (now || machine.here.value < 0.03) [machine.x.value, machine.z.value, machine.x.speed, machine.z.speed] = [...spot, 0, 0];
      [machine.x.goal, machine.z.goal] = spot;
    }
    wires.here.goal = Number(Boolean(shown.wires));
    tray.here.goal = Number(Boolean(shown.tray));
    if (shown.tray) [tray.wide.goal, tray.deep.goal] = shown.tray;
    const target = aim(view);
    if (!target) return;
    for (const [key, value] of Object.entries(target)) {
      camera[key] ??= new Spring(value, 38, 12.4);
      camera[key].goal = value;
      if (now) [camera[key].value, camera[key].speed] = [value, 0];
    }
    wake();
  }

  // --- Shapes and camera ----------------------------------------------------------------------------------------

  const floorAt = (id) => (SERVERS.includes(id) ? 0.14 * tray.here.value : 0);
  function layerAt(id, number) {
    const machine = machines[id];
    // Keep the stop light visible above the next server in the overview.
    const collapsed = view === "all" && SERVERS.includes(id) ? 0.38 : 0.16;
    const height = mix(collapsed, 1, Math.max(0, machine.power.value)) * Math.max(0, machine.here.value);
    const gap = mix(0.05, 0.62, machine.open.value);
    let y = 0.02;
    for (let i = 0; i < number; i++) y += (THICK + gap) * Math.max(0, machine.layers[i].there.value);
    const half = (THICK / 2) * height * Math.max(0, machine.layers[number].there.value);
    return { y: floorAt(id) + y * height + half + Math.max(0, machine.lift.value), half };
  }

  // Where the camera has to be so that everything in a scene, names included, is inside the picture.
  const aims = new Map();
  function aim(name) {
    if (aims.has(name)) return aims.get(name);
    const shown = scenery(name);
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (!width || !height) return undefined;
    const points = (shown.extra ?? []).map((point) => [...point]);
    for (const [id, [x, z]] of Object.entries(shown.show)) {
      const layers = shown.only !== undefined && SERVERS.includes(id) ? 1 : MACHINES[id].layers;
      const top = layers * THICK + (layers - 1) * (shown.open ? 0.62 : 0.05) + 0.2 + (shown.extraTop ?? 0);
      for (const y of [0, top]) for (const dx of [-WIDE, WIDE]) for (const dz of [-WIDE, WIDE]) points.push([x + dx, y, z + dz]);
    }
    if (shown.tray) for (const dx of [-1, 1]) for (const dz of [-1, 1]) points.push([dx * shown.tray[0], 0, dz * shown.tray[1]]);
    for (const [, x, z] of shown.labels) if (typeof x === "number") points.push([x, 0, z]);
    const [right, up, back] = axes(shown.turn, shown.tilt);
    const range = (axis) => {
      const along = points.map((p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]);
      return [Math.min(...along), Math.max(...along)];
    };
    const [[left, rightmost], [low, high], [, close]] = [range(right), range(up), range(back)];
    const [sides, ends] = NARROW.matches ? [34, height < 180 ? 12 : 18] : [74, height < 280 ? 20 : 34]; // room for names at the edges, in pixels
    const far = 4.2 * Math.max((rightmost - left) / 2 / (width / height) / (1 - (2 * sides) / width), (high - low) / 2 / (1 - (2 * ends) / height)) + close;
    const middle = [(left + rightmost) / 2, (low + high) / 2];
    const [x, y, z] = [0, 1, 2].map((i) => right[i] * middle[0] + up[i] * middle[1]);
    aims.set(name, { x, y, z, turn: shown.turn, tilt: shown.tilt, far });
    return aims.get(name);
  }

  function place(dot, points, age) {
    if (age < 0) return null;
    let left = age * (dot.color === "work" ? (view === "all" ? 10 : 6.5) : 4.5);
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const flat = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const length = Math.max(Math.hypot(flat, b[1] - a[1]), 0.6) + 0.8;
      if (left > length) {
        left -= length;
        continue;
      }
      dot.reached = i;
      const t = left / length;
      const ease = t * t * (3 - 2 * t) * 0.6 + t * 0.4;
      const lift = flat > 0.5 ? Math.sin(Math.PI * ease) * (0.35 + flat * 0.13) : 0;
      return [mix(a[0], b[0], ease), mix(a[1], b[1], ease) + lift, mix(a[2], b[2], ease)];
    }
    return undefined; // arrived
  }

  // --- One frame ------------------------------------------------------------------------------------------------

  const springs = [
    ...Object.values(tray), ...Object.values(address), ...Object.values(lock), wires.here, pull,
    ...Object.values(machines).flatMap((m) => [m.x, m.z, m.here, m.power, m.open, m.lift, ...m.layers.flatMap((layer) => Object.values(layer))]),
  ];
  let last = 0;
  let frame = 0;
  let visible = true;
  let pictureWidth, pictureHeight;
  const put = (element, point, matrix, shown = true) => {
    element.style.visibility = shown ? "visible" : "hidden";
    if (!shown) return;
    const [x, y] = project(matrix, point);
    element.style.transform = `translate(${(x * pictureWidth).toFixed(1)}px, ${(y * pictureHeight).toFixed(1)}px) translate(var(--x, -50%), var(--y, -50%))`;
  };

  function render(now) {
    frame = 0;
    const time = Math.min((now - last) / 1000, 0.25); // a quarter of a second at most, after a pause
    last = now;
    let moving = false;
    const slices = Math.max(1, Math.ceil(time / 0.012)); // small steps keep the springs steady on slow computers
    for (let i = 0; i < slices; i++) for (const spring of [...springs, ...Object.values(camera)]) moving = spring.step(time / slices) || moving;

    if (handover && (handover.wait -= time) <= 0) passOn();
    if (!paused) {
      if (story && (story.left -= time) <= 0) next();
      if ((nextDot -= time) <= 0) {
        SCENES[view].dot();
        nextDot = SCENES[view].every;
      }
      for (const dot of dots) dot.age += time;
    }
    const ratio = renderer.resize();
    const [right, up] = axes(camera.turn.value + pull.value, camera.tilt.value);
    pictureWidth = canvas.clientWidth;
    pictureHeight = canvas.clientHeight;
    const value = (key) => camera[key].value;
    const matrix = look({ target: [value("x"), value("y"), value("z")], turn: value("turn") + pull.value, tilt: value("tilt"), far: value("far") }, ratio);
    const lists = { trays: [], solid: [], trails: [], ground: [], raised: [], halos: [] };
    const onTray = tray.here.value;
    if (onTray > 0.02) {
      const [w, d] = [tray.wide.value * onTray, tray.deep.value * onTray];
      lists.trays.push(0, 0.07 * onTray, 0, w, 0.07 * onTray, d, 0.07, ...colors.tray, 0);
      lists.ground.push(0, 0, w, d, 0.14 * onTray, 0);
    }
    for (const [id, machine] of Object.entries(machines)) {
      const here = Math.max(0, machine.here.value);
      if (here < 0.02) {
        put(machine.tag, [0, 0, 0], matrix, false);
        continue;
      }
      const [x, z, wide] = [machine.x.value, machine.z.value, WIDE * here];
      let top = 0;
      machine.layers.forEach((layer, number) => {
        const { y, half } = layerAt(id, number);
        if (half < 0.004) return;
        top = Math.max(top, y + half);
        const face = DIRECTORIES.includes(id) ? colors.lavender : id === "backup" ? colors.peach : colors.block;
        const color = face.map((channel, i) => {
          const copy = mix(channel, colors.copy[i], layer.replica.value);
          const active = mix(copy, colors.work[i], layer.busy.value);
          const waiting = mix(active, colors.wait[i], layer.wait.value);
          return mix(waiting, colors.dead[i], layer.dead.value);
        });
        lists.solid.push(x, y, z, wide, half, wide, 0.09, ...color, layer.dead.value > 0.5 ? 2 : 1);
      });
      const floor = floorAt(id);
      (floor > 0.01 ? lists.raised : lists.ground).push(x, z, wide, wide, top - floor, floor + (floor ? 0.002 : 0));
      put(machine.tag, [x, top, z], matrix, view === "all" && here > 0.7);
    }
    if (wires.here.value > 0.02) {
      const size = wires.here.value;
      for (const [x1, z1, x2, z2] of scenery("all").wires) {
        lists.trays.push((x1 + x2) / 2, 0.02, (z1 + z2) / 2, Math.max(0.045, ((x2 - x1) / 2) * size), 0.02, Math.max(0.045, ((z2 - z1) / 2) * size), 0.02, ...colors.wire, 0);
      }
      const people = scenery("all").people;
      if (people) for (const z of [-0.75, 0, 0.75]) {
        lists.solid.push(people[0], 0.12 * size, people[1] + z, 0.34 * size, 0.12 * size, 0.22 * size, 0.08, ...colors.block, 0);
        lists.ground.push(people[0], people[1] + z, 0.34 * size, 0.22 * size, 0.24 * size, 0);
      }
    }
    if (address.here.value > 0.02) {
      const size = address.here.value;
      lists.solid.push(address.x.value, address.y.value, address.z.value, 0.8 * size, 0.1 * size, 0.34 * size, 0.1, ...colors.work, 0);
    }
    if (lock.here.value > 0.02) {
      const [size, part] = [lock.here.value, Math.max(0, lock.left.value)];
      lists.solid.push(0, 0.05, 3.1, 4 * size, 0.04 * size, 0.1, 0.04, ...colors.tray, 0);
      if (part > 0.01) lists.solid.push(-4 * (1 - part) * size, 0.14, 3.1, 4 * size * part, 0.07 * size, 0.13, 0.07, ...colors.wait, 0);
    }
    for (const element of pool) {
      if (element.layer !== undefined) {
        const { y } = layerAt("cp1", element.layer);
        put(element, [-4.45, y, 1.6], matrix, machines.cp1.open.value > 0.6);
      } else if (element.spot[0] === "address") put(element, [address.x.value, address.y.value + 0.75, address.z.value], matrix, address.here.value > 0.7);
      else if (element.spot[0] === "lock") put(element, [0, 0, 3.85], matrix, lock.here.value > 0.7);
      else if (element.spot[0] === "front" || element.spot[0] === "main") { // the machine that has the role now
        const role = element.spot[0];
        const { id, x, z, here } = machines[role === "front" ? front : main];
        element.textContent = `${ROLES[role]}${small && role === "front" ? "\n" : " "}on ${id}`;
        // On a phone the names stay beside and above the group, clear of the power buttons
        let spot = [x.value + WIDE + 0.25, layerAt(id, POSTGRES).y, z.value];
        if (small) spot = role === "front" ? [x.value - WIDE - 0.2, layerAt(id, 1).y, z.value] : [machines.cp1.x.value, 3.7, machines.cp1.z.value];
        else if (role === "front") spot = [x.value, layerAt(id, 1).y + 1.15, z.value];
        put(element, spot, matrix, here.value > 0.7 && !off.has(id));
      } else put(element, [element.spot[0], 0, element.spot[1]], matrix);
    }

    dots = dots.filter((dot) => {
      const points = dot.route.map(point => point());
      if (dot.stuck || place(dot, points, dot.age) === undefined) {
        if (dot.stuck) dot.age -= paused ? 0 : time;
        dot.over = (dot.over ?? 0) + time;
      }
      if (dot.safe && !dot.failed && dot.reached >= dot.safe) { // a second copy of the database has it, so it counts
        dot.safe = 0;
        record(true);
      }
      const fade = dot.over ? Math.max(0, 1 - dot.over * (dot.failed ? 1.6 : 6)) : Math.min(1, dot.age * 5);
      const end = points.at(-1);
      for (let i = 0; i < 34; i++) {
        let point = place(dot, points, dot.age - i * 0.0055);
        if (point === null) break;
        if (point === undefined) point = dot.failed ? [end[0], end[1] + 0.45 + dot.over * 0.5, end[2]] : end;
        const size = 0.115 * fade * (1 - i / 35);
        if (size > 0.004) lists.trails.push(...point, size, size, size, size, ...colors[dot.failed && dot.over ? "stop" : dot.color], -1);
        if (i === 0) lists.halos.push(...point, 0.62 * fade, ...colors[dot.failed && dot.over ? "stop" : dot.color]);
      }
      return fade > 0 || !dot.over;
    });

    renderer.draw(matrix, lists, { night, ...colors, right, up });
    if (visible && !document.hidden && (moving || handover || !paused)) wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  // --- The page around it ---------------------------------------------------------------------------------------

  const readColors = () => {
    const style = getComputedStyle(stage);
    const read = (name) => [1, 3, 5].map((i) => parseInt(style.getPropertyValue(`--${name}`).trim().slice(i, i + 2), 16) / 255);
    colors = Object.fromEntries(["block", "tray", "lavender", "peach", "work", "copy", "signal", "wait", "stop", "dead", "shade", "shadow", "wire", "on"].map((name) => [name, read(name)]));
    night = document.body.dataset.mdColorScheme === "slate" ? 1 : 0;
  };
  const page = tour({
    steps, stage, narrow: NARROW,
    move(name) {
      if (name !== view) open(name);
    },
  });

  let grip = null; // dragging turns the model a little, and it swings back
  const hit = (event) => {
    if (view !== "all") return null;
    const under = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element.classList.contains("tag"));
    const list = Object.values(machines).map(({ id, tag }) => {
      const box = tag.getBoundingClientRect();
      return [id, under === tag ? 0 : Math.hypot(box.x + box.width / 2 - event.clientX, (box.y + box.height / 2 + 10 - event.clientY) * 0.8)];
    });
    const [id, far] = list.reduce((a, b) => (b[1] < a[1] ? b : a));
    return far < (NARROW.matches ? 26 : 40) ? id : null;
  };
  function raise(id) { // a machine rises a little under the pointer, because it can be pressed
    for (const machine of Object.values(machines)) machine.lift.goal = machine.id === id && view === "all" ? 0.22 : 0;
    wake();
  }
  canvas.addEventListener("pointerleave", () => raise(null));
  canvas.addEventListener("pointerdown", (event) => {
    grip = { x: event.clientX, moved: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!grip) {
      const over = hit(event);
      canvas.style.cursor = over ? "pointer" : "grab";
      return raise(over);
    }
    grip.moved = event.clientX - grip.x;
    const limit = small ? 0.12 : 0.24;
    pull.goal = Math.max(-limit, Math.min(limit, -grip.moved / 500));
    wake();
  });
  const release = (event) => {
    if (grip && Math.abs(grip.moved) < 5 && event.type === "pointerup" && hit(event)) toggle(hit(event));
    grip = null;
    pull.goal = 0;
    wake();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  new ResizeObserver(() => {
    page.measure();
    if (canvas.clientWidth < 620 !== small) open(view, true);
    aims.clear();
    blend(true);
  }).observe(picture);
  new ResizeObserver(page.measure).observe(document.body); // a font that arrives late can still move things
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(stage);
  document.addEventListener("visibilitychange", wake);
  new MutationObserver(() => {
    readColors();
    wake();
  }).observe(document.body, { attributes: true, attributeFilter: ["data-md-color-scheme"] });
  canvas.addEventListener("webglcontextlost", () => {
    visible = false;
    stage.replaceChildren(...drawing);
    document.documentElement.classList.replace("has-model", "no-model");
  });

  // "Try it" on a test result: go up to the model, and switch that machine off once it is in view
  let wanted = null;
  for (const run of document.querySelectorAll(".run[data-stop]")) {
    const press = make("button", "control", "Try it");
    press.type = "button";
    press.setAttribute("aria-label", `Try it in the model: ${run.querySelector("h3").textContent.replace("¶", "").trim()}`);
    press.addEventListener("click", () => {
      const goal = page.home();
      const end = performance.now() + 4000;
      const request = (wanted = {});
      scrollTo({ top: goal, behavior: CALM.matches ? "auto" : "smooth" });
      const check = () => {
        if (wanted !== request || performance.now() > end) return; // another button was pressed, or the visitor went elsewhere
        if (Math.abs(scrollY - goal) > 2 || view !== "all") return requestAnimationFrame(check);
        control.focus({ preventScroll: true });
        [result, back.hidden] = [press, false];
        setTimeout(() => wanted === request && attempt(run.dataset.stop), CALM.matches ? 0 : 350);
      };
      check();
    });
    run.append(press);
  }
  document.querySelector(".body > .key")?.append(make("span", "", "“Try it” switches the machine off in the model above."));

  readColors();
  document.documentElement.classList.add("has-model");
  open("all", true);
  page.measure();
  CALM.addEventListener("change", () => open(view, true));
  if (view === "all" && !CALM.matches) {
    // The only entrance: the machines rise out of the floor, once.
    Object.values(machines).forEach((machine, number) => (machine.power.value = -number * 0.22));
    camera.turn.value += 0.35;
    nextDot = 1.5;
  }
}

const stage = document.getElementById("stage");
if (stage) {
  const fallback = [...stage.childNodes];
  try {
    start(stage);
  } catch (problem) {
    stage.replaceChildren(...fallback);
    document.documentElement.classList.remove("has-model");
    console.info("The 3D model is not shown:", problem.message);
    document.documentElement.classList.add("no-model"); // shows the drawing in the page instead
  }
}
