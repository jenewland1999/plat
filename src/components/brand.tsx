import { FolderTreeIcon, LoaderIcon } from "lucide-react";
import { cn } from "cn";

/** A plain stand-in mark for loading and empty screens. It spins while work is running. */
export function AppMark({ growing = false, className }: { growing?: boolean; className?: string }) {
  const Icon = growing ? LoaderIcon : FolderTreeIcon;
  return (
    <Icon
      aria-hidden
      strokeWidth={1.5}
      className={cn(
        "text-muted-foreground shrink-0",
        growing && "animate-spin motion-reduce:animate-none",
        className,
      )}
    />
  );
}
