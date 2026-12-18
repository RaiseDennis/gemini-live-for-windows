// Gemini's web client keeps full-duplex Live behind switches the server sets per account, off by
// default: `LiveMultiChannelAudioEnabled` sends the microphone with Gemini's own voice beside it as a
// second channel ("2ch_aec" in place of "mono"), so the server cancels its echo and hears the user
// over it; `ENABLE_WEB_LIVE_AUDIO_PROCESSING` is the audio path that one needs. Each is an injection
// token with a default factory that says no. As each of the page's script chunks lands on its
// namespace, the new names are scanned for these tokens, and each one's factory is swapped for one
// that says yes - before Live first asks, as tokens are only resolved when Live's audio starts.
import type { Installation } from "@/shared/installation";

const NAMESPACE = "default_BardChatUi";
const TOKEN_MARK = "InjectionToken";
const TOKEN_PREFIX = `${TOKEN_MARK} `;
const ENABLED_TOKENS = new Set(["LiveMultiChannelAudioEnabled", "ENABLE_WEB_LIVE_AUDIO_PROCESSING"]);
// Every 50 ms for a minute at most
const SCAN_MILLISECONDS = 50;
const MAX_SCANS = 1200;

type Factory = () => unknown;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// A token's name, or null for anything else on the namespace: a token carries the mark among its
// own values, which keeps String() (and so a function's whole source) off everything else
function tokenName(value: unknown) {
  const isToken = isRecord(value) && Object.values(value).includes(TOKEN_MARK);
  if (!isToken) {
    return null;
  }

  // The token's own toString gives "InjectionToken <name>"
  const describe: unknown = value["toString"];
  const text: unknown = typeof describe === "function" ? describe.call(value) : null;
  if (typeof text !== "string") {
    return null;
  }

  return text.startsWith(TOKEN_PREFIX) ? text.slice(TOKEN_PREFIX.length) : null;
}

// The token's provider (the own object that points back at the token) and its factory's key
function providerOf(token: Record<string, unknown>) {
  for (const provider of Object.values(token)) {
    const isProvider = isRecord(provider) && Object.values(provider).includes(token);
    if (!isProvider) {
      continue;
    }

    const key = Object.keys(provider).find(name => typeof provider[name] === "function");
    if (key !== undefined) {
      return {
        provider,
        key
      };
    }
  }

  return null;
}

// What the factory gives, said yes to: a flag, or (for a token whose value is read by calling it)
// a function that answers yes
function sayYes({ factory, onAsked }: { factory: Factory; onAsked: () => void }) {
  return () => {
    onAsked();
    const original = factory();
    if (typeof original === "function") {
      return () => true;
    }

    return true;
  };
}

/**
 * Switches full-duplex Live on in the page; `report` hears each switch as it is turned, and again
 * when Live first reads it. Lines said before the app listens are lost, so `replay` says them all
 * again.
 */
export function enableFullDuplex({
  installation,
  report
}: {
  installation: Installation;
  report: (text: string) => void;
}) {
  let scanned = 0;
  let scans = 0;
  const said: string[] = [];
  const found = new Set<string>();

  function say(text: string) {
    said.push(text);
    report(text);
  }

  function scan() {
    scans += 1;
    const namespace: unknown = Object.getOwnPropertyDescriptor(window, NAMESPACE)?.value;
    if (!isRecord(namespace)) {
      return;
    }

    const names = Object.keys(namespace);
    for (const name of names.slice(scanned)) {
      const token = namespace[name];
      const tokenLabel = tokenName(token);
      const isWanted = tokenLabel !== null && ENABLED_TOKENS.has(tokenLabel) && isRecord(token);
      const provided = isWanted ? providerOf(token) : null;
      if (!provided || tokenLabel === null) {
        continue;
      }

      const factory = provided.provider[provided.key];
      if (typeof factory !== "function") {
        continue;
      }

      installation.replace({
        target: provided.provider,
        key: provided.key,
        value: sayYes({
          factory() {
            const original: unknown = factory.call(provided.provider);
            return original;
          },
          onAsked: () => say(`${tokenLabel} read by Live`)
        })
      });
      found.add(tokenLabel);
      say(`${tokenLabel} on`);
    }

    scanned = names.length;
  }

  // The page loads its later chunks without script elements, so there is no load event to scan on:
  // the namespace is looked over every few frames until both tokens are found, or the page has had
  // long enough to load them
  const polling = installation.repeat({
    milliseconds: SCAN_MILLISECONDS,
    callback() {
      scan();
      const isDone = found.size === ENABLED_TOKENS.size || scans > MAX_SCANS;
      if (isDone) {
        polling.stop();
      }
    }
  });
  scan();

  return {
    replay() {
      report(`${scans} scans, ${scanned} names, ${found.size} found`);
      for (const text of said) {
        report(text);
      }
    }
  };
}
