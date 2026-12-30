import { useState, type ReactNode } from "react";
import { CheckIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NameTip } from "@/components/bits";
import { IconButton } from "@/components/keys";
import { api } from "@/lib/api";
import {
  allTopFolders,
  layoutOf,
  recolored,
  roleOf,
  sameSet,
  toPatch,
  withoutGroup,
  withRole,
  type Role,
} from "@/lib/map-layout";
import { updateConfig } from "@/lib/maps-store";
import { DEFAULT_PALETTE, legacyColor, PALETTES, paletteById, savedColor } from "@/lib/palettes";
import type { AreaConfig, MapConfig, MapLayout } from "@/lib/types";
import { cn } from "cn";

interface PaneProps {
  layout: MapLayout;
  onChange: (layout: MapLayout) => void;
  /** Every top-level folder, hidden ones included, in map order. */
  folders: string[];
}

const areaColor = (layout: MapLayout, name: string) =>
  savedColor(layout.areas[name]) ?? legacyColor(name);

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Sets each top-level folder's role, and edits the groups folders can belong to. */
export function FoldersPane({ layout, onChange, folders }: PaneProps) {
  const setGroup = (i: number, patch: Partial<MapLayout["groups"][number]>) =>
    onChange({
      ...layout,
      groups: layout.groups.map((g, n) => (n === i ? { ...g, ...patch } : g)),
    });
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Top-level folders"
        hint="Areas get a colour and a place in the key. Grouped folders sit together under a label. Hidden folders aren't scanned or shown."
      >
        <ul className="divide-y rounded-lg border">
          {folders.map((name) => {
            const role = roleOf(layout, name);
            return (
              <li key={name} className="flex items-center gap-3 px-3 py-2">
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    role === "hidden" && "opacity-0",
                    role.startsWith("group") && "opacity-40",
                  )}
                  style={{ background: areaColor(layout, name) }}
                  aria-hidden
                />
                <NameTip name={name}>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-sm",
                      role === "hidden" && "text-muted-foreground line-through",
                    )}
                  >
                    {name}
                  </span>
                </NameTip>
                <Select
                  value={role}
                  onValueChange={(v) => onChange(withRole(layout, name, v as Role))}
                >
                  <SelectTrigger size="sm" className="w-56" aria-label={`Role of ${name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="area">Area</SelectItem>
                    {layout.groups.length > 0 && (
                      <>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel>Groups</SelectLabel>
                          {layout.groups.map((g, i) => (
                            <SelectItem key={i} value={`group:${i}`}>
                              {g.name || "Untitled group"}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </>
                    )}
                    <SelectSeparator />
                    <SelectItem value="hidden">Hidden</SelectItem>
                  </SelectContent>
                </Select>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section
        title="Groups"
        hint="Use a group for folders that something else manages, or that you only read."
      >
        {layout.groups.map((g, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <Input
                value={g.name}
                onChange={(e) => setGroup(i, { name: e.target.value })}
                placeholder="Group name"
                aria-label="Group name"
                aria-invalid={!g.name.trim()}
                className="flex-1"
              />
              <Input
                value={g.badge ?? ""}
                onChange={(e) => setGroup(i, { badge: e.target.value })}
                placeholder="Badge, such as View only"
                aria-label="Badge"
                className="w-52"
              />
              <IconButton
                label={`Remove ${g.name || "group"}. Its folders become areas`}
                tip="Remove group"
                onClick={() => onChange(withoutGroup(layout, i))}
              >
                <Trash2Icon />
              </IconButton>
            </div>
            <Textarea
              value={g.description ?? ""}
              onChange={(e) => setGroup(i, { description: e.target.value })}
              placeholder="What this group is for"
              aria-label="Group description"
              rows={2}
            />
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={g.style === "faded"}
                  onCheckedChange={(c) => setGroup(i, { style: c === true ? "faded" : "normal" })}
                />
                Fade these folders on the map
              </label>
              <span className="text-muted-foreground text-xs">
                {g.folders.length === 1 ? "1 folder" : `${g.folders.length} folders`}
              </span>
            </div>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() =>
            onChange({
              ...layout,
              groups: [...layout.groups, { name: "", folders: [], style: "faded" }],
            })
          }
        >
          <PlusIcon /> Add group
        </Button>
      </Section>
    </div>
  );
}

function Swatch({
  color,
  palette,
  name,
  onPick,
}: {
  color: string;
  palette: string;
  name: string;
  onPick: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const colors = paletteById(palette || DEFAULT_PALETTE).colors;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Colour of ${name}`}
              className="focus-visible:ring-ring/50 size-7 shrink-0 rounded-full border-2 border-white shadow-[0_0_0_1px_var(--border)] outline-none focus-visible:ring-3 dark:border-neutral-900"
              style={{ background: color }}
            />
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Change colour</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-auto p-3">
        <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label={`Colour of ${name}`}>
          {colors.map((c) => {
            const on = c.toLowerCase() === color.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={c}
                onClick={() => {
                  onPick(c);
                  setOpen(false);
                }}
                className="focus-visible:ring-ring/50 grid size-7 place-items-center rounded-full outline-none focus-visible:ring-3"
                style={{ background: c }}
              >
                {on && <CheckIcon className="size-4 text-white drop-shadow" />}
              </button>
            );
          })}
        </div>
        <label className="text-muted-foreground mt-3 flex items-center gap-2 text-xs">
          <input
            type="color"
            value={color}
            onChange={(e) => onPick(e.target.value)}
            className="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
          />
          Any colour
        </label>
      </PopoverContent>
    </Popover>
  );
}

/** Edits each area's colour, description and question for the key. */
export function AreasPane({ layout, onChange, folders }: PaneProps) {
  const areas = folders.filter((n) => roleOf(layout, n) === "area");
  const setArea = (name: string, patch: Partial<AreaConfig>) =>
    onChange({
      ...layout,
      areas: { ...layout.areas, [name]: { ...layout.areas[name], ...patch } },
    });
  if (!areas.length)
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        No areas yet. Set a folder to Area on the Folders tab.
      </p>
    );
  return (
    <ul className="flex flex-col gap-3">
      {areas.map((name) => {
        const a = layout.areas[name] ?? {};
        return (
          <li key={name} className="flex gap-3 rounded-lg border p-3">
            <Swatch
              color={areaColor(layout, name)}
              palette={layout.palette}
              name={name}
              onPick={(color) => {
                const { hue: _hue, ...rest } = a;
                onChange({ ...layout, areas: { ...layout.areas, [name]: { ...rest, color } } });
              }}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="text-sm font-medium">{name}</div>
              <Textarea
                value={a.description ?? ""}
                onChange={(e) => setArea(name, { description: e.target.value })}
                placeholder="What belongs here"
                aria-label={`Description of ${name}`}
                rows={2}
              />
              <Input
                value={a.question ?? ""}
                onChange={(e) => setArea(name, { question: e.target.value })}
                placeholder="A question that leads here, such as “Is it about a team?”"
                aria-label={`Question for ${name}`}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Picks the colour theme. Changing it asks before re-colouring existing areas. */
export function ColorsPane({
  layout,
  onChange,
  folders,
  confirmRecolor = true,
}: PaneProps & {
  /** Ask before re-colouring existing areas. Off during setup, when nothing is saved yet. */
  confirmRecolor?: boolean;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const current = layout.palette || DEFAULT_PALETTE;
  const coloured = folders.filter((n) => roleOf(layout, n) !== "hidden");
  return (
    <>
      <div role="radiogroup" aria-label="Colour theme" className="flex flex-col gap-2">
        {PALETTES.map((p) => {
          const on = p.id === current;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                if (on) return;
                if (confirmRecolor) setAsking(p.id);
                else onChange(recolored(layout, coloured, p.id));
              }}
              className={cn(
                "focus-visible:ring-ring/50 flex items-center gap-4 rounded-lg border p-3 text-left outline-none focus-visible:ring-3",
                on ? "border-primary bg-primary/5" : "hover:bg-muted/50",
              )}
            >
              <span className="w-28 shrink-0 text-sm font-medium">{p.name}</span>
              <span className="flex flex-1 gap-1" aria-hidden>
                {p.colors.map((c) => (
                  <span key={c} className="h-5 flex-1 rounded-sm" style={{ background: c }} />
                ))}
              </span>
              <CheckIcon className={cn("size-4 shrink-0", !on && "invisible")} />
            </button>
          );
        })}
      </div>
      <p className="text-muted-foreground mt-3 text-xs">
        New areas take the next free colour from the theme. An area keeps its colour until you
        change it.
      </p>
      <AlertDialog open={asking !== null} onOpenChange={(o) => !o && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Re-colour existing areas?</AlertDialogTitle>
            <AlertDialogDescription>
              Your areas can all take colours from {paletteById(asking ?? "").name}. Or they can
              keep their colours, and only new areas use the new theme.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                onChange({ ...layout, palette: asking! });
                setAsking(null);
              }}
            >
              Only new areas
            </Button>
            <AlertDialogAction onClick={() => onChange(recolored(layout, coloured, asking!))}>
              Re-colour areas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Body({
  config,
  folders,
  onClose,
  onHiddenChanged,
}: {
  config: MapConfig;
  folders: string[];
  onClose: () => void;
  onHiddenChanged: () => void;
}) {
  const [layout, setLayout] = useState(() => layoutOf(config));
  const [saving, setSaving] = useState(false);
  const invalid = layout.groups.some((g) => !g.name.trim());
  const save = async () => {
    setSaving(true);
    try {
      updateConfig(await api.updateMap(config.id, { layout: toPatch(layout) }));
      onClose();
      if (!sameSet(layout.hidden, config.hidden ?? [])) onHiddenChanged();
    } catch (e) {
      toast.error(`Couldn't save. ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };
  const pane = { layout, onChange: setLayout, folders };
  return (
    <>
      <Tabs defaultValue="folders" className="min-h-0 flex-1 gap-3">
        <TabsList>
          <TabsTrigger value="folders">Folders</TabsTrigger>
          <TabsTrigger value="areas">Areas and key</TabsTrigger>
          <TabsTrigger value="colors">Colours</TabsTrigger>
        </TabsList>
        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 py-2">
          <TabsContent value="folders">
            <FoldersPane {...pane} />
          </TabsContent>
          <TabsContent value="areas">
            <AreasPane {...pane} />
          </TabsContent>
          <TabsContent value="colors">
            <ColorsPane {...pane} />
          </TabsContent>
        </div>
      </Tabs>
      <DialogFooter>
        {invalid && (
          <p className="text-destructive mr-auto self-center text-xs">Every group needs a name.</p>
        )}
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={saving || invalid}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}

export function MapSettingsDialog({
  open,
  onOpenChange,
  config,
  folders,
  onHiddenChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: MapConfig;
  /** The top-level folder names in the last scan. */
  folders: string[];
  /** Called after saving a change to hidden folders, so the map can scan again. */
  onHiddenChanged: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(85vh,760px)] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Map settings</DialogTitle>
          <DialogDescription>
            Choose how {config.title} shows its folders. These settings apply to this map only.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <Body
            config={config}
            folders={allTopFolders(config, folders)}
            onClose={() => onOpenChange(false)}
            onHiddenChanged={onHiddenChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
