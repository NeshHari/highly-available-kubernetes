// Observe the reading position. The browser owns wheel, touch, keys and history.
export function tour({ steps, stage, narrow, move }) {
  const titles = ["Overview", "Load balancers", "Kubernetes", "PostgreSQL", "Staff accounts", "Backups"];
  const nav = document.createElement("nav");
  nav.className = "scenes";
  nav.setAttribute("aria-label", "Model scenes");
  const title = document.createElement("span");
  nav.append(title);
  const links = steps.map((step, i) => {
    const link = document.createElement("a");
    link.href = "#" + step.querySelector("h1, h2").id;
    link.title = titles[i];
    link.setAttribute("aria-label", titles[i]);
    nav.append(link);
    return link;
  });
  stage.prepend(nav);

  let stops = [];
  let active = -1;
  function follow() {
    const index = Math.max(0, stops.findLastIndex(y => scrollY >= y));
    if (index === active) return;
    active = index;
    links.forEach((link, i) => link.setAttribute("aria-current", i === index ? "step" : "false"));
    title.textContent = `${index + 1} / ${steps.length}   ${titles[index]}`;
    move(steps[index].dataset.view);
  }

  function measure() {
    const top = parseFloat(getComputedStyle(stage).top);
    const offset = top + (narrow.matches ? stage.offsetHeight : 0);
    const readingLine = offset + (innerHeight - offset) * 0.5;
    stops = steps.map(step => step.getBoundingClientRect().top + scrollY - readingLine);
    follow();
  }

  addEventListener("scroll", follow, { passive: true });
  addEventListener("resize", measure);
  return { measure };
}
