import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { IconButton, Keys } from "@/components/keys";
import { api } from "@/lib/api";
import { updateConfig } from "@/lib/maps-store";
import { cn } from "cn";

interface Props {
  mapId: string;
  /** The folder's path from the map's root. Empty for the root and for groups, which can't be edited. */
  path: string;
  text: string;
  /** Dashed, for groups and faded folders. */
  muted?: boolean;
  /** Opens the editor each time it changes, for the keyboard shortcut. */
  editSeq: number;
}

/** A folder's description, which says what belongs in it. Saved in the map's settings file. */
export function FolderDescription({ mapId, path, text, muted, editSeq }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [saving, setSaving] = useState(false);
  const firstSeq = useRef(editSeq);
  const editable = !!path;

  const start = () => {
    setDraft(text);
    setEditing(true);
  };
  useEffect(() => {
    if (editable && editSeq !== firstSeq.current) start();
    // Only a new request opens the editor.
  }, [editSeq]); // oxlint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const next = draft.trim();
    if (next === text) return setEditing(false);
    setSaving(true);
    try {
      updateConfig(await api.updateMap(mapId, { description: { path, text: next } }));
      setEditing(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (editing)
    return (
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor="folder-description" className="text-sm font-semibold">
          Description
        </label>
        <Textarea
          id="folder-description"
          autoFocus
          value={draft}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void save();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setEditing(false);
            }
          }}
          placeholder="What goes in this folder? For example: signed contracts and statements of work, one folder per supplier."
          className="min-h-24 text-sm leading-relaxed"
        />
        <p className="text-muted-foreground text-xs">
          Say what belongs here, so people and agents know where to put things.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
            Cancel <Keys keys="esc" />
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            Save <Keys keys="mod+enter" />
          </Button>
        </div>
      </form>
    );

  if (!text)
    return editable ? (
      <Button variant="outline" size="sm" className="self-start" onClick={start}>
        <PlusIcon /> Add a description <Keys keys="n" />
      </Button>
    ) : null;

  return (
    <div
      className={cn(
        "group/desc relative rounded-lg border p-3 pr-10 text-sm leading-relaxed",
        muted ? "bg-muted/40 border-dashed" : "bg-muted/30",
      )}
    >
      <p className="whitespace-pre-line">{text}</p>
      {editable && (
        <IconButton
          label="Edit description"
          keys="n"
          size="icon-sm"
          onClick={start}
          className="absolute top-1.5 right-1.5"
        >
          <PencilIcon />
        </IconButton>
      )}
    </div>
  );
}
