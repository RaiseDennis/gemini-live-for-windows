// Virtual/loopback "microphones": devices that record desktop or communication audio, not a voice.
// Letting Live open one on the Windows default captures whatever the user is watching and sends it to
// Gemini as their own speech, so we exclude them from auto-pick and from the mic menu (one SSOT list).

/** Case-insensitive substrings that mark a capture device as virtual or loopback rather than a mic. */
export const VIRTUAL_INPUT_PATTERNS = [
  "steam streaming",
  "virtual",
  "loopback",
  "stereo mix",
  "what u hear",
  "cable",
  "voicemeeter",
  "vb-audio",
  "oculus",
  "nvidia"
] as const;

/** Whether a device label names a virtual/loopback input we must keep Live off. */
export function isVirtualInput(label: string) {
  const lower = label.toLowerCase();
  return VIRTUAL_INPUT_PATTERNS.some(pattern => lower.includes(pattern));
}
