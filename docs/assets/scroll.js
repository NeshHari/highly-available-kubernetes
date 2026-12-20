// Scrolling on the home page. It stays the browser's own: nothing here slows it down or takes it over.
// The model follows it all the time, and when it comes to rest between two parts, the page glides to the nearer one.
export const clamp = (value) => Math.max(0, Math.min(1, value));
export const smooth = (t) => t * t * (3 - 2 * t);

const SPEED = 6.4; // how quickly a glide gets there
const NUDGE = 0.11; // a smaller move than this part of the way is taken back, a larger one goes on

// Calls move({ from, to, part, near, clear }) whenever the page moves. from and to are the parts of the text on either side,
// part says how far along it is, near is the closest one, and clear is 1 at rest and 0 halfway.
export function tour({ steps, rest, stage, narrow, calm, move }) {
  const last = steps.length - 1;
  let stops = []; // where the page rests for each part of the text, and for what comes after it
  let glide = null;
  let home = 0;
  let timer = 0;

  function measure() {
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    const resting = top + (narrow.matches ? stage.offsetHeight : 0);
    const place = (element, offset) => Math.round(element.getBoundingClientRect().top + scrollY - offset);
    stops = [...steps.map((step) => place(step, resting)), place(rest, top)];
  }

  function follow() {
    let number = 0;
    while (number < last && scrollY >= stops[number + 1]) number++;
    const along = number === last ? 0 : clamp((scrollY - stops[number]) / (stops[number + 1] - stops[number]));
    const near = Math.round(number + along);
    const away = Math.abs(number + along - near);
    steps.forEach((step, i) => {
      step.style.opacity = calm.matches ? 1 : (1 - 0.88 * smooth(clamp(Math.abs(number + along - i) * 1.5))).toFixed(3);
    });
    move({
      from: steps[number].dataset.view,
      to: steps[Math.min(number + 1, last)].dataset.view,
      part: calm.matches ? Math.round(along) : smooth(clamp((along - 0.08) / 0.84)),
      near: steps[near].dataset.view,
      clear: calm.matches ? 1 : 1 - smooth(clamp(away * 3)),
    });
  }

  function stop() {
    cancelAnimationFrame(glide);
    glide = null;
  }

  function glideTo(number) {
    stop();
    home = number;
    const [start, goal] = [scrollY, stops[number]];
    if (Math.abs(goal - start) < 2) return;
    const jump = (top) => scrollTo({ top, behavior: "instant" });
    if (calm.matches) return void jump(goal);
    let begin = 0;
    const step = (now) => {
      begin ||= now - 16;
      const t = ((now - begin) / 1000) * SPEED;
      const left = (goal - start) * (1 + t) * Math.exp(-t); // like a weight on a spring that never overshoots
      const done = Math.abs(left) < 0.4;
      glide = done ? null : requestAnimationFrame(step);
      jump(done ? goal : goal - left);
    };
    glide = requestAnimationFrame(step);
  }

  // With very large text a part can be taller than the screen. Then nothing may move by itself.
  const fits = () => steps.every((step) => step.offsetHeight <= parseFloat(getComputedStyle(step).minHeight) + 4);

  function settle() {
    if (glide || calm.matches || !fits()) return;
    const end = stops.length - 1;
    if (scrollY >= stops[end] - 2) return void (home = end);
    let low = 0;
    while (low < end - 1 && scrollY >= stops[low + 1]) low++;
    const along = (scrollY - stops[low]) / (stops[low + 1] - stops[low]);
    glideTo(along > (home <= low ? NUDGE : 1 - NUDGE) ? low + 1 : low);
  }

  addEventListener("scroll", () => {
    follow();
    if ("onscrollend" in window) return;
    clearTimeout(timer);
    timer = setTimeout(settle, 140);
  }, { passive: true });
  addEventListener("scrollend", settle);
  for (const type of ["wheel", "touchstart", "pointerdown"]) addEventListener(type, stop, { passive: true });

  // The keys that scroll a page go from part to part.
  addEventListener("keydown", (event) => {
    let way = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[event.key] ?? 0;
    if (event.key === " ") way = event.shiftKey ? -1 : 1;
    const typing = event.target.closest?.("input, textarea, select, button, [contenteditable]");
    if (!way || typing || event.metaKey || event.ctrlKey || event.altKey || !fits()) return stop();
    const closest = stops.reduce((best, y, i) => (Math.abs(y - scrollY) < Math.abs(stops[best] - scrollY) ? i : best), 0);
    const next = (glide ? home : closest) + way;
    if (scrollY > stops.at(-1) + 4 || next < 0 || next >= stops.length) return stop();
    event.preventDefault();
    glideTo(next);
  });

  // A link to a part of the tour goes to where that part comes to rest.
  const partOf = (hash) => {
    const target = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    return target ? steps.findIndex((step) => step.contains(target)) : -1;
  };
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || link.origin !== location.origin || link.pathname !== location.pathname || event.metaKey || event.ctrlKey) return;
    const number = partOf(link.hash);
    if (number < 0) return;
    event.preventDefault();
    glideTo(number);
  });

  measure();
  return {
    measure,
    follow,
    begin() {
      const number = partOf(location.hash);
      if (number >= 0) scrollTo({ top: stops[number], behavior: "instant" });
      follow();
    },
  };
}
