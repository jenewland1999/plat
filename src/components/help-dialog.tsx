import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Keys } from "@/components/keys";

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Map",
    items: [
      ["/", "Search"],
      ["0", "Fit the map to the screen"],
      ["plus", "Zoom in"],
      ["-", "Zoom out"],
      ["left", "Pan (any arrow key)"],
      ["shift+e", "Expand all folders"],
      ["shift+c", "Collapse all folders"],
      ["l", "Show or hide the areas and key"],
      ["shift+r", "Scan the folder again"],
    ],
  },
  {
    title: "Open folder",
    items: [
      ["f", "Flag the folder, or the selected items"],
      ["m", "Note missing files"],
      ["n", "Add or edit the folder's description"],
      ["e", "Expand everything below"],
      ["c", "Collapse everything below"],
      ["esc", "Close the panel, then clear the selection"],
    ],
  },
  {
    title: "Preview",
    items: [
      ["left", "Previous file"],
      ["right", "Next file"],
      ["f", "Flag the file"],
      ["o", "Open in app"],
    ],
  },
  {
    title: "Display",
    items: [
      ["shift+f", "Show flags"],
      ["shift+n", "Show new items"],
      ["d", "Switch between relative and exact dates"],
      ["s", "Switch between short and exact sizes"],
      ["t", "Change the theme"],
      [",", "Open settings"],
      ["?", "Show these shortcuts"],
    ],
  },
];

export function HelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Shortcuts work when you aren't typing in a box.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                {g.title}
              </h3>
              <dl className="flex flex-col gap-1.5">
                {g.items.map(([k, label]) => (
                  <div
                    key={g.title + k}
                    className="flex items-center justify-between gap-4 text-sm"
                  >
                    <dt>{label}</dt>
                    <dd>
                      <Keys keys={k} />
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
