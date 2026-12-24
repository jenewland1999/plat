import { createElement } from "react";
import { FolderTreeIcon } from "lucide-react";
import { urls } from "@/lib/api";
import type { MapIcon as Icon } from "@/lib/types";
import { cn } from "cn";

/** Shows a map's icon: an emoji, an uploaded image or a drawn icon. Maps without one get a folder tree. */
export function MapIcon({
  mapId,
  icon,
  className,
}: {
  mapId: string;
  icon?: Icon;
  className?: string;
}) {
  const box = cn("inline-flex size-4 shrink-0 items-center justify-center", className);
  if (icon?.kind === "emoji")
    return (
      <span aria-hidden className={cn(box, "text-sm leading-none")}>
        {icon.value}
      </span>
    );
  if (icon?.kind === "image")
    return (
      <img
        alt=""
        src={urls.icon(mapId, icon.v)}
        className={cn(box, "rounded-[3px] object-cover")}
      />
    );
  if (icon?.kind === "lucide")
    return (
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={box}
      >
        {icon.node.map(([tag, attrs], n) => createElement(tag, { key: n, ...attrs }))}
      </svg>
    );
  return <FolderTreeIcon aria-hidden className={box} />;
}
