// Observe the reading position. The browser owns wheel, touch, keys and history.
export function tour({ steps, stage, narrow, move }) {
  const titles = ["Overview", "Load balancers", "Servers", "PostgreSQL", "Directory", "Backups"];
  const nav = document.createElement("nav");
  nav.className = "scenes";
  nav.setAttribute("aria-label", "Model scenes");
  const links = steps.map((step, i) => {
    const link = document.createElement("a");
    link.href = "#" + step.querySelector("h1, h2").id;
    link.append(Object.assign(document.createElement("span"), { textContent: titles[i] }));
    nav.append(link);
    return link;
  });
  stage.prepend(nav);

  let stops = [];
  let active = -1;
  let top = 0;
  function follow() {
    const index = Math.max(0, stops.findLastIndex(y => scrollY >= y));
    if (index === active) return;
    active = index;
    links.forEach((link, i) => link.setAttribute("aria-current", i === index ? "step" : "false"));
    move(steps[index].dataset.view);
  }

  function measure() {
    top = parseFloat(getComputedStyle(stage).top);
    const offset = top + (narrow.matches ? stage.offsetHeight : 0);
    const readingLine = offset + (innerHeight - offset) * (narrow.matches ? 0.65 : 0.5);
    stops = steps.map(step => step.getBoundingClientRect().top + scrollY - readingLine);
    follow();
  }

  // Where the overview shows the whole model. On narrow screens the first part of the text comes before it.
  function home() {
    const before = narrow.matches ? steps[0].getBoundingClientRect().bottom + scrollY - top : 0;
    return Math.round(Math.max(0, Math.min(before, stops[1] - 8)));
  }

  addEventListener("scroll", follow, { passive: true });
  addEventListener("resize", measure);
  return { measure, home };
}
