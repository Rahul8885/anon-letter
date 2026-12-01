import { BODY_FONTS, HEADING_FONTS, ROOM_FONT_DEFAULTS, type TemplateId } from "@anonletter/shared";
import { type CSSProperties, useEffect, useId, useRef } from "react";
import { loadRoomFontSheet } from "../../lib/roomFonts";
import { rovingIndex } from "../../lib/roving";

interface Face {
  key: string;
  name: string;
  stack: string;
  style?: string;
  weight: number;
  sizeAdjust?: number;
}

/**
 * The letter's two voices, chosen by sight: each option is set in its own face. The room's pair
 * is the default and reads as chosen; picking it again hands the choice back to the room, so a
 * later mood switch carries its own type along. Any other pick stays through mood switches.
 */
export function FontPicker({
  mood,
  heading,
  body,
  onHeadingChange,
  onBodyChange,
}: {
  mood: TemplateId;
  heading: string | null;
  body: string | null;
  onHeadingChange: (key: string | null) => void;
  onBodyChange: (key: string | null) => void;
}) {
  // specimens are only honest once their faces are in
  useEffect(() => {
    loadRoomFontSheet();
  }, []);

  const defaults = ROOM_FONT_DEFAULTS[mood];

  return (
    <div className="type-switch">
      <FaceGroup
        label="Heading"
        specimen="Aa"
        faces={HEADING_FONTS}
        value={heading}
        roomDefault={defaults.heading}
        onChange={onHeadingChange}
      />
      <FaceGroup
        label="Letter"
        specimen="Dear you,"
        faces={BODY_FONTS}
        value={body}
        roomDefault={defaults.body}
        onChange={onBodyChange}
      />
      <p className="mood-switch-note">Your words stay put. Only the type changes.</p>
    </div>
  );
}

function FaceGroup({
  label,
  specimen,
  faces,
  value,
  roomDefault,
  onChange,
}: {
  label: string;
  specimen: string;
  faces: Face[];
  value: string | null;
  roomDefault: string;
  onChange: (key: string | null) => void;
}) {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = value ?? roomDefault;
  const currentFace = faces.find((face) => face.key === current);

  // the room's own face is stored as "follow the room", never pinned
  function choose(key: string) {
    onChange(key === roomDefault ? null : key);
  }

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const next = rovingIndex(event.key, index, faces.length);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    choose(faces[next].key);
  }

  return (
    <div className="type-group" data-kind={label === "Heading" ? "heading" : "body"}>
      <p className="mood-switch-label">
        <span id={labelId}>{label}</span>
        <span className="mood-switch-name">
          {currentFace?.name}
          {current === roomDefault && (
            <span className="type-room-own"> · the room&rsquo;s own</span>
          )}
        </span>
      </p>
      <div className="type-faces" role="radiogroup" aria-labelledby={labelId}>
        {faces.map((face, index) => {
          const selected = face.key === current;
          return (
            <button
              key={face.key}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              // biome-ignore lint/a11y/useSemanticElements: ARIA APG radiogroup with roving
              // tabindex — a native radio cannot show its own typeface as the label
              role="radio"
              aria-checked={selected}
              aria-label={face.key === roomDefault ? `${face.name}, the room's own` : face.name}
              tabIndex={selected ? 0 : -1}
              className="type-face"
              onClick={() => choose(face.key)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span
                className="type-face-sample"
                aria-hidden="true"
                style={
                  {
                    fontFamily: face.stack,
                    fontStyle: face.style ?? "normal",
                    fontWeight: face.weight,
                    fontSizeAdjust: face.sizeAdjust,
                  } as CSSProperties
                }
              >
                {specimen}
              </span>
              <span className="type-face-name" aria-hidden="true">
                {face.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
