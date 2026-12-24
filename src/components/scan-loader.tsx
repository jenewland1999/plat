import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OakmapLogo } from "@/components/brand";
import { PathText } from "@/components/path-text";
import { IconButton } from "@/components/keys";
import { plural } from "@/lib/format";
import type { ScanStatus } from "@/lib/types";
import { cn } from "cn";

function useElapsed(since: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (!since) return "";
  const s = Math.max(0, Math.round((now - since) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

function Counts({ status }: { status?: ScanStatus }) {
  return (
    <span className="tabular-nums">
      {status
        ? `${plural(status.folders, "folder")} · ${plural(status.files, "file")}`
        : "Starting…"}
    </span>
  );
}

/** Full-screen loading state, for when there is no map to show yet. */
export function ScanLoader({
  title,
  root,
  status,
}: {
  title: string;
  root?: string;
  status?: ScanStatus;
}) {
  const elapsed = useElapsed(status?.startedAt);
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center"
      role="status"
    >
      <OakmapLogo growing className="size-20" />
      <div className="space-y-1">
        <p className="text-lg font-semibold">Mapping {title}</p>
        <p className="text-muted-foreground text-sm">
          <Counts status={status} />
          {elapsed && <span className="opacity-70"> · {elapsed}</span>}
        </p>
      </div>
      <div className="bg-muted h-1 w-72 overflow-hidden rounded-full">
        <div className="scan-bar size-full" />
      </div>
      <div className="text-muted-foreground flex h-4 w-96 max-w-full font-mono text-xs">
        <PathText
          path={status?.current ? `${title}/${status.current}` : (root ?? "")}
          className="flex-1"
        />
      </div>
    </div>
  );
}

/** A small card for a scan that runs while another map stays on screen. */
export function ScanCard({
  title,
  status,
  ready,
  onSwitch,
  onDismiss,
}: {
  title: string;
  status?: ScanStatus;
  ready: boolean;
  onSwitch: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      className={cn(
        "bg-popover text-popover-foreground animate-in fade-in slide-in-from-bottom-2 flex w-80 items-center gap-3 rounded-xl border p-3 shadow-lg",
      )}
      aria-live="polite"
    >
      <OakmapLogo growing={!ready} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {ready ? `${title} is ready` : `Mapping ${title}`}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {ready ? "Ready to open" : <Counts status={status} />}
        </p>
      </div>
      {ready ? (
        <Button size="sm" onClick={onSwitch}>
          Switch
        </Button>
      ) : null}
      <IconButton
        label={ready ? "Dismiss" : "Hide. The scan keeps going."}
        side="top"
        onClick={onDismiss}
      >
        <XIcon />
      </IconButton>
    </div>
  );
}
