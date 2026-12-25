const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  chevron: "M7 10l5 5 5-5",
  close: "M7 7l10 10M17 7L7 17",
  document: "M7 3.5h7l4 4v13H7zM10 12h5M10 16h5",
  flame: "M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.7 2C11.5 9 10.5 6 12 3z",
  guest: "M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6",
  next: "M6 5.5l9 6.5-9 6.5zM18.5 5.5v13",
  panel: "M4 5h11v8H9l-3 3v-3H4zM18 9h2v8h-2v3l-3-3h-4",
  pause: "M9 5.5v13M15 5.5v13",
  people:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.3a6.5 6.5 0 0 1 3.5 5.7",
  play: "M8 5.5l10 6.5-10 6.5z",
  plus: "M12 5.5v13M5.5 12h13",
  present: "M4 4.5h16M5.5 4.5V15h13V4.5M12 15v5M9 20h6M9.5 11.5l2-2 1.5 1.5 2.5-3",
  sliders: "M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4",
  trash: "M5 7.5h14M10 7.5v-3h4v3M7 7.5l.8 12h8.4l.8-12M10.5 11v5M13.5 11v5",
  star: "M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z",
} as const;

type IconName = keyof typeof PATHS;

export function Icon({
  name,
  filled,
  size = 20,
}: {
  name: IconName;
  filled?: boolean;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
