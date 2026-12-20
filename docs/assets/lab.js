// The model on the home page. Each part of the text has its own scene, which acts out what the text says.
// It shows what happens and in which order. It says nothing about how long it takes on real machines.
import { axes, createRenderer, look, project } from "./model.js";
import { tour } from "./scroll.js";

const CALM = matchMedia("(prefers-reduced-motion: reduce)");
const NARROW = matchMedia("(max-width: 39.99rem), (max-width: 59.99rem) and (orientation: portrait)"); // as in site.css
const [WIDE, THICK] = [0.92, 0.46]; // half the width of a machine, and how thick one program is
const [ETCD, POSTGRES, KEYCLOAK, TRAEFIK] = [0, 1, 2, 3];
const PROGRAMS = ["etcd", "PostgreSQL", "Keycloak", "Traefik"];

const MACHINES = {
  lb1: { name: "Load balancer 1", short: "1", layers: 2 },
  lb2: { name: "Load balancer 2", short: "2", layers: 2 },
  cp1: { name: "Server 1", short: "1", layers: 4 },
  cp2: { name: "Server 2", short: "2", layers: 4 },
  cp3: { name: "Server 3", short: "3", layers: 4 },
  dc1: { name: "Directory 1", short: "1", layers: 1 },
  dc2: { name: "Directory 2", short: "2", layers: 1 },
  backup: { name: "The backup machine", short: "", layers: 1 },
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
  const caption = make("div", "caption");
  const words = make("p");
  const control = make("button", "control");
  control.type = "button";
  caption.append(words, control);
  picture.append(canvas, names);
  stage.replaceChildren(picture, caption);

  const machines = {};
  for (const [id, { name, short, layers }] of Object.entries(MACHINES)) {
    const tag = make("button", "tag", short);
    tag.type = "button";
    tag.addEventListener("click", () => toggle(id));
    for (const [type, over] of [["pointerenter", id], ["pointerleave", null], ["focus", id], ["blur", null]]) tag.addEventListener(type, () => raise(over));
    names.append(tag);
    machines[id] = {
      id, name, tag,
      x: new Spring(0, 34, 10.5), z: new Spring(0, 34, 10.5),
      here: new Spring(0, 46, 13), power: new Spring(1, 90, 13), open: new Spring(0, 42, 11), lift: new Spring(0, 120, 13),
      layers: Array.from({ length: layers }, () => ({ there: new Spring(1, 46, 13), busy: new Spring(0), wait: new Spring(0), dead: new Spring(0) })),
    };
  }
  const tray = { wide: new Spring(1.75, 34, 10.5), deep: new Spring(4.85, 34, 10.5), here: new Spring(0, 46, 13) };
  const address = { x: new Spring(0, 30, 8.5), y: new Spring(2, 30, 10), z: new Spring(0, 30, 8.5), here: new Spring(0, 46, 13) };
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

  const SCENES = {
    all: {
      turn: 0.5, tilt: 0.6, tray: [1.75, 4.85],
      show: { lb1: [-6, -1.6], lb2: [-6, 1.6], cp1: [0, -3.1], cp2: [0, 0], cp3: [0, 3.1], dc1: [6, -3.4], dc2: [6, -0.6], backup: [6, 4.3] },
      labels: [["Load balancers", -6, 3.35], ["Servers", 0, 5.75], ["Staff accounts", 6, 1.1], ["Backup", 6, 6], ["People", -10.4, 1.4]],
      every: 0.7,
      dot: login,
      small: {
        turn: 0.42, tilt: 0.72, tray: [1.6, 4.9],
        show: { lb1: [-3.5, -1.7], lb2: [-3.5, 1.7], cp1: [0, -3.2], cp2: [0, 0], cp3: [0, 3.2], dc1: [3.5, -3.2], dc2: [3.5, -0.4], backup: [3.6, 4.3] },
        labels: [["Load balancers", -4.1, 3.55], ["Servers", 0, 5.8], ["Staff accounts", 3.6, 1.35], ["Backup", 3.6, 6]],
      },
    },
    front: {
      turn: -0.35, tilt: 0.5,
      show: { lb1: [-2.3, 0], lb2: [2.3, 0] },
      labels: [["Load balancer 1", -2.3, 1.95], ["Load balancer 2", 2.3, 1.95], ["The address", "address"]],
      extra: [[0, 3.1, 0]],
      every: 0.85,
      dot() {
        const spare = other(BALANCERS, front);
        if (!off.has(front) && !off.has(spare) && asked++ % 2) return send([at(front, 0), at(spare, 0)], "signal");
        const holder = [address.x.value, address.y.value, address.z.value];
        send([fixed(holder[0] - 1.2, 0.3, 4.2), () => [address.x.value, address.y.value, address.z.value], at(front, 1)], "work", { failed: off.has(front) });
      },
      story: () => {
        const [holder, spare] = [front, other(BALANCERS, front)];
        return [
          [4.5, `${machines[holder].name} has the address. The other one listens for its signal.`],
          [2.4, "The signal stops.", () => off.add(holder)],
          [4.2, `${machines[spare].name} takes the address. People keep using the same one.`, () => (front = spare)],
          [3.6, `${machines[holder].name} comes back, and listens in turn.`, () => off.delete(holder)],
        ];
      },
    },
    servers: {
      turn: 0.32, tilt: 0.34, tray: [4.45, 1.6],
      show: ROW, open: SERVERS, parts: true,
      labels: [["Server 1", -3.1, 2.75], ["Server 2", 0, 2.75], ["Server 3", 3.1, 2.75]],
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
        [3.2, "Traefik opens the encrypted connection.", () => (scene.layer = TRAEFIK)],
        [3.2, "Keycloak checks who you are.", () => (scene.layer = KEYCLOAK)],
        [3.2, "PostgreSQL remembers that you logged in.", () => (scene.layer = POSTGRES)],
        [3.2, "etcd holds what Kubernetes needs to know.", () => (scene.layer = ETCD)],
        [4.4, "Without Server 2, the others still have all four.", () => { off.add("cp2"); scene.layer = TRAEFIK; }],
        [2, "Server 2 comes back.", () => off.delete("cp2")],
      ],
    },
    database: {
      turn: 0.3, tilt: 0.52, only: POSTGRES,
      show: ROW,
      labels: [["Copy 1", -3.1, 1.65], ["Copy 2", 0, 1.65], ["Copy 3", 3.1, 1.65], ["Its lock", "lock"]],
      extra: [[0, 0, 4]],
      every: 0.55,
      dot: () => {
        if (!off.has(main)) for (const id of copies()) send([at(main, POSTGRES), at(id, POSTGRES)], "copy");
      },
      story: () => {
        const [old, next] = [main, other(SERVERS, main)];
        const copy = (id) => `Copy ${machines[id].tag.textContent}`;
        return [
          [4.5, `${copy(old)} is in charge, and sends every change to the others.`, () => { lock.here.goal = 1; lock.left.goal = 1; }],
          [2.8, `${copy(old)} falls silent. Is it dead, or only cut off?`, () => off.add(old)],
          [3.8, "Nobody can tell, so the others wait until its lock has run out.", () => { scene.waiting = true; lock.left.goal = 0; }],
          [4.2, `Now ${copy(next).toLowerCase()} can safely take charge.`, () => { scene.waiting = false; main = next; lock.left.goal = 1; }],
          [3, `${copy(old)} comes back as a follower.`, () => off.delete(old)],
        ];
      },
    },
    accounts: {
      turn: 0.42, tilt: 0.5,
      show: { cp1: [-3.6, 0], dc1: [2.9, -1.6], dc2: [2.9, 1.6] },
      labels: [["Keycloak, on a server", -3.6, 1.75], ["Staff accounts", 2.9, 3.35]],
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
          [4.5, "Keycloak asks either directory whether the password is right."],
          [4.5, `${machines[gone].name} stops, so the other one answers every time.`, () => off.add(gone)],
          [3, `${machines[gone].name} comes back, and catches up.`, () => off.delete(gone)],
        ];
      },
    },
    backups: {
      turn: 0.36, tilt: 0.5, only: POSTGRES,
      show: { cp1: [-3.4, -2.5], cp2: [-3.4, 0], cp3: [-3.4, 2.5], backup: [3.4, 0] },
      labels: [["Database", -3.4, 4.25], ["Backup", 3.4, 1.95]],
      every: 0.5,
      dot: () => {
        if (scene.restoring) for (const id of SERVERS) send([at("backup"), at(id, POSTGRES)], "copy");
        else if (!off.has(main)) send([at(main, POSTGRES), at("backup")], "copy");
      },
      story: () => [
        [4.5, "Every change is also sent to the backup machine."],
        [3, "Suppose all three copies of the database are lost.", () => SERVERS.forEach((id) => off.add(id))],
        [3.4, "The backup machine sends everything back.", () => (scene.restoring = true)],
        [3.6, "Three new copies, and people can log in again.", () => { scene.restoring = false; off.clear(); }],
      ],
    },
  };
  let view = "all";
  let small = false; // small pictures get a tighter arrangement, where a scene has one
  const scenery = (name = view) => ({ ...SCENES[name], ...(small ? SCENES[name].small : {}) });
  let [from, to, part] = ["all", "all", 0]; // between which scenes the page is, and how far along
  let invited = false; // whether the visitor has found out that machines can be switched off
  let hop = 3;
  let scene = {}; // what the running story remembers
  let story = null;
  let paused = CALM.matches;

  // --- The first scene: the visitor decides what dies ------------------------------------------------------------

  let handover = null;
  const majority = () => alive(SERVERS).length >= 2;
  function login() {
    const servers = alive(SERVERS);
    const people = fixed(small ? -6.4 : -10.4, 0.5, 0);
    if (off.has(front)) return send([people, at(front, 1)], "work", { failed: true });
    const server = servers.length ? servers[asked++ % servers.length] : main;
    const way = [people, at(front, 1), at(server, TRAEFIK)];
    if (!majority()) return send(way, "work", { failed: true });
    const directory = alive(DIRECTORIES)[asked % Math.max(alive(DIRECTORIES).length, 1)];
    way.push(at(server, KEYCLOAK), at(directory ?? "dc1"));
    if (!directory) return send(way, "work", { failed: true });
    way.push(at(server, KEYCLOAK), at(main, POSTGRES));
    if (off.has(main)) return send(way, "work", { failed: true });
    send([...way, at(copies()[0], POSTGRES), at(server, TRAEFIK), at(front, 1), people]);
  }
  function toggle(id) {
    if (view !== "all") return;
    invited = true;
    if (!off.delete(id)) off.add(id);
    dots = dots.filter((dot) => dot.failed && dot.over);
    handover = null;
    const { name } = machines[id];
    const gone = off.has(id);
    const spare = alive(BALANCERS)[0];
    let text = `${name} is back.`;
    if (!spare) text = "Both load balancers are off, so nobody can get in.";
    else if (!majority()) text = "Only one server is left. It can’t be sure that it isn’t the one cut off, so logins stop.";
    else if (!alive(DIRECTORIES).length) text = "Both directories are off, so no staff password can be checked.";
    else if (off.has(front)) {
      text = `${name} had the address.`;
      handover = { wait: 1.1, act: () => (front = spare), text: `${machines[spare].name} has the address now.` };
    } else if (off.has(main)) {
      const next = alive(SERVERS)[0];
      scene.waiting = true;
      text = `${machines[main].name} had the main database. The others wait until they are sure it has stopped.`;
      handover = { wait: 3.2, act: () => { main = next; scene.waiting = false; }, text: `${machines[next].name} has the main database now. Nothing confirmed is lost.` };
    } else if (gone) {
      text = {
        lb: `${name} was only listening. Nothing changes.`,
        cp: `${name} is off. The other two have everything they need.`,
        dc: `${name} is off. The other one has the same accounts.`,
        ba: "Logins carry on, but a disaster now would be final.",
      }[id.slice(0, 2)];
    }
    if (!handover) scene.waiting = false;
    tell(text);
    if (handover && CALM.matches) passOn();
    settle();
  }
  function passOn() {
    handover.act();
    tell(handover.text);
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
    control.hidden = !has && !off.size;
    control.textContent = has ? (CALM.matches ? "Next" : paused ? "Play" : "Pause") : "Switch everything on";
  }
  control.addEventListener("click", () => {
    if (!SCENES[view].story) {
      off.clear();
      handover = null;
      scene.waiting = false;
      invite();
      settle();
    } else if (CALM.matches) next();
    else {
      paused = !paused;
      label();
      wake();
    }
  });
  const invite = () => tell("Each dot is a login. Choose a machine to switch it off.");

  function open(name, now) {
    view = name;
    small = canvas.clientWidth < 620;
    const shown = scenery();
    stage.dataset.view = view;
    [off, dots, scene, handover, paused] = [new Set(), [], { turn: 0 }, null, CALM.matches];
    [front, main, nextDot, asked] = ["lb1", "cp1", 0.5, 0];
    [lock.here.goal, lock.left.goal] = [0, 1];
    for (const element of pool.splice(0)) element.remove();
    for (const [text, x, z] of shown.labels) {
      const element = make("span", "name", text);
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
        layer.wait.goal = scene.waiting && server && number === POSTGRES && !gone ? 1 : 0;
      });
      const top = machine.layers.length - 1;
      machine.tag.classList.toggle("lit", machine.layers[top].busy.goal > 0 && shown.only === undefined);
      machine.tag.classList.toggle("off", gone);
      machine.tag.disabled = view !== "all";
      machine.tag.setAttribute("aria-pressed", gone);
      machine.tag.setAttribute("aria-label", `Switch ${gone ? "on" : "off"}: ${machine.name}`);
    }
    address.here.goal = view === "front" ? 1 : 0;
    if (view === "front") [address.x.goal, address.y.goal, address.z.goal] = [SCENES.front.show[front][0], 1.75, 0];
    if (view === "front" && address.here.value < 0.05) [address.x.value, address.y.value] = [address.x.goal, 2.6];
    label();
    blend();
  }

  // Where everything stands between two scenes. Scrolling moves it, so the model follows the hand.
  function blend(now = false) {
    const [a, b] = [scenery(from), scenery(to)];
    const between = (test) => mix(test(a) ? 1 : 0, test(b) ? 1 : 0, part);
    for (const [id, machine] of Object.entries(machines)) {
      const [here, there] = [a.show[id], b.show[id]];
      machine.here.goal = between((shown) => shown.show[id]);
      machine.open.goal = off.has(id) ? 0 : between((shown) => shown.open?.includes(id));
      machine.layers.forEach((layer, number) => {
        layer.there.goal = between((shown) => shown.only === undefined || !SERVERS.includes(id) || number === shown.only);
      });
      const spot = here && there ? [mix(here[0], there[0], part), mix(here[1], there[1], part)] : (here ?? there);
      if (!spot) continue;
      if (now || machine.here.value < 0.03) [machine.x.value, machine.z.value, machine.x.speed, machine.z.speed] = [...spot, 0, 0];
      [machine.x.goal, machine.z.goal] = spot;
    }
    tray.here.goal = between((shown) => shown.tray);
    const [first, second] = [a.tray ?? b.tray, b.tray ?? a.tray];
    if (first) [tray.wide.goal, tray.deep.goal] = [mix(first[0], second[0], part), mix(first[1], second[1], part)];
    const [one, two] = [aim(from), aim(to)];
    if (!one || !two) return;
    for (const key of Object.keys(one)) {
      const value = mix(one[key], two[key], part);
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
    const height = mix(0.16, 1, Math.max(0, machine.power.value)) * Math.max(0, machine.here.value);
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
    const [sides, ends] = NARROW.matches ? [34, 18] : [56, 34]; // room for names at the edges, in pixels
    const far = 4.2 * Math.max((rightmost - left) / 2 / (width / height) / (1 - (2 * sides) / width), (high - low) / 2 / (1 - (2 * ends) / height)) + close;
    const middle = [(left + rightmost) / 2, (low + high) / 2];
    const [x, y, z] = [0, 1, 2].map((i) => right[i] * middle[0] + up[i] * middle[1]);
    aims.set(name, { x, y, z, turn: shown.turn, tilt: shown.tilt, far });
    return aims.get(name);
  }

  function place(dot, age) {
    if (age < 0) return null;
    const points = dot.route.map((point) => point());
    let left = age * (dot.color === "work" ? 6.5 : 4.5);
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const flat = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const length = Math.max(Math.hypot(flat, b[1] - a[1]), 0.6) + 0.8;
      if (left > length) {
        left -= length;
        continue;
      }
      const t = left / length;
      const ease = t * t * (3 - 2 * t) * 0.6 + t * 0.4;
      const lift = flat > 0.5 ? Math.sin(Math.PI * ease) * (0.35 + flat * 0.13) : 0;
      return [mix(a[0], b[0], ease), mix(a[1], b[1], ease) + lift, mix(a[2], b[2], ease)];
    }
    return undefined; // arrived
  }

  // --- One frame ------------------------------------------------------------------------------------------------

  const springs = [
    ...Object.values(tray), ...Object.values(address), ...Object.values(lock), pull,
    ...Object.values(machines).flatMap((m) => [m.x, m.z, m.here, m.power, m.open, m.lift, ...m.layers.flatMap((layer) => Object.values(layer))]),
  ];
  let last = 0;
  let frame = 0;
  let visible = true;
  const put = (element, point, matrix, shown = true) => {
    element.style.visibility = shown ? "visible" : "hidden";
    if (!shown) return;
    const [x, y] = project(matrix, point);
    element.style.transform = `translate(${(x * canvas.clientWidth).toFixed(1)}px, ${(y * canvas.clientHeight).toFixed(1)}px) translate(var(--x, -50%), var(--y, -50%))`;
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
    if (view === "all" && !invited && !CALM.matches && (hop -= time) <= 0) {
      const list = Object.values(machines); // until someone presses one, a machine hops now and then
      list[Math.floor(Math.random() * list.length)].lift.speed = 2.1;
      hop = 2.6;
    }

    const ratio = renderer.resize();
    const value = (key) => camera[key].value;
    const matrix = look({ target: [value("x"), value("y"), value("z")], turn: value("turn") + pull.value, tilt: value("tilt"), far: value("far") }, ratio);
    const lists = { trays: [], solid: [], ground: [], raised: [] };
    const onTray = tray.here.value;
    if (onTray > 0.02) {
      const [w, d] = [tray.wide.value * onTray, tray.deep.value * onTray];
      lists.trays.push(0, 0.07 * onTray, 0, w, 0.07 * onTray, d, 0.07, ...colors.tray);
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
        const color = colors.block.map((c, i) => mix(mix(mix(c, colors.work[i], layer.busy.value), colors.wait[i], layer.wait.value), colors.dead[i], layer.dead.value));
        lists.solid.push(x, y, z, wide, half, wide, 0.09, ...color);
      });
      const floor = floorAt(id);
      (floor > 0.01 ? lists.raised : lists.ground).push(x, z, wide, wide, top - floor, floor + (floor ? 0.002 : 0));
      put(machine.tag, [x, top, z], matrix, view === "all" && here > 0.7);
    }
    if (address.here.value > 0.02) {
      const size = address.here.value;
      lists.solid.push(address.x.value, address.y.value, address.z.value, 0.8 * size, 0.1 * size, 0.34 * size, 0.1, ...colors.work);
    }
    if (lock.here.value > 0.02) {
      const [size, part] = [lock.here.value, Math.max(0, lock.left.value)];
      lists.solid.push(0, 0.05, 3.1, 4 * size, 0.04 * size, 0.1, 0.04, ...colors.tray);
      if (part > 0.01) lists.solid.push(-4 * (1 - part) * size, 0.14, 3.1, 4 * size * part, 0.07 * size, 0.13, 0.07, ...colors.wait);
    }
    for (const element of pool) {
      if (element.layer !== undefined) {
        const { y } = layerAt("cp1", element.layer);
        put(element, [-4.45, y, 1.6], matrix, machines.cp1.open.value > 0.6);
      } else if (element.spot[0] === "address") put(element, [address.x.value, address.y.value + 0.75, address.z.value], matrix, address.here.value > 0.7);
      else if (element.spot[0] === "lock") put(element, [0, 0, 3.85], matrix, lock.here.value > 0.7);
      else put(element, [element.spot[0], 0, element.spot[1]], matrix);
    }

    dots = dots.filter((dot) => {
      if (place(dot, dot.age) === undefined) dot.over = (dot.over ?? 0) + time;
      const fade = dot.over ? Math.max(0, 1 - dot.over * (dot.failed ? 1.6 : 6)) : Math.min(1, dot.age * 5);
      const end = dot.route.at(-1)();
      for (let i = 0; i < 16; i++) {
        let point = place(dot, dot.age - i * 0.013);
        if (point === null) break;
        if (point === undefined) point = dot.failed ? [end[0], end[1] + 0.45 + dot.over * 0.5, end[2]] : end;
        const size = 0.115 * fade * (1 - i / 17);
        if (size > 0.004) lists.solid.push(...point, size, size, size, size, ...colors[dot.failed && dot.over ? "stop" : dot.color]);
      }
      return fade > 0 || !dot.over;
    });

    renderer.draw(matrix, lists, { night, shade: colors.shade, shadow: colors.shadow });
    if (visible && !document.hidden && (moving || handover || !paused)) wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  // --- The page around it ---------------------------------------------------------------------------------------

  const readColors = () => {
    const style = getComputedStyle(stage);
    const read = (name) => [1, 3, 5].map((i) => parseInt(style.getPropertyValue(`--${name}`).trim().slice(i, i + 2), 16) / 255);
    colors = Object.fromEntries(["block", "tray", "work", "copy", "signal", "wait", "stop", "dead", "shade", "shadow"].map((name) => [name, read(name)]));
    night = document.body.dataset.mdColorScheme === "slate" ? 1 : 0;
  };
  const page = tour({
    steps, stage, rest: document.querySelector(".rest"), narrow: NARROW, calm: CALM,
    move(now) {
      [from, to, part] = [now.from, now.to, now.part];
      names.style.opacity = caption.style.opacity = now.clear.toFixed(3);
      if (now.near !== view) open(now.near);
      else blend();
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
    pull.goal = Math.max(-0.45, Math.min(0.45, -grip.moved / 500));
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

  readColors();
  document.documentElement.classList.add("has-model");
  page.measure();
  open("all", true);
  page.begin();
  if (view === "all" && !CALM.matches) {
    // The only entrance: the machines rise out of the floor, once.
    Object.values(machines).forEach((machine, number) => (machine.power.value = -number * 0.22));
    camera.turn.value += 0.35;
    nextDot = 1.5;
  }
}

const stage = document.getElementById("stage");
if (stage) {
  try {
    start(stage);
  } catch (problem) {
    console.info("The 3D model is not shown:", problem.message);
    document.documentElement.classList.add("no-model"); // shows the drawing in the page instead
  }
}
