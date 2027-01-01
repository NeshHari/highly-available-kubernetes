// The top bar. The blue block marks the page you are on, and moves to the name you point at.

const list = document.querySelector(".md-tabs__list");
const current = list?.querySelector(".md-tabs__item--active .md-tabs__link");

if (current) {
  let back;
  const move = (link) => {
    clearTimeout(back);
    const from = current.getBoundingClientRect();
    const to = link.getBoundingClientRect();
    current.style.setProperty("--go", `${to.left - from.left}px`);
    current.style.setProperty("--wide", `${to.width}px`);
    for (const other of list.querySelectorAll(".md-tabs__link")) other.classList.toggle("under", other === link);
  };
  const home = () => {
    clearTimeout(back);
    back = setTimeout(() => {
      current.style.removeProperty("--go");
      current.style.removeProperty("--wide");
      for (const other of list.querySelectorAll(".md-tabs__link")) other.classList.toggle("under", other === current);
    }, 140);
  };
  const follow = (event) => {
    const link = event.target.closest(".md-tabs__link");
    if (link) move(link);
  };
  current.classList.add("under");
  list.classList.add("moves");
  list.addEventListener("pointerover", (event) => event.pointerType !== "touch" && follow(event));
  list.addEventListener("pointerleave", home);
  list.addEventListener("focusin", (event) => event.target.matches(":focus-visible") && follow(event));
  list.addEventListener("focusout", home);
  addEventListener("resize", home);
}

// Keep diagrams in the reading column, with a full-size view for small screens.
for (const drawing of document.querySelectorAll(".md-typeset p > img:not(#stage img)")) {
  const link = document.createElement("a");
  link.href = drawing.src;
  link.className = "diagram-link";
  link.textContent = "Open full diagram";
  link.setAttribute("aria-label", "Open full diagram: " + drawing.alt);
  drawing.after(link);
  drawing.addEventListener("click", () => link.click());
  // The two charts have a second drawing for narrow screens, with text that is large enough there.
  if (/\/(logins|takeover)\.svg$/.test(link.pathname)) {
    const narrow = matchMedia("(max-width: 36rem)");
    const fit = () => (drawing.src = narrow.matches ? link.href.replace(".svg", "-small.svg") : link.href);
    narrow.addEventListener("change", fit);
    fit();
  }
}

// Without WebGL the home page shows the drawing alone, so it needs a full-size view too.
const drawn = document.querySelector("#stage img");
if (drawn) {
  const link = Object.assign(document.createElement("a"), { href: drawn.src, className: "diagram-link", textContent: "Open full diagram" });
  drawn.after(link);
}

// On phones, tables with many columns, long texts or long names turn into cards. The style sheet needs each column's name for that.
for (const table of document.querySelectorAll(".md-typeset table:not([class])")) {
  const heads = [...table.querySelectorAll("thead th")].map((head) => head.textContent.trim());
  const cells = [...table.querySelectorAll("tbody td")];
  for (const cell of cells) if (cell.textContent.trim().length < 12) cell.dataset.tight = ""; // keeps "44–64 s" on one line
  const longest = Math.max(...cells.filter((cell) => cell.cellIndex > 0).map((cell) => cell.textContent.trim().length));
  const longName = cells.some((cell) => cell.cellIndex === 0 && /\S{20}/.test(cell.textContent));
  if (heads.length < 4 && !(heads.length === 3 && longest > 24) && !longName) continue;
  for (const cell of cells) cell.dataset.label = heads[cell.cellIndex];
  table.dataset.stack = "";
  if (longest <= 24) table.dataset.short = "";
}

// On phones the button for the page's contents is in the top bar, and shows only an icon.
document.querySelector(".md-sidebar-button")?.setAttribute("title", "On this page");
document.addEventListener("click", (event) => {
  const open = document.querySelector("#__toc:checked");
  const list = event.target.closest(".md-sidebar--secondary");
  if (open && (!list || event.target.closest("a"))) open.checked = false;
});

// Zensical mounts search in an open shadow root. Load its styles on first focus.
document.addEventListener("focusin", event => {
  const field = event.composedPath()[0];
  if (!field.matches?.('input[name="search"]')) return;
  const root = field.getRootNode();
  if (!(root instanceof ShadowRoot) || root.querySelector("link[data-search-style]")) return;
  const sheet = document.createElement("link");
  sheet.rel = "stylesheet";
  sheet.href = new URL("./search.css", import.meta.url);
  sheet.dataset.searchStyle = "";
  root.append(sheet);
});
