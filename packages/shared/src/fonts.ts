import type { TemplateId } from "./types";

/**
 * Letter typefaces the writer may choose. Each room has its own pair (ROOM_FONT_DEFAULTS); a
 * pick overrides one side and survives mood switches. Keys are stored in `font_key` as
 * "<heading>.<body>", with "-" for "the room's own" — e.g. "-.rahul-script".
 */
export interface HeadingFont {
  key: string;
  name: string;
  stack: string;
  /** Tuned per face, so a display face looks set rather than substituted. */
  style: "normal" | "italic";
  weight: number;
  lineHeight: number;
  tracking: string;
}

export interface BodyFont {
  key: string;
  name: string;
  stack: string;
  weight: number;
  /** Matches x-heights so a handwritten or monospace body reads at the room's size. */
  sizeAdjust?: number;
  lineHeight?: number;
}

export const HEADING_FONTS: HeadingFont[] = [
  {
    key: "playfair",
    name: "Playfair Display",
    stack: '"Playfair Display", Georgia, serif',
    style: "italic",
    weight: 400,
    lineHeight: 1.14,
    tracking: "-0.01em",
  },
  {
    key: "cormorant",
    name: "Cormorant",
    stack: '"Cormorant Garamond", Georgia, serif',
    style: "italic",
    weight: 400,
    lineHeight: 1.12,
    tracking: "-0.01em",
  },
  {
    key: "georgia",
    name: "Georgia",
    stack: 'Georgia, "Times New Roman", serif',
    style: "italic",
    weight: 400,
    lineHeight: 1.15,
    tracking: "-0.01em",
  },
  {
    key: "bricolage",
    name: "Bricolage",
    stack: '"Bricolage Grotesque", Archivo, system-ui, sans-serif',
    style: "normal",
    weight: 800,
    lineHeight: 0.98,
    tracking: "-0.025em",
  },
  {
    key: "courier-prime",
    name: "Courier Prime",
    stack: '"Courier Prime", "Courier New", monospace',
    style: "normal",
    weight: 400,
    lineHeight: 1.2,
    tracking: "-0.01em",
  },
];

export const BODY_FONTS: BodyFont[] = [
  { key: "lato", name: "Lato", stack: '"Lato", system-ui, sans-serif', weight: 400 },
  { key: "dm-sans", name: "DM Sans", stack: '"DM Sans", system-ui, sans-serif', weight: 400 },
  { key: "inter", name: "Inter", stack: '"Inter", system-ui, sans-serif', weight: 400 },
  { key: "archivo", name: "Archivo", stack: '"Archivo", system-ui, sans-serif', weight: 400 },
  { key: "georgia", name: "Georgia", stack: 'Georgia, "Times New Roman", serif', weight: 400 },
  {
    key: "courier-prime",
    name: "Courier Prime",
    stack: '"Courier Prime", "Courier New", monospace',
    weight: 400,
    lineHeight: 1.95,
  },
  {
    key: "rahul-script",
    name: "Handwritten Script",
    stack: '"Rahul Script", "Segoe Script", cursive',
    weight: 400,
    sizeAdjust: 0.55,
    lineHeight: 1.85,
  },
];

/** What each room sets on its own. Mirrors the room tokens and letter rules in the web CSS. */
export const ROOM_FONT_DEFAULTS: Record<TemplateId, { heading: string; body: string }> = {
  "soft-bloom": { heading: "playfair", body: "lato" },
  "old-letter": { heading: "georgia", body: "courier-prime" },
  "night-thought": { heading: "cormorant", body: "dm-sans" },
  "quiet-garden": { heading: "playfair", body: "inter" },
  "confetti-love": { heading: "bricolage", body: "archivo" },
};

export const headingFont = (key: string | null | undefined) =>
  HEADING_FONTS.find((font) => font.key === key);
export const bodyFont = (key: string | null | undefined) =>
  BODY_FONTS.find((font) => font.key === key);

export interface FontChoice {
  heading: string | null;
  body: string | null;
}

/** Null for anything malformed or unknown, so a bad key can never reach a style attribute. */
export function parseFontKey(value: string | null | undefined): FontChoice | null {
  if (!value) return { heading: null, body: null };
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [h, b] = parts;
  const heading = h === "-" ? null : h;
  const body = b === "-" ? null : b;
  if (heading && !headingFont(heading)) return null;
  if (body && !bodyFont(body)) return null;
  return { heading, body };
}

/** Undefined when both sides follow the room, so untouched letters store nothing. */
export function formatFontKey(heading: string | null, body: string | null): string | undefined {
  if (!heading && !body) return undefined;
  return `${heading ?? "-"}.${body ?? "-"}`;
}
