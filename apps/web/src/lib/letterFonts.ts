import {
  type BodyFont,
  type HeadingFont,
  bodyFont,
  headingFont,
  parseFontKey,
} from "@anonletter/shared";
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

  const style = faceVars("pick", heading, body);
  return {
    style,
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

/**
 * A face pair as custom properties under one prefix (`--<prefix>-heading`, `--<prefix>-body`…),
 * shared by the letter and the writing sheet so the two can never drift apart.
 */
export function faceVars(prefix: string, heading?: HeadingFont, body?: BodyFont): CSSProperties {
  const vars: Record<string, string> = {};
  if (heading) {
    vars[`--${prefix}-heading`] = heading.stack;
    vars[`--${prefix}-heading-style`] = heading.style;
    vars[`--${prefix}-heading-weight`] = String(heading.weight);
    vars[`--${prefix}-heading-lh`] = String(heading.lineHeight);
    vars[`--${prefix}-heading-track`] = heading.tracking;
  }
  if (body) {
    vars[`--${prefix}-body`] = body.stack;
    vars[`--${prefix}-body-weight`] = String(body.weight);
    if (body.sizeAdjust) vars[`--${prefix}-body-adjust`] = String(body.sizeAdjust);
    if (body.lineHeight) vars[`--${prefix}-body-lh`] = String(body.lineHeight);
  }
  return vars as CSSProperties;
}
