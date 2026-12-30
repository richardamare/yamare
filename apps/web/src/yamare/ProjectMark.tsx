import { useId } from "react";
import { ProjectMonogram } from "~/components/ProjectMonogram";
import { deriveProjectIdentity } from "~/projectIdentity";

export const BOT_COLORS = ["violet", "coral", "blue", "teal", "ink", "orange"] as const;

// Compact shapes, palette and eyes adapted from krl-gr/upcomputer (MIT).
// See third-party-licenses/upcomputer.txt. The role also differs by silhouette.
const marks = {
  orange: {
    y: 74,
    path: "M39 54C44 31 76 29 86 51C112 49 122 81 104 95Q94 104 81 101C71 118 48 114 42 102C15 107 8 78 24 62Q30 56 39 54Z",
    fill: "#ff8518",
    shade: "#ef6505",
  },
  violet: {
    y: 74,
    path: "M64 36C99 36 107 44 107 75S99 112 64 112S21 104 21 75S29 36 64 36Z",
    fill: "#9b84bb",
    shade: "#8068a4",
  },
  coral: {
    y: 71,
    path: "M53 40Q64 24 76 41L106 89Q117 109 93 110H35Q12 110 23 89Z",
    fill: "#ff806c",
    shade: "#f36358",
  },
  blue: {
    y: 74,
    path: "M107 74A43 40 0 1 1 21 74A43 40 0 1 1 107 74Z",
    fill: "#1687fb",
    shade: "#0870e2",
  },
  teal: {
    y: 73,
    path: "M64 34C72 34 79 48 90 61C103 76 104 88 96 99C83 117 46 117 32 99C19 82 26 65 39 52L54 37Q59 32 64 34Z",
    fill: "#19b4ba",
    shade: "#089aa3",
  },
  ink: {
    y: 79,
    path: "M44 49H84A30 30 0 0 1 84 109H44A30 30 0 0 1 44 49Z",
    fill: "#334976",
    shade: "#24355c",
  },
};

export function BotMark({ color, large }: { color: string; large?: boolean }) {
  const shape = marks[BOT_COLORS.find((name) => name === color) ?? "violet"];
  const id = `bot-${useId().replaceAll(":", "")}`;
  return (
    <svg
      aria-hidden
      className={large ? "size-11 shrink-0" : "size-[18px] shrink-0"}
      viewBox={`10 ${shape.y - 54} 108 108`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".85" y2="1">
          <stop stopColor={shape.fill} />
          <stop offset="1" stopColor={shape.shade} />
        </linearGradient>
      </defs>
      <path d={shape.path} fill={`url(#${id})`} />
      <g fill="var(--color-white)">
        <rect x="49" y="61" width="10" height="24" rx="5" />
        <rect x="70" y="61" width="10" height="24" rx="5" />
      </g>
    </svg>
  );
}

export function ProjectMark({ name, large }: { name: string; large?: boolean }) {
  const identity = deriveProjectIdentity(name);
  return (
    <ProjectMonogram
      text={identity.monogram}
      color={identity.color}
      className={large ? "size-6" : "size-4"}
    />
  );
}
