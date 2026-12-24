import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ImageUpIcon, LoaderIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { IconNode, MapIcon } from "@/lib/types";

const EMOJI = [
  "📁",
  "🗂️",
  "🗄️",
  "📦",
  "💼",
  "🏢",
  "🏠",
  "💻",
  "🧑‍💻",
  "🛠️",
  "⚙️",
  "🚀",
  "🧪",
  "🔬",
  "🧠",
  "💡",
  "📚",
  "📝",
  "📊",
  "📈",
  "🧾",
  "💰",
  "🏦",
  "🔒",
  "🎨",
  "📷",
  "🎬",
  "🎵",
  "🎮",
  "🎓",
  "✈️",
  "🌍",
  "🌳",
  "🍃",
  "🌱",
  "🧭",
  "🗺️",
  "☁️",
  "⚡",
  "🔥",
  "⭐",
  "❤️",
  "🎁",
  "🧩",
  "📌",
  "🏷️",
  "🐶",
  "🌈",
];

type Icons = Record<string, ComponentType<{ className?: string }>>;
let iconsPromise: Promise<Icons> | undefined;
// The icon index is its own module, so the full set loads only when the picker opens.
const loadIcons = () =>
  (iconsPromise ??= (
    import("lucide-react/dist/esm/icons/index.mjs") as unknown as Promise<Icons>
  ).then((m) => {
    // Aliases point at the same icon. Keep one name for each.
    const out: Icons = {};
    const seen = new Set<unknown>();
    for (const [k, v] of Object.entries(m)) {
      if (seen.has(v) || k.endsWith("Icon") || k.startsWith("Lucide")) continue;
      seen.add(v);
      out[k] = v;
    }
    return out;
  }));

const words = (pascal: string) => pascal.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();

/** Reads the shapes out of a rendered icon, so the map can store and draw it without the library. */
function nodeOf(svg: SVGSVGElement): IconNode {
  return [...svg.children].map((el) => {
    const attrs: Record<string, string> = {};
    for (const a of el.attributes)
      if (a.name !== "class" && a.name !== "key") attrs[a.name] = a.value;
    return [el.tagName.toLowerCase(), attrs];
  });
}

function LucideGrid({ onPick }: { onPick: (icon: MapIcon) => void }) {
  const [icons, setIcons] = useState<Icons | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    void loadIcons().then(setIcons);
  }, []);
  const names = useMemo(() => {
    if (!icons) return [];
    const all = Object.keys(icons);
    const t = q.trim().toLowerCase();
    const hits = t
      ? all.filter((n) => words(n).includes(t) || n.toLowerCase().includes(t.replace(/\s+/g, "")))
      : all;
    return hits.slice(0, 160);
  }, [icons, q]);
  return (
    <div className="space-y-2">
      <label className="relative block">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search 1,500+ icons"
          aria-label="Search icons"
          className="pl-8"
        />
      </label>
      <div className="grid h-56 grid-cols-8 content-start gap-1 overflow-y-auto pr-1">
        {!icons && (
          <p className="text-muted-foreground col-span-8 flex items-center justify-center gap-2 py-10 text-sm">
            <LoaderIcon className="size-4 animate-spin" /> Loading icons…
          </p>
        )}
        {icons && !names.length && (
          <p className="text-muted-foreground col-span-8 py-10 text-center text-sm">
            No icons match.
          </p>
        )}
        {icons &&
          names.map((n) => {
            const Icon = icons[n];
            return (
              <button
                key={n}
                type="button"
                aria-label={words(n)}
                className="hover:bg-muted focus-visible:ring-ring/50 flex aspect-square items-center justify-center rounded-md outline-none focus-visible:ring-2"
                onClick={(e) => {
                  const svg = e.currentTarget.querySelector("svg");
                  if (svg) onPick({ kind: "lucide", name: n, node: nodeOf(svg) });
                }}
              >
                <Icon className="size-4.5" />
              </button>
            );
          })}
      </div>
    </div>
  );
}

interface Props {
  onPick: (icon: MapIcon | null) => void;
  onUpload: (file: File) => void;
  busy?: boolean;
}

/** Choose an emoji, an icon or an image for a map. */
export function IconPicker({ onPick, onUpload, busy }: Props) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Tabs defaultValue="emoji" className="w-80">
      <TabsList className="w-full">
        <TabsTrigger value="emoji">Emoji</TabsTrigger>
        <TabsTrigger value="icons">Icons</TabsTrigger>
        <TabsTrigger value="image">Image</TabsTrigger>
      </TabsList>
      <TabsContent value="emoji" className="space-y-2">
        <div className="grid grid-cols-8 gap-1">
          {EMOJI.map((e) => (
            <button
              key={e}
              type="button"
              aria-label={`Use ${e}`}
              className="hover:bg-muted focus-visible:ring-ring/50 flex aspect-square items-center justify-center rounded-md text-xl outline-none focus-visible:ring-2"
              onClick={() => onPick({ kind: "emoji", value: e })}
            >
              {e}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            const v = [...new Intl.Segmenter().segment(typed.trim())][0]?.segment;
            if (v) onPick({ kind: "emoji", value: v });
          }}
        >
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Or type any emoji"
            aria-label="Any emoji"
          />
          <Button type="submit" variant="outline" disabled={!typed.trim()}>
            Use
          </Button>
        </form>
        <p className="text-muted-foreground text-xs">
          Press <Kbd>⌃</Kbd>
          <Kbd>⌘</Kbd>
          <Kbd>Space</Kbd> to open the emoji keyboard.
        </p>
      </TabsContent>
      <TabsContent value="icons">
        <LucideGrid onPick={onPick} />
      </TabsContent>
      <TabsContent value="image" className="space-y-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 2 * 1024 * 1024) return setError("Choose an image under 2 MB.");
            setError("");
            onUpload(f);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="hover:bg-muted/60 focus-visible:ring-ring/50 flex h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm outline-none focus-visible:ring-2 disabled:opacity-60"
        >
          {busy ? (
            <LoaderIcon className="size-5 animate-spin" />
          ) : (
            <ImageUpIcon className="text-muted-foreground size-6" />
          )}
          <span className="font-medium">Choose an image</span>
          <span className="text-muted-foreground text-xs">
            PNG, JPEG, WebP or GIF, up to 2 MB. Square works best.
          </span>
        </button>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
      </TabsContent>
      <div className="mt-1 border-t pt-2">
        <Button variant="ghost" size="sm" className="w-full" onClick={() => onPick(null)}>
          Use the default icon
        </Button>
      </div>
    </Tabs>
  );
}
