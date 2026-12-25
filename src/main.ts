/*
 * App entry for both the build's prerender (vite-ssg) and the browser.
 * Public pages are prerendered to static HTML. The CMS renders in the
 * browser only. The booking status page (/bestilling/, /en/booking/) is
 * prerendered as an empty "loading" shell: the guest's key is in the URL
 * fragment and is only read, and the booking loaded, in the browser.
 */
import { ViteSSG } from "vite-ssg";
import App from "./App.vue";
import { routes, cabinPath } from "./routes.ts";
import { STATE, publishedSlugs } from "./lib/data.ts";
import { usingEmulator } from "./lib/firebase.ts";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/site.css";
import "./styles/catalog.css";

export const createApp = ViteSSG(
  App,
  {
    routes,
    base: import.meta.env.BASE_URL,
    // #booking opens the booking card on a cabin page; it is not a place to scroll to.
    scrollBehavior: (to, from, saved) => to.path === from.path && (to.hash === "#booking" || from.hash === "#booking") ? false : saved || (to.hash && to.hash !== "#booking" && to.meta.page !== "booking" ? { el: to.hash } : to.path === from.path ? false : { top: 0 }),
  },
  ({ app, initialState }) => {
    app.provide(STATE, initialState);
  },
);

/** Pages to prerender: every static route, plus each published cabin. */
export async function includedRoutes(paths: string[]): Promise<string[]> {
  const out = paths.filter((p) => !p.includes(":") && !p.startsWith("/:") && !p.startsWith("/cms/"));
  if (usingEmulator) return out;
  try {
    const slugs = await publishedSlugs();
    for (const slug of slugs) out.push(cabinPath("nb", slug), cabinPath("en", slug));
  } catch (err) {
    console.warn("[prerender] could not list cabins, cabin pages will render in the browser:", err);
  }
  return out;
}
