import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { Keys } from "@/components/keys";
import { QUICK_RESPONSES } from "@/lib/flags";
import type { Flags } from "@/lib/types";

export interface FlagRequest {
  keys: string[];
  preset?: string;
}

interface Props {
  request: FlagRequest | null;
  flags: Flags;
  title: string;
  onSave: (keys: string[], tags: string[], comment: string) => void;
  onRemove: (keys: string[]) => void;
  onClose: () => void;
}

export function FlagDialog({ request, flags, title, onSave, onRemove, onClose }: Props) {
  const keys = request?.keys ?? [];
  const one = keys.length === 1;
  const existing = one ? flags[keys[0]] : undefined;
  const anyFlagged = keys.some((k) => flags[k]);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const firstChip = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    const base = request.keys.length === 1 ? flags[request.keys[0]] : undefined;
    const t = [...(base?.tags ?? [])];
    if (request.preset && !t.includes(request.preset)) t.push(request.preset);
    setTags(t);
    setComment(base?.comment ?? "");
    setConfirmRemove(false);
    // Reset only when a new request opens.
  }, [request]); // oxlint-disable-line react-hooks/exhaustive-deps

  const kind = keys[0]?.startsWith("d:") ? "folder" : "file";
  const heading = one
    ? `${existing ? "Edit flag on" : "Flag"} this ${kind}`
    : `Flag ${keys.length} selected items`;
  const placeholder =
    request?.preset === "Files missing"
      ? "Which files are missing? For example: P60s for 2021 and 2023."
      : one
        ? "Add detail, such as the new name or where it should go."
        : "Applies to every selected item. Items already flagged keep their responses and gain these.";

  const save = () => {
    onSave(keys, tags, comment.trim());
    onClose();
  };

  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="gap-4 sm:max-w-xl"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          firstChip.current?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription className="sr-only">
            Pick quick responses, add a comment, then save.
          </DialogDescription>
        </DialogHeader>
        {one ? (
          <div className="rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs break-all">
            {title}/{keys[0]?.slice(2)}
          </div>
        ) : (
          <ol className="max-h-40 list-decimal overflow-auto rounded-md border bg-muted/40 py-1.5 pr-2.5 pl-8 font-mono text-xs">
            {keys.map((k) => (
              <li key={k} className="break-all">
                {k.startsWith("d:") ? "Folder: " : ""}
                {k.slice(2)}
                {flags[k] && (
                  <em className="text-muted-foreground font-sans"> (already flagged)</em>
                )}
              </li>
            ))}
          </ol>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Quick responses</legend>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_RESPONSES.map((q, n) => (
              <Toggle
                key={q}
                ref={n === 0 ? firstChip : undefined}
                size="sm"
                variant="outline"
                pressed={tags.includes(q)}
                onPressedChange={(on) =>
                  setTags((t) => (on ? [...t, q] : t.filter((x) => x !== q)))
                }
                className="h-7 rounded-full px-3 text-xs data-[state=on]:border-amber-500 data-[state=on]:bg-amber-500/15 data-[state=on]:text-amber-900 dark:data-[state=on]:text-amber-200"
              >
                {q}
              </Toggle>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Comment
          <Textarea
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={placeholder}
            className="font-normal"
          />
        </label>
        <DialogFooter className="items-center sm:justify-between">
          <div>
            {anyFlagged &&
              (confirmRemove ? (
                <Button variant="destructive" onClick={() => (onRemove(keys), onClose())}>
                  Confirm: remove {one ? "flag" : `${keys.length} flags`}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => (one ? (onRemove(keys), onClose()) : setConfirmRemove(true))}
                >
                  {one ? "Remove flag" : "Remove flags"}
                </Button>
              ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
              <Keys keys="esc" />
            </Button>
            <Button onClick={save}>
              {one ? "Save flag" : `Flag ${keys.length} items`}
              <Keys
                keys="mod+enter"
                className="[&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground"
              />
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
