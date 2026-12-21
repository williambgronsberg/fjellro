<script setup lang="ts">
/*
 * Multiplane hero: 8 transparent layers at different depths. Writes --sy,
 * --progress, --px and --py on the stage; hero.css turns them into
 * per-layer movement.
 * - Scroll: back layers lag behind the page, so depth opens up as you scroll.
 * - Pointer: a small, smoothed sway on devices with a fine pointer.
 * - prefers-reduced-motion: no movement at all, and it follows live changes.
 * - Work only happens while the hero is on screen.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { splitLastWord } from "../lib/emphasis.ts";
import "../styles/hero.css";

const props = defineProps<{ eyebrow: string; title: string; lead: string; cta: string; titleLang?: string; ctaHref: string }>();
// The headline's last word is set in italic, like "ro" in the logo.
const titleParts = computed(() => splitLastWord(props.title));

const BASE = import.meta.env.BASE_URL;
const back = ["01-sky", "02-sun", "03-far-peaks", "04-mist"];
const front = ["05-mid-mountains", "06-near-ridge", "07-cabin-hill", "08-foreground"];
const src = (name: string) => `${BASE}hero/layers/${name}.svg`;

const hero = ref<HTMLElement | null>(null);
const stage = ref<HTMLElement | null>(null);
let cleanup: (() => void) | null = null;

onMounted(() => {
  const heroEl = hero.value!;
  const stageEl = stage.value!;
  const layers = Array.from(heroEl.querySelectorAll<HTMLImageElement>(".hero__layer"));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Reveal once every layer has decoded, so the intro never shows half a scene.
  const decoded = layers.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()));
  const timeout = new Promise((r) => setTimeout(r, 2500));
  Promise.race([Promise.all(decoded), timeout]).then(() => heroEl.classList.add("is-ready"));

  let heroTop = 0;
  let heroHeight = 1;
  let inView = true;
  let raf = 0;
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };

  const measure = () => {
    heroTop = heroEl.getBoundingClientRect().top + window.scrollY;
    heroHeight = heroEl.offsetHeight || 1;
  };
  const request = () => {
    if (!raf && inView && !reduceMotion.matches) raf = requestAnimationFrame(frame);
  };
  const frame = () => {
    raf = 0;
    const sy = Math.min(Math.max(window.scrollY - heroTop, 0), heroHeight);
    current.x += (target.x - current.x) * 0.08;
    current.y += (target.y - current.y) * 0.08;
    stageEl.style.setProperty("--sy", `${sy.toFixed(1)}px`);
    stageEl.style.setProperty("--progress", (sy / heroHeight).toFixed(4));
    stageEl.style.setProperty("--px", current.x.toFixed(4));
    stageEl.style.setProperty("--py", current.y.toFixed(4));
    // Copy is fully faded by progress 0.75 (hero.css); stop it being focusable.
    heroEl.classList.toggle("is-past", sy / heroHeight >= 0.75);
    if (Math.abs(target.x - current.x) > 0.001 || Math.abs(target.y - current.y) > 0.001) request();
  };
  const reset = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    target.x = target.y = current.x = current.y = 0;
    for (const name of ["--sy", "--progress", "--px", "--py"]) stageEl.style.removeProperty(name);
    heroEl.classList.remove("is-past");
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !finePointer.matches) return;
    target.x = (e.clientX / window.innerWidth) * 2 - 1;
    target.y = (e.clientY / window.innerHeight) * 2 - 1;
    request();
  };
  const onPointerLeave = () => {
    target.x = target.y = 0;
    request();
  };
  const onResize = () => {
    measure();
    request();
  };
  const onMotion = () => (reduceMotion.matches ? reset() : request());

  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    request();
  });
  observer.observe(heroEl);
  measure();
  window.addEventListener("resize", onResize);
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  reduceMotion.addEventListener("change", onMotion);
  request();

  cleanup = () => {
    if (raf) cancelAnimationFrame(raf);
    observer.disconnect();
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", request);
    window.removeEventListener("pointermove", onPointerMove);
    document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    reduceMotion.removeEventListener("change", onMotion);
  };
});
onBeforeUnmount(() => cleanup?.());
</script>

<template>
  <section ref="hero" class="hero" aria-labelledby="hero-title" data-hero>
    <div ref="stage" class="hero__stage">
      <img
        v-for="(name, i) in back"
        :key="name"
        :class="['hero__layer', `hero__layer--${i + 1}`]"
        :src="src(name)"
        alt=""
        width="1600"
        height="1000"
        :fetchpriority="i === 0 ? 'high' : undefined"
      >
      <div class="hero__copy">
        <p class="hero__eyebrow">{{ eyebrow }}</p>
        <h1 id="hero-title" class="hero__title" :lang="titleLang">{{ titleParts.before }}<em>{{ titleParts.word }}</em>{{ titleParts.after }}</h1>
        <p v-if="lead" class="hero__lead" :lang="titleLang">{{ lead }}</p>
        <p class="hero__cta"><a class="button" :href="ctaHref">{{ cta }}</a></p>
      </div>
      <img
        v-for="(name, i) in front"
        :key="name"
        :class="['hero__layer', `hero__layer--${i + 5}`]"
        :src="src(name)"
        alt=""
        width="1600"
        height="1000"
      >
    </div>
  </section>
</template>
