// Reading the whole Google session the app mirrors; the app picks the auth cookies it needs.
import { GOOGLE_COOKIE_DOMAIN, GOOGLE_COOKIE_URLS } from "@gemini-live/protocol/google-session";

import { type ChromeCookie, getAllCookies } from "@/lib/shell/chrome-calls";

function cookieKey(cookie: ChromeCookie) {
  return `${cookie.domain}|${cookie.path}|${cookie.name}`;
}

/** Every Google session cookie, each once, in the shape the app reads. */
export async function collectCookies() {
  const batches = await Promise.all([
    getAllCookies({ domain: GOOGLE_COOKIE_DOMAIN }),
    ...GOOGLE_COOKIE_URLS.map(url => getAllCookies({ url }))
  ]);
  const unique = new Map(batches.flat().map(cookie => [cookieKey(cookie), cookie]));
  return [...unique.values()].map(cookie => ({
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    expirationDate: cookie.expirationDate ?? null
  }));
}
