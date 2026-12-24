// A firm's own look on the documents it sends. It picks one colour and a logo;
// everything else is worked out here, so a pale or garish colour still gives a
// document people can read.

/** Six hex digits, no "#", which is how the Word library wants them. */
type Hex = string;

export interface Logo {
  png: Uint8Array;
  width: number;
  height: number;
}

export interface DocTheme {
  /** Cover panel and table headers. */
  panel: Hex;
  onPanel: Hex;
  onPanelSoft: Hex;
  /** The small line above the title on the cover. */
  kicker: Hex;
  /** Numbers, bullets and quote bars, on white. */
  accent: Hex;
  logo: Logo | null;
}

export const INK: Hex = "16243A";
const WHITE: Hex = "FFFFFF";
/** The least contrast that WCAG AA allows for body text. */
const READABLE = 4.5;

const DEFAULT_THEME: DocTheme = {
  panel: INK,
  onPanel: WHITE,
  onPanelSoft: "D5DBE5",
  kicker: "F0A58C",
  accent: "B4472A", // clay roof tile
  logo: null,
};

function channels(hex: Hex): number[] {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function toHex(rgb: number[]): Hex {
  return rgb
    .map((c) => Math.round(c).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function mix(a: Hex, b: Hex, shareOfB: number): Hex {
  const [from, to] = [channels(a), channels(b)];
  return toHex(from.map((c, i) => c + (to[i] - c) * shareOfB));
}

function luminance(hex: Hex): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Hex, b: Hex): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function brandTheme(
  colour: string | null | undefined,
  logo: Logo | null = null,
): DocTheme {
  if (!colour) return { ...DEFAULT_THEME, logo };
  const brand = colour.replace("#", "").toUpperCase();
  // A near-white panel would vanish into the page.
  const panel = contrast(brand, WHITE) < 1.3 ? INK : brand;
  const onPanel =
    contrast(WHITE, panel) >= READABLE ||
    contrast(WHITE, panel) > contrast(INK, panel)
      ? WHITE
      : INK;
  let accent = panel;
  while (contrast(accent, WHITE) < READABLE)
    accent = mix(accent, "000000", 0.1);
  const soft = mix(onPanel, panel, 0.15);
  const onPanelSoft = contrast(soft, panel) >= READABLE ? soft : onPanel;
  return { panel, onPanel, onPanelSoft, kicker: onPanelSoft, accent, logo };
}

/** Reads the size from a PNG's header. Null when the bytes aren't a PNG. */
export function readPng(png: Uint8Array): Logo | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.length < 24 || signature.some((b, i) => png[i] !== b)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  return width > 0 && height > 0 ? { png, width, height } : null;
}

/** The largest size that fits the box without stretching the logo. */
export function fitLogo(
  logo: Pick<Logo, "width" | "height">,
  maxWidth: number,
  maxHeight: number,
) {
  const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
  return {
    width: Math.max(1, Math.round(logo.width * scale)),
    height: Math.max(1, Math.round(logo.height * scale)),
  };
}

/**
 * The strongest colour in a logo, to suggest as the brand colour. Takes canvas
 * pixels (RGBA). Null when the logo is black, white or grey.
 */
export function dominantColour(rgba: Uint8ClampedArray): string | null {
  const groups = new Map<number, { weight: number; sum: number[] }>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const rgb = [rgba[i], rgba[i + 1], rgba[i + 2]];
    const [max, min] = [Math.max(...rgb), Math.min(...rgb)];
    const spread = max - min;
    if (spread < 40) continue;
    const [r, g, b] = rgb;
    const hue =
      max === r
        ? ((g - b) / spread + 6) % 6
        : max === g
          ? (b - r) / spread + 2
          : (r - g) / spread + 4;
    const key = Math.round(hue * 2) % 12;
    const group = groups.get(key) ?? { weight: 0, sum: [0, 0, 0] };
    group.weight += spread;
    group.sum = group.sum.map((s, c) => s + rgb[c] * spread);
    groups.set(key, group);
  }
  const top = [...groups.values()].sort((a, b) => b.weight - a.weight)[0];
  if (!top) return null;
  return `#${toHex(top.sum.map((s) => s / top.weight)).toLowerCase()}`;
}
