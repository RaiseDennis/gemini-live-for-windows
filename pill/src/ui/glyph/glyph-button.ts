export const GlyphButtonKind = {
  ROUND: "round",
  // No circle behind it: the pill's own icons sit straight on the glass
  BARE: "bare",
  ACCENT: "accent"
} as const;
export type GlyphButtonKind = (typeof GlyphButtonKind)[keyof typeof GlyphButtonKind];
