// Keeps this browser's Google session fresh without ever opening a page.
//
// The browser is the only owner of the session. Google rotates the short-lived auth cookies while its
// pages run; with none open for hours, the app's copy goes stale. This asks Google's rotation endpoint
// for new ones with the browser's own cookies: the response sets them in the browser's jar, and the
// cookie change reaches the app through the normal push. Signed out, nothing happens here: the app
// asks the user to sign in.

import { ROTATE_COOKIES_URL } from "@gemini-live/protocol/google-session";
import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

import { getCookie } from "@/lib/shell/chrome-calls";

// The body Google's own pages send; the values are placeholders the endpoint doesn't check
const ROTATE_BODY = '[000,"-0000000000000000000"]';

// Google answers 429 to rotations in quick succession, and the app asks after every failed start
const ROTATE_COOLDOWN_MS = 60_000;

// The short-lived cookie a rotation replaces
const ROTATED_COOKIE = "__Secure-1PSIDTS";

// With no expiry coming sooner, this is about how often Google's own pages rotate
const ROTATE_EVERY_MS = 10 * 60_000;

// Rotate this long before the cookie expires
const EXPIRY_MARGIN_MS = 60_000;

const MS_PER_SECOND = 1000;

const rotationSchema = z.object({ lastAt: z.number() });

/** When the session was last rotated; a part, so a swapped version keeps the cooldown. */
export type Rotation = z.infer<typeof rotationSchema>;

export const rotationPart = {
  isValid: createGuard(rotationSchema),
  create: () => ({ lastAt: 0 }) satisfies Rotation
};

/**
 * When to rotate next: just before the cookie expires if that comes first, else after the usual
 * interval. Google marks it as lasting a year while refusing it far sooner, so the interval is what
 * usually applies.
 */
export async function nextRotationAt() {
  const cookie = await getCookie({
    url: ROTATE_COOKIES_URL,
    name: ROTATED_COOKIE
  });
  const usual = Date.now() + ROTATE_EVERY_MS;
  if (cookie?.expirationDate === undefined) {
    return usual;
  }

  const beforeExpiry = cookie.expirationDate * MS_PER_SECOND - EXPIRY_MARGIN_MS;
  // An already expired cookie must not make the alarm fire back to back
  return Math.max(Date.now() + ROTATE_COOLDOWN_MS, Math.min(usual, beforeExpiry));
}

/** Asks Google to rotate the session's cookies, unless it was just asked. */
export async function rotateGoogleSession(rotation: Rotation) {
  if (Date.now() - rotation.lastAt < ROTATE_COOLDOWN_MS) {
    return;
  }

  rotation.lastAt = Date.now();

  try {
    const response = await fetch(ROTATE_COOKIES_URL, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: ROTATE_BODY
    });
    if (!response.ok) {
      console.warn(`Google refused to rotate the session: ${response.status}`);
    }
  } catch (error) {
    // Offline: the next alarm tries again
    console.warn("Could not rotate the Google session", error);
  }
}
