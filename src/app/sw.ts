/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Replaced at build time with the precache manifest.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Never cache sign-in pages, or anything from another site: Supabase calls
// and Google Drive documents carry personal, per-session data that must not
// outlive a sign-out or a revoked invite. Pages live under the base path
// (/CookBook/login), so paths are matched by their end.
const neverCache = {
  matcher: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
    !sameOrigin ||
    /\/login\/?$/.test(url.pathname) ||
    /\/auth\//.test(url.pathname) ||
    /\/(auth|rest|storage|realtime|functions)\/v1\//.test(url.pathname),
  handler: new NetworkOnly(),
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // /recipe?id=…, /cook?id=… and /meals?id=… are one page each: with no
  // signal the page from the precache serves any id, and the app fills it
  // from the copy kept on the device.
  precacheOptions: { ignoreURLParametersMatching: [/.*/] },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [neverCache, ...defaultCache],
});

serwist.addEventListeners();
