import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUpIcon,
  CloudIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  EyeIcon,
  FlagIcon,
  FolderSearchIcon,
  GlobeIcon,
  CopyIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { IconButton } from "@/components/keys";
import { DateText, FlagHover, NewChip, SectionHeading, SizeText } from "@/components/bits";
import { FileIcon } from "@/components/file-icon";
import { webUrl } from "@/lib/api";
import type { DateMode, SizeMode } from "@/lib/format";
import { extOf, fileKey, filePath, type Model } from "@/lib/model";
import type { Flags, MapConfig, NewItems } from "@/lib/types";
import { setSettings, useSettings } from "@/lib/settings";
import { cn } from "cn";

export type SortKey = "name" | "size" | "date" | "type";

interface Props {
  model: Model;
  config: MapConfig;
  folder: number;
  fileHit?: number;
  flags: Flags;
  newItems: NewItems;
  onSeen: (key: string) => void;
  selection: Set<string>;
  dateMode: DateMode;
  sizeMode: SizeMode;
  onToggle: (keys: string[], on: boolean) => void;
  onPreview: (j: number, list: number[]) => void;
  onFlag: (key: string) => void;
  onOpen: (path: string, reveal?: boolean) => void;
  onCopy: (text: string, what: string) => void;
}

const PAGE = 100;

export function FileList({
  model: m,
  config,
  folder,
  fileHit,
  flags,
  newItems,
  onSeen,
  selection,
  dateMode,
  sizeMode,
  onToggle,
  onPreview,
  onFlag,
  onOpen,
  onCopy,
}: Props) {
  const { filesOpen } = useSettings();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<SortKey>("name");
  const [showAll, setShowAll] = useState(false);
  const lastKey = useRef<string | null>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const all = m.fileIdx[folder];

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const fl = all.filter((j) => !q || m.fNameL[j].includes(q));
    const byName = (a: number, b: number) =>
      m.fNameL[a].localeCompare(m.fNameL[b], "en-GB", { numeric: true });
    const cmp: Record<SortKey, (a: number, b: number) => number> = {
      name: byName,
      size: (a, b) => m.fSize[b] - m.fSize[a] || byName(a, b),
      date: (a, b) => m.fMtime[b] - m.fMtime[a] || byName(a, b),
      type: (a, b) => extOf(m.fName[a]).localeCompare(extOf(m.fName[b])) || byName(a, b),
    };
    return fl.sort(cmp[sort]);
  }, [all, filter, sort, m]);

  const keys = useMemo(() => list.map((j) => fileKey(m, j)), [list, m]);
  const hitPos = fileHit === undefined ? -1 : list.indexOf(fileHit);
  const expanded = showAll || hitPos >= PAGE;
  const shown = expanded ? list : list.slice(0, PAGE);
  const picked = keys.filter((k) => selection.has(k)).length;

  useEffect(() => {
    hitRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [fileHit]);

  if (!all.length) return null;

  const click = (key: string, shift: boolean) => {
    const on = !selection.has(key);
    if (shift && lastKey.current) {
      const a = keys.indexOf(lastKey.current);
      const b = keys.indexOf(key);
      if (a >= 0 && b >= 0) {
        onToggle(keys.slice(Math.min(a, b), Math.max(a, b) + 1), on);
        lastKey.current = key;
        return;
      }
    }
    onToggle([key], on);
    lastKey.current = key;
  };

  return (
    <section aria-labelledby="files-heading" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <SectionHeading
          id="files-heading"
          controls="files-body"
          open={filesOpen}
          onOpenChange={(o) => setSettings({ filesOpen: o })}
        >
          Files in this folder{" "}
          <span className="text-muted-foreground font-normal">
            ({all.length.toLocaleString("en-GB")})
          </span>
        </SectionHeading>
        <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-xs">
          <Checkbox
            checked={picked && picked === keys.length ? true : picked ? "indeterminate" : false}
            onCheckedChange={(c) => onToggle(keys, c === true)}
            aria-label="Select all files shown"
          />
          Select all
        </label>
      </div>
      {/* Hidden rather than removed, so the filter and sort survive a collapse. */}
      <div id="files-body" className={filesOpen ? "contents" : "hidden"}>
        {all.length > 8 && (
          <div className="flex gap-1.5">
            <Input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter these files"
              aria-label="Filter files in this folder"
              className="h-7 text-xs"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton label="Sort files" variant="outline" size="icon-sm" className="size-7">
                  <ArrowDownUpIcon />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                  <DropdownMenuRadioItem value="name">Name</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="size">Size, largest first</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="date">Modified, newest first</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="type">Type</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
        <div className="flex flex-col" role="list">
          {shown.map((j, n) => {
            const key = keys[n];
            const flag = flags[key];
            const fresh = newItems[key];
            const path = filePath(m, j);
            const web = webUrl(config, path, false);
            const sel = selection.has(key);
            return (
              <div
                key={j}
                role="listitem"
                ref={j === fileHit ? hitRef : undefined}
                className={cn(
                  "group/row grid grid-cols-[auto_auto_1fr_auto] items-center gap-2 rounded-md px-1.5 py-1.5",
                  sel
                    ? "bg-primary/8"
                    : flag
                      ? "bg-amber-500/8 hover:bg-amber-500/12 ring-1 ring-amber-500/20 ring-inset"
                      : fresh
                        ? "bg-sky-500/8 hover:bg-sky-500/12 ring-1 ring-sky-500/25 ring-inset"
                        : "hover:bg-muted/60",
                  j === fileHit && "ring-primary/60 ring-2",
                )}
              >
                <Checkbox
                  checked={sel}
                  onClick={(e) => (e.preventDefault(), click(key, e.shiftKey))}
                  aria-label={`Select ${m.fName[j]}`}
                />
                <FileIcon name={m.fName[j]} />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPreview(j, list)}
                      className="block min-w-0 truncate text-left text-sm hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {m.fName[j]}
                    </button>
                    {fresh && <NewChip item={fresh} name={m.fName[j]} onSeen={() => onSeen(key)} />}
                  </div>
                  <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <SizeText bytes={m.fSize[j]} mode={sizeMode} />
                    {m.fMtime[j] > 0 && (
                      <>
                        <span aria-hidden>·</span>
                        <DateText ms={m.fMtime[j]} mode={dateMode} />
                      </>
                    )}
                    {m.fOnline[j] === 1 && (
                      <CloudIcon className="size-3" aria-label="Online only" />
                    )}
                  </div>
                </div>
                <div className="flex items-center">
                  <IconButton
                    label="Preview"
                    side="top"
                    onClick={() => onPreview(j, list)}
                    className="opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100"
                  >
                    <EyeIcon />
                  </IconButton>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton
                        label="Open and copy"
                        side="top"
                        className="opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
                      >
                        <EllipsisIcon />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onOpen(path)}>
                        <ExternalLinkIcon /> Open in app
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onOpen(path, true)}>
                        <FolderSearchIcon /> Show in Finder
                      </DropdownMenuItem>
                      {web && (
                        <DropdownMenuItem asChild>
                          <a href={web} target="_blank" rel="noopener">
                            <GlobeIcon /> Open in OneDrive
                          </a>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => onCopy(`${config.root}/${path}`, "Path")}>
                        <CopyIcon /> Copy path
                      </DropdownMenuItem>
                      {web && (
                        <DropdownMenuItem onSelect={() => onCopy(web, "Link")}>
                          <CopyIcon /> Copy OneDrive link
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {flag ? (
                    <FlagHover flag={flag}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit flag on ${m.fName[j]}`}
                        onClick={() => onFlag(key)}
                        className="relative text-amber-600 dark:text-amber-400"
                      >
                        <FlagIcon className="fill-current" />
                        {flag.tags.length > 1 && (
                          <span className="absolute -top-0.5 -right-0.5 rounded-full bg-amber-500 px-1 text-[9px] leading-3.5 font-bold text-white">
                            {flag.tags.length}
                          </span>
                        )}
                      </Button>
                    </FlagHover>
                  ) : (
                    <IconButton
                      label="Flag this file"
                      side="top"
                      onClick={() => onFlag(key)}
                      className="opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100"
                    >
                      <FlagIcon />
                    </IconButton>
                  )}
                </div>
              </div>
            );
          })}
          {!list.length && <p className="text-muted-foreground p-3 text-sm">No files match.</p>}
        </div>
        {list.length > PAGE && hitPos < PAGE && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={showAll}
            onClick={() => setShowAll((s) => !s)}
            className="self-start"
          >
            {showAll
              ? `Show the first ${PAGE}`
              : `Show all ${list.length.toLocaleString("en-GB")} files`}
          </Button>
        )}
      </div>
    </section>
  );
}
