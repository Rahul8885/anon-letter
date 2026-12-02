import type { TemplateId } from "@anonletter/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { photo } from "../../lib/images";
import { ROOM_LIST } from "../../lib/moods";
import { rovingIndex } from "../../lib/roving";

/**
 * Photographic stationery samples retain their own materials and palettes. Hover lifts
 * the object and quiets its neighbours; selection draws a check and underlines the name
 * without recoloring the art. The check stays mounted so it can draw in and out.
 *
 * Radiogroup with roving tabindex: arrows move, space or enter selects.
 *
 * With `onCommit` the envelopes become the way in: a tap or Enter marks the choice, lets the
 * check draw for a beat, then commits. Arrows only move focus, so browsing never navigates,
 * and the cards are plain buttons — a radio that leaves the page would mislead a screen reader.
 */
const COMMIT_BEAT = 260;

export function TemplatePicker({
  value,
  onChange,
  onPreview,
  onCommit,
}: {
  value: TemplateId | null;
  onChange: (id: TemplateId) => void;
  onPreview?: (id: TemplateId | null) => void;
  onCommit?: (id: TemplateId) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const commitTimer = useRef<number | null>(null);
  const [committing, setCommitting] = useState<TemplateId | null>(null);
  const commits = Boolean(onCommit);

  useEffect(
    () => () => {
      if (commitTimer.current !== null) window.clearTimeout(commitTimer.current);
    },
    [],
  );

  function commit(index: number, card: HTMLElement) {
    if (!onCommit || commitTimer.current !== null) return;
    const id = ROOM_LIST[index].id;
    // on a swipe row a tap on a half-hidden envelope only brings it forward; a whole one opens
    const list = listRef.current;
    if (list && list.scrollWidth > list.clientWidth) {
      const row = list.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      if (box.left < row.left - 1 || box.right > row.right + 1) {
        select(index, card);
        return;
      }
    }
    select(index, card);
    setCommitting(id);
    commitTimer.current = window.setTimeout(
      () => {
        commitTimer.current = null;
        onCommit(id);
      },
      reduced ? 0 : COMMIT_BEAT,
    );
  }

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const next = rovingIndex(event.key, index, ROOM_LIST.length);
    if (next === null) return;
    event.preventDefault();

    const target = listRef.current?.querySelectorAll<HTMLButtonElement>("[data-stationery]")[next];
    target?.focus();
    if (!commits) select(next, target);
  }

  // On phones the desk is a swipeable row: the chosen letter starts in the middle...
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed once, before first paint
  useLayoutEffect(() => {
    const list = listRef.current;
    const index = ROOM_LIST.findIndex((r) => r.id === value);
    const card = list?.querySelectorAll<HTMLElement>("[data-stationery]")[index];
    if (!list || !card || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2;
  }, []);

  // ...and whichever letter a swipe comes to rest on is the one chosen. A tap's own scroll
  // settles on the card it already chose, so the two never disagree.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let timer = 0;

    function settle() {
      window.clearTimeout(timer);
      if (!list || list.scrollWidth <= list.clientWidth) return;
      const centre = list.scrollLeft + list.clientWidth / 2;
      const cards = Array.from(list.querySelectorAll<HTMLElement>("[data-stationery]"));
      let nearest = 0;
      cards.forEach((card, i) => {
        const distance = (c: HTMLElement) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - centre);
        if (distance(card) < distance(cards[nearest])) nearest = i;
      });
      if (ROOM_LIST[nearest].id !== value) onChange(ROOM_LIST[nearest].id);
    }

    // browsers without `scrollend` settle once the scroll has been quiet for a moment
    function quiet() {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 140);
    }

    const native = "onscrollend" in window;
    const type = native ? "scrollend" : "scroll";
    const handler = native ? settle : quiet;
    list.addEventListener(type, handler, { passive: true });
    return () => {
      list.removeEventListener(type, handler);
      window.clearTimeout(timer);
    };
  }, [value, onChange]);

  /** On phones the desk becomes a swipeable row; the chosen letter slides to the middle. */
  function select(index: number, card?: HTMLElement | null) {
    onChange(ROOM_LIST[index].id);
    const list = listRef.current;
    if (!card || !list || list.scrollWidth <= list.clientWidth) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({
      left: card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2,
      behavior: reduced ? "auto" : "smooth",
    });
  }

  return (
    <div
      ref={listRef}
      className="picker stationery-picker"
      role={commits ? "group" : "radiogroup"}
      aria-label={commits ? "Choose a mood to start writing" : "Letter mood"}
      onPointerLeave={() => onPreview?.(null)}
    >
      {ROOM_LIST.map((r, i) => {
        const selected = value === r.id;
        return (
          <button
            key={r.id}
            type="button"
            // ARIA APG radiogroup with roving tabindex — a native input cannot carry the card's
            // art and hover reveal. In commit mode the cards are plain buttons.
            role={commits ? undefined : "radio"}
            aria-checked={commits ? undefined : selected}
            aria-current={commits && selected ? "true" : undefined}
            aria-label={commits ? `Write in ${r.name}. ${r.useCase}` : undefined}
            tabIndex={selected || (!value && i === 0) ? 0 : -1}
            className={`card ${selected ? "is-selected" : ""} ${committing === r.id ? "is-committing" : ""} ${r.dark ? "is-dark" : ""}`}
            data-stationery={r.id}
            onClick={(e) => (commits ? commit(i, e.currentTarget) : select(i, e.currentTarget))}
            onKeyDown={(e) => onKeyDown(e, i)}
            onPointerEnter={(e) => e.pointerType === "mouse" && onPreview?.(r.id)}
            onFocus={() => onPreview?.(r.id)}
          >
            <img
              className="stationery-sample"
              {...photo(r.id, "(max-width: 760px) 58vw, 300px")}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />

            <span className="card-check" aria-hidden="true">
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4 12l5 5 11-11" pathLength={1} />
              </svg>
            </span>

            <span className="card-meta">
              <span className={`card-name card-name-${r.id}`}>{r.name}</span>
              <span className="card-use">{r.useCase}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
