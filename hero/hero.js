/*
 * Multiplane hero motion. Writes --sy, --progress, --px and --py on the
 * stage; hero.css turns them into per-layer movement. No dependencies.
 *
 * - Scroll: back layers lag behind the page, so depth opens up as you scroll.
 * - Pointer: a small, smoothed sway on devices with a fine pointer.
 * - prefers-reduced-motion: no movement at all, and it follows live changes.
 * - Work only happens while the hero is on screen.
 */
(() => {
  const hero = document.querySelector("[data-hero]");
  if (!hero) return;

  const stage = hero.querySelector(".hero__stage");
  const layers = Array.from(hero.querySelectorAll(".hero__layer"));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Reveal once every layer has decoded, so the intro never shows half a scene.
  const decoded = layers.map((img) =>
    img.decode ? img.decode().catch(() => {}) : Promise.resolve()
  );
  const timeout = new Promise((resolve) => setTimeout(resolve, 2500));
  Promise.race([Promise.all(decoded), timeout]).then(() => hero.classList.add("is-ready"));

  let heroTop = 0;
  let heroHeight = 1;
  let inView = true;
  let raf = 0;
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };

  const measure = () => {
    heroTop = hero.getBoundingClientRect().top + window.scrollY;
    heroHeight = hero.offsetHeight || 1;
  };

  const frame = () => {
    raf = 0;
    const sy = Math.min(Math.max(window.scrollY - heroTop, 0), heroHeight);
    current.x += (target.x - current.x) * 0.08;
    current.y += (target.y - current.y) * 0.08;

    stage.style.setProperty("--sy", `${sy.toFixed(1)}px`);
    stage.style.setProperty("--progress", (sy / heroHeight).toFixed(4));
    stage.style.setProperty("--px", current.x.toFixed(4));
    stage.style.setProperty("--py", current.y.toFixed(4));
    // Copy is fully faded by progress 0.75 (hero.css); stop it being focusable.
    hero.classList.toggle("is-past", sy / heroHeight >= 0.75);

    if (Math.abs(target.x - current.x) > 0.001 || Math.abs(target.y - current.y) > 0.001) {
      request();
    }
  };

  const request = () => {
    if (!raf && inView && !reduceMotion.matches) raf = requestAnimationFrame(frame);
  };

  const reset = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    target.x = target.y = current.x = current.y = 0;
    for (const name of ["--sy", "--progress", "--px", "--py"]) stage.style.removeProperty(name);
    hero.classList.remove("is-past");
  };

  const onPointerMove = (event) => {
    if (event.pointerType !== "mouse" || !finePointer.matches) return;
    target.x = (event.clientX / window.innerWidth) * 2 - 1;
    target.y = (event.clientY / window.innerHeight) * 2 - 1;
    request();
  };

  const onPointerLeave = () => {
    target.x = target.y = 0;
    request();
  };

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    request();
  }).observe(hero);

  measure();
  window.addEventListener("resize", () => {
    measure();
    request();
  });
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);

  reduceMotion.addEventListener("change", () => (reduceMotion.matches ? reset() : request()));
  request();
})();
