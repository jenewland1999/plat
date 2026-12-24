import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { SearchIcon } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { FileIcon } from "@/components/file-icon";
import { PathText } from "@/components/path-text";
import { formatSize, plural, type SizeMode } from "@/lib/format";
import type { Model } from "@/lib/model";
import { cn } from "cn";

const LIMIT = 150;

function Highlight({ text, q }: { text: string; q: string }) {
  const k = text.toLowerCase().indexOf(q);
  if (k < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, k)}
      <mark className="rounded-sm bg-amber-300/60 text-inherit dark:bg-amber-500/40">
        {text.slice(k, k + q.length)}
      </mark>
      {text.slice(k + q.length)}
    </>
  );
}

interface Props {
  model: Model;
  title: string;
  sizeMode: SizeMode;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (folder: number, file?: number) => void;
}

export function Search({ model: m, title, sizeMode, inputRef, onPick }: Props) {
  const [value, setValue] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const nameL = useMemo(() => m.name.map((n) => n.toLowerCase()), [m]);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(value.trim().toLowerCase()), 100);
    return () => window.clearTimeout(t);
  }, [value]);

  const results = useMemo(() => {
    if (!q) return null;
    const folders: number[] = [];
    const files: number[] = [];
    let nf = 0;
    let nfi = 0;
    for (let i = 1; i < m.N; i++)
      if (!m.isGroup[i] && nameL[i].includes(q)) {
        nf++;
        if (folders.length < LIMIT) folders.push(i);
      }
    for (let j = 0; j < m.fName.length; j++)
      if (m.fFolder[j] >= 0 && m.fNameL[j].includes(q)) {
        nfi++;
        if (folders.length + files.length < LIMIT) files.push(j);
      }
    return { folders, files, nf, nfi };
  }, [q, m, nameL]);

  const pick = (folder: number, file?: number) => {
    setOpen(false);
    inputRef.current?.blur();
    onPick(folder, file);
  };

  const items = () =>
    Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? []);
  const show = open && !!results;

  return (
    <div
      className="relative w-full max-w-md"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls="search-results"
        aria-autocomplete="list"
        aria-keyshortcuts="/"
        placeholder="Search folders and files"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => (setValue(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => items()[0]?.focus());
          } else if (e.key === "Enter") {
            items()[0]?.click();
          } else if (e.key === "Escape") {
            e.stopPropagation();
            e.preventDefault();
            if (show) setOpen(false);
            else if (value) setValue("");
            else e.currentTarget.blur();
          }
        }}
        className="border-input bg-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/40 h-8 w-full rounded-md border pr-9 pl-8 text-sm outline-none focus-visible:ring-3 [&::-webkit-search-cancel-button]:hidden dark:bg-input/30"
      />
      <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">/</Kbd>
      {show && (
        <div
          id="search-results"
          ref={listRef}
          role="listbox"
          aria-label="Search results"
          className="bg-popover text-popover-foreground absolute top-full right-0 left-0 z-40 mt-1.5 max-h-[32rem] overflow-auto rounded-lg border p-1 shadow-lg"
          onKeyDown={(e) => {
            const list = items();
            const n = list.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              list[Math.min(n + 1, list.length - 1)]?.focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              if (n <= 0) inputRef.current?.focus();
              else list[n - 1].focus();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              inputRef.current?.focus();
            }
          }}
        >
          <div className="text-muted-foreground px-2 py-1.5 text-xs" role="status">
            {plural(results.nf, "folder")} and {plural(results.nfi, "file")} match
            {results.nf + results.nfi > LIMIT && ` (showing the first ${LIMIT})`}
          </div>
          {!results.nf && !results.nfi && (
            <div className="text-muted-foreground px-2 py-3 text-sm">
              No matches. Try a shorter or different word.
            </div>
          )}
          {results.folders.map((i) => (
            <Row
              key={`d${i}`}
              icon={<FileIcon name={m.name[i]} folder />}
              onClick={() => pick(i)}
              name={<Highlight text={m.name[i]} q={q} />}
              path={`${title}/${m.path[i]}`}
            />
          ))}
          {results.files.map((j) => (
            <Row
              key={`f${j}`}
              icon={<FileIcon name={m.fName[j]} />}
              onClick={() => pick(m.fFolder[j], j)}
              name={<Highlight text={m.fName[j]} q={q} />}
              extra={formatSize(m.fSize[j], sizeMode)}
              path={`${title}/${m.path[m.fFolder[j]]}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Row({
  icon,
  name,
  path,
  extra,
  onClick,
}: {
  icon: React.ReactNode;
  name: React.ReactNode;
  path: string;
  extra?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={false}
      onClick={onClick}
      className={cn(
        "hover:bg-accent focus-visible:bg-accent grid w-full grid-cols-[auto_1fr] items-center gap-x-3 rounded-md px-2 py-1.5 text-left text-sm outline-none",
      )}
    >
      <span className="row-span-2">{icon}</span>
      <span className="min-w-0 truncate">
        {name}
        {extra && <span className="text-muted-foreground ml-1.5 text-xs">{extra}</span>}
      </span>
      <PathText path={path} className="text-muted-foreground font-mono text-xs" />
    </button>
  );
}
