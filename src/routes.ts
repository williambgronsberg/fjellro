/*
 * Every URL of the site. Norwegian is the default at /, English under /en.
 * Each public page has one route per language, named "<page>-<lang>", with
 * meta.lang and meta.page, so the language switch can find its twin.
 */
import type { RouteRecordRaw } from "vue-router";
import type { Lang } from "./lib/types.ts";
import type { PageName } from "./lib/i18n.ts";

const Home = () => import("./views/site/HomePage.vue");
const Cabins = () => import("./views/site/CabinsPage.vue");
const CabinPage = () => import("./views/site/CabinPage.vue");
const TextPage = () => import("./views/site/TextPage.vue");
const BookingStatus = () => import("./views/site/BookingStatusPage.vue");
const NotFound = () => import("./views/site/NotFoundPage.vue");

const paths: Record<Lang, Record<PageName, string>> = {
  nb: { home: "/", cabins: "/hytter", cabin: "/hytter/:slug", about: "/om", contact: "/kontakt", privacy: "/personvern", booking: "/bestilling/:id" },
  en: { home: "/en", cabins: "/en/cabins", cabin: "/en/cabins/:slug", about: "/en/about", contact: "/en/contact", privacy: "/en/privacy", booking: "/en/booking/:id" },
};

const components = {
  home: Home,
  cabins: Cabins,
  cabin: CabinPage,
  about: TextPage,
  contact: TextPage,
  privacy: TextPage,
  booking: BookingStatus,
} satisfies Record<PageName, unknown>;

const site: RouteRecordRaw[] = (["nb", "en"] as Lang[]).flatMap((lang) =>
  (Object.keys(paths[lang]) as PageName[]).map((page) => ({
    path: paths[lang][page],
    name: `${page}-${lang}`,
    component: components[page],
    meta: { lang, page, noindex: page === "booking" },
  })),
);

const cms: RouteRecordRaw = {
  path: "/cms",
  component: () => import("./views/cms/CmsLayout.vue"),
  meta: { lang: "nb", cms: true, noindex: true },
  children: [
    { path: "", name: "cms", component: () => import("./views/cms/CmsDashboard.vue") },
    { path: "hytte/:slug", name: "cms-cabin", component: () => import("./views/cms/CmsCabin.vue") },
    { path: "bookinger", name: "cms-bookings", component: () => import("./views/cms/CmsBookings.vue") },
    { path: "booking/:id", name: "cms-booking", component: () => import("./views/cms/CmsBooking.vue") },
    { path: "utboks", name: "cms-outbox", component: () => import("./views/cms/CmsOutbox.vue") },
    { path: "eiere", name: "cms-members", component: () => import("./views/cms/CmsMembers.vue"), meta: { admin: true } },
    { path: "sider", name: "cms-pages", component: () => import("./views/cms/CmsPages.vue"), meta: { admin: true } },
    { path: "ny-hytte", name: "cms-new-cabin", component: () => import("./views/cms/CmsNewCabin.vue"), meta: { admin: true } },
  ],
};

export const routes: RouteRecordRaw[] = [
  ...site,
  cms,
  // Prerendered as 404.html: GitHub Pages serves it for unknown paths, and
  // the app then routes the real URL (e.g. a cabin published after the build).
  { path: "/404", name: "not-found-page", component: NotFound, meta: { lang: "nb", noindex: true } },
  { path: "/:pathMatch(.*)*", name: "not-found", component: NotFound, meta: { lang: "nb", noindex: true } },
];

export const cabinPath = (lang: Lang, slug: string) => paths[lang].cabin.replace(":slug", slug);

declare module "vue-router" {
  interface RouteMeta {
    lang?: Lang;
    page?: PageName;
    noindex?: boolean;
    cms?: boolean;
    admin?: boolean;
  }
}
