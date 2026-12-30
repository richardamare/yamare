import { ProjectMonogram } from "~/components/ProjectMonogram";
import { deriveProjectIdentity } from "~/projectIdentity";

export const BOT_COLORS = ["violet", "coral", "blue", "teal", "ink", "orange"] as const;
const colors = {
  orange: "#eb7516",
  violet: "#9273ba",
  coral: "#e56758",
  blue: "#237edc",
  teal: "#079e9d",
  ink: "#384770",
};

export function BotMark({ color }: { color: string }) {
  const fill = colors[BOT_COLORS.find((name) => name === color) ?? "violet"];
  return (
    <svg aria-hidden className="size-[18px] shrink-0" viewBox="0 0 24 24">
      <path
        d="M4 10Q5 3 12 3T20 10Q24 10 24 15T19 20Q16 22 12 22T5 20Q0 20 0 15T4 10"
        fill={fill}
      />
      <path
        d="M9.5 10.5v4m5-4v4"
        stroke="var(--color-white)"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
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
