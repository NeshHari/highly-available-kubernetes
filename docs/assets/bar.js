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
