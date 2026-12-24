import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

const SYMBOLS: Record<string, string> = {
  shift: "⇧",
  alt: "⌥",
  mod: "⌘",
  ctrl: "⌃",
  enter: "↵",
  left: "←",
  right: "→",
  up: "↑",
  down: "↓",
  esc: "Esc",
  space: "Space",
  plus: "+",
};

/** Renders a shortcut such as "shift+e" as keyboard keys. */
export function Keys({ keys, className }: { keys: string; className?: string }) {
  return (
    <KbdGroup className={className} aria-hidden>
      {keys.split("+").map((k, n) => (
        <Kbd key={n}>{SYMBOLS[k] ?? k.toUpperCase()}</Kbd>
      ))}
    </KbdGroup>
  );
}

/** Spoken form for aria-keyshortcuts. */
export function ariaKeys(keys: string) {
  const map: Record<string, string> = {
    shift: "Shift",
    alt: "Alt",
    mod: "Meta",
    ctrl: "Control",
    enter: "Enter",
    left: "ArrowLeft",
    right: "ArrowRight",
    up: "ArrowUp",
    down: "ArrowDown",
    esc: "Escape",
    space: "Space",
    plus: "+",
  };
  return keys
    .split("+")
    .map((k) => map[k] ?? k.toUpperCase())
    .join("+");
}

type IconButtonProps = ComponentProps<typeof Button> & {
  label: string;
  keys?: string;
  side?: "top" | "bottom" | "left" | "right";
  tip?: ReactNode;
};

/** An icon-only button with a tooltip that names it and shows its shortcut. */
export function IconButton({
  label,
  keys,
  side = "bottom",
  tip,
  children,
  variant = "ghost",
  size = "icon-sm",
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size={size}
          aria-label={label}
          aria-keyshortcuts={keys ? ariaKeys(keys) : undefined}
          className={cn("shrink-0", className)}
          {...rest}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        {tip ?? label}
        {keys && <Keys keys={keys} />}
      </TooltipContent>
    </Tooltip>
  );
}
