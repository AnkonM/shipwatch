export type IconName =
  | "check"
  | "clock"
  | "alert"
  | "circle-dashed"
  | "circle-x"
  | "question"
  | "arrow-up"
  | "arrow-right"
  | "chevron-down"
  | "refresh"
  | "undo"
  | "offline"
  | "inbox";

// Inline SVG on a 24px grid, so the UI ships no icon package, font or CDN asset. Paths are
// stroked with currentColor, which lets the surrounding tone colour the icon.
const PATHS: Record<IconName, string> = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  alert:
    "M12 9v4m0 3.5h.01M10.3 4.2L2.8 17.4A2 2 0 004.5 20.4h15a2 2 0 001.7-3L13.7 4.2a2 2 0 00-3.4 0z",
  "circle-dashed":
    "M12 3a9 9 0 013.5.7M20.3 8.5A9 9 0 0121 12M20.3 15.5a9 9 0 01-2.4 3.3M14 20.7a9 9 0 01-4 0M6.1 18.8a9 9 0 01-2.4-3.3M3 12a9 9 0 01.7-3.5M6.1 5.2A9 9 0 018.5 3.7",
  "circle-x": "M15 9l-6 6m0-6l6 6M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  question:
    "M9.1 9a3 3 0 115.8 1c-.6 1.3-2.9 1.7-2.9 3.2M12 17h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  "arrow-up": "M12 19V5m-6 6l6-6 6 6",
  "arrow-right": "M5 12h14m-6-6l6 6-6 6",
  "chevron-down": "M6 9l6 6 6-6",
  refresh: "M20 11a8 8 0 00-14.5-3.5L4 9m0-5v5h5M4 13a8 8 0 0014.5 3.5L20 15m0 5v-5h-5",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  offline:
    "M3 3l18 18M8.5 16.4a5 5 0 017-.1M5 12.9a10 10 0 015-2.8M19 12.9a10 10 0 00-4-2.5M12 20h.01M2 8.8a15 15 0 015-2.9",
  inbox:
    "M4 13l2.5-7.5A2 2 0 018.4 4h7.2a2 2 0 011.9 1.5L20 13M4 13v5a2 2 0 002 2h12a2 2 0 002-2v-5M4 13h4l1 2h6l1-2h4",
};

/** Decorative: the words next to an icon carry the meaning, so it is hidden from screen readers. */
export function Icon({ name, small }: { name: IconName; small?: boolean }) {
  return (
    <svg
      className={small ? "sw-icon sw-icon--sm" : "sw-icon"}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-icon={name}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The ship-and-wake brand mark, drawn from the same stroke vocabulary as the icons. */
export function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--primary)" />
      <path
        d="M8 19l8-10 8 10M10.5 23h11"
        fill="none"
        stroke="#fff"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
