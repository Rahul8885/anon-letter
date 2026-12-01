import { bodyFont, headingFont, parseFontKey } from "@anonletter/shared";
import type { CSSProperties } from "react";

/**
 * Props for `.letter-stack`: the writer's heading and body faces as custom properties, plus the
 * data attributes the CSS keys off. Empty when the letter keeps the room's own type, so an
 * untouched letter renders exactly as the room designed it.
 */
export function letterFontProps(fontKey: string | null | undefined): {
  style?: CSSProperties;
  "data-heading-font"?: string;
  "data-body-font"?: string;
} {
  const choice = parseFontKey(fontKey);
  const heading = headingFont(choice?.heading);
  const body = bodyFont(choice?.body);
  if (!heading && !body) return {};

  const style: Record<string, string> = {};
  if (heading) {
    style["--pick-heading"] = heading.stack;
    style["--pick-heading-style"] = heading.style;
    style["--pick-heading-weight"] = String(heading.weight);
    style["--pick-heading-lh"] = String(heading.lineHeight);
    style["--pick-heading-track"] = heading.tracking;
  }
  if (body) {
    style["--pick-body"] = body.stack;
    style["--pick-body-weight"] = String(body.weight);
    if (body.sizeAdjust) style["--pick-body-adjust"] = String(body.sizeAdjust);
    if (body.lineHeight) style["--pick-body-lh"] = String(body.lineHeight);
  }
  return {
    style: style as CSSProperties,
    "data-heading-font": heading?.key,
    "data-body-font": body?.key,
  };
}

/** First family of each picked face, for `document.fonts.load` before a reveal. */
export function pickedFamilies(fontKey: string | null | undefined): string[] {
  const choice = parseFontKey(fontKey);
  return [headingFont(choice?.heading)?.stack, bodyFont(choice?.body)?.stack]
    .map((stack) => stack?.split(",")[0]?.trim())
    .filter((family): family is string => Boolean(family));
}
