import { useEffect, useRef } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudIcon,
  ExternalLinkIcon,
  FlagIcon,
  FolderSearchIcon,
  GlobeIcon,
  XIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IconButton } from "@/components/keys";
import { PathText } from "@/components/path-text";
import { DateText, FlagHover, SizeText } from "@/components/bits";
import { FileViewer } from "./viewers";
import { FileIcon } from "@/components/file-icon";
import { webUrl } from "@/lib/api";
import type { DateMode, SizeMode } from "@/lib/format";
import { filePath, fileKey, type Model } from "@/lib/model";
import type { Flags, MapConfig } from "@/lib/types";
import { isTyping } from "@/lib/hotkeys";
import { previewKind } from "@/lib/file-types";
import { getSettings, setSettings } from "@/lib/settings";
import { fileManager } from "@/lib/platform";

export interface PreviewState {
  list: number[];
  pos: number;
}

interface Props {
  state: PreviewState | null;
  model: Model;
  config: MapConfig;
  flags: Flags;
  dateMode: DateMode;
  sizeMode: SizeMode;
  onMove: (pos: number) => void;
  onClose: () => void;
  onFlag: (key: string) => void;
  onOpen: (path: string, reveal?: boolean) => void;
}

export function PreviewDialog({
  state,
  model: m,
  config,
  flags,
  dateMode,
  sizeMode,
  onMove,
  onClose,
  onFlag,
  onOpen,
}: Props) {
  const j = state ? state.list[state.pos] : -1;
  const body = useRef<HTMLDivElement>(null);
  const path = j >= 0 ? filePath(m, j) : "";
  const key = j >= 0 ? fileKey(m, j) : "";
  const flag = flags[key];
  const web = j >= 0 ? webUrl(config, path, false) : undefined;
  const count = state?.list.length ?? 0;
  const pos = state?.pos ?? 0;

  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [j]);

  if (!state || j < 0) return <Dialog open={false} />;
  const name = m.fName[j];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1400px,calc(100%-2rem))]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onEscapeKeyDown={(e) => {
          const back = document.querySelector<HTMLButtonElement>("[data-zip-back]");
          if (back) {
            e.preventDefault();
            back.click();
          }
        }}
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
          const t = e.target as HTMLElement;
          if (t.closest("video, audio, [data-office], input[type=range]")) return;
          const k = e.key.toLowerCase();
          const action =
            k === "arrowleft" && pos > 0
              ? () => onMove(pos - 1)
              : k === "arrowright" && pos < count - 1
                ? () => onMove(pos + 1)
                : k === "f" && !e.shiftKey
                  ? () => onFlag(key)
                  : k === "o" && !e.shiftKey
                    ? () => onOpen(path)
                    : k === "r" && !e.shiftKey && previewKind(name) === "markdown"
                      ? () =>
                          setSettings({
                            markdownMode: getSettings().markdownMode === "raw" ? "rendered" : "raw",
                          })
                      : undefined;
          if (action) {
            e.preventDefault();
            action();
          }
        }}
      >
        <header className="flex items-center gap-3 border-b px-4 py-2.5">
          <FileIcon name={name} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <DialogTitle className="truncate text-sm font-semibold">{name}</DialogTitle>
              <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs">
                <SizeText bytes={m.fSize[j]} mode={sizeMode} />
                {m.fMtime[j] > 0 && (
                  <>
                    <span aria-hidden>·</span>
                    <DateText ms={m.fMtime[j]} mode={dateMode} />
                  </>
                )}
                {m.fOnline[j] === 1 && (
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span aria-hidden>·</span>
                    <CloudIcon className="size-3" /> Online only, so previewing downloads it
                  </span>
                )}
              </span>
            </div>
            <DialogDescription asChild>
              <div className="text-muted-foreground flex min-w-0 text-xs">
                <PathText path={`${config.title}/${path}`} className="flex-1 font-mono" />
              </div>
            </DialogDescription>
          </div>
          {count > 1 && (
            <span
              className="text-muted-foreground text-xs whitespace-nowrap tabular-nums"
              aria-live="polite"
            >
              {pos + 1} of {count}
            </span>
          )}
          <div className="flex items-center gap-0.5">
            <IconButton
              label="Previous file"
              keys="left"
              disabled={pos <= 0}
              onClick={() => onMove(pos - 1)}
            >
              <ChevronLeftIcon />
            </IconButton>
            <IconButton
              label="Next file"
              keys="right"
              disabled={pos >= count - 1}
              onClick={() => onMove(pos + 1)}
            >
              <ChevronRightIcon />
            </IconButton>
            <FlagHover flag={flag} hint="Click or press F to edit">
              <IconButton
                label={flag ? "Edit flag" : "Flag this file"}
                keys={flag ? undefined : "f"}
                onClick={() => onFlag(key)}
                className={flag ? "text-amber-600 dark:text-amber-400" : ""}
              >
                <FlagIcon className={flag ? "fill-current" : ""} />
              </IconButton>
            </FlagHover>
            <IconButton label="Open in app" keys="o" onClick={() => onOpen(path)}>
              <ExternalLinkIcon />
            </IconButton>
            <IconButton label={`Show in ${fileManager}`} onClick={() => onOpen(path, true)}>
              <FolderSearchIcon />
            </IconButton>
            {web && (
              <IconButton label="Open in OneDrive" asChild>
                <a href={web} target="_blank" rel="noopener">
                  <GlobeIcon />
                </a>
              </IconButton>
            )}
            <IconButton label="Close preview" keys="esc" onClick={onClose}>
              <XIcon />
            </IconButton>
          </div>
        </header>
        <div ref={body} className="bg-muted/30 min-h-0 flex-1 overflow-hidden">
          <FileViewer
            key={j}
            source={{ from: "file", mapId: config.id, path, name }}
            ctx={{
              dateMode,
              sizeMode,
              openInApp: () => onOpen(path),
              showInFinder: () => onOpen(path, true),
              webUrl: web,
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
