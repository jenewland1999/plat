import type { LucideIcon } from "lucide-react";
import {
  CalendarIcon,
  FileArchiveIcon,
  FileBracesIcon,
  FileCodeIcon,
  FileIcon as PlainFileIcon,
  FileImageIcon,
  FileLockIcon,
  FileMusicIcon,
  FilePlayIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FileTypeIcon,
  FolderIcon,
  LinkIcon,
  MailIcon,
  NetworkIcon,
  PackageIcon,
  PresentationIcon,
} from "lucide-react";
import { isSecretName } from "@/lib/file-types";
import { extOf } from "@/lib/model";
import { cn } from "cn";

interface Kind {
  icon: LucideIcon;
  /** Text colour for the icon and a matching tint for its tile. */
  tone: string;
  label: string;
}

const KINDS: Record<string, Kind> = {
  pdf: { icon: FileTextIcon, tone: "text-red-600 bg-red-500/10 dark:text-red-400", label: "PDF" },
  word: {
    icon: FileTextIcon,
    tone: "text-blue-600 bg-blue-500/10 dark:text-blue-400",
    label: "Document",
  },
  text: {
    icon: FileTextIcon,
    tone: "text-slate-600 bg-slate-500/10 dark:text-slate-300",
    label: "Text",
  },
  sheet: {
    icon: FileSpreadsheetIcon,
    tone: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400",
    label: "Spreadsheet",
  },
  slides: {
    icon: PresentationIcon,
    tone: "text-orange-600 bg-orange-500/10 dark:text-orange-400",
    label: "Presentation",
  },
  image: {
    icon: FileImageIcon,
    tone: "text-violet-600 bg-violet-500/10 dark:text-violet-400",
    label: "Image",
  },
  video: {
    icon: FilePlayIcon,
    tone: "text-pink-600 bg-pink-500/10 dark:text-pink-400",
    label: "Video",
  },
  audio: {
    icon: FileMusicIcon,
    tone: "text-fuchsia-600 bg-fuchsia-500/10 dark:text-fuchsia-400",
    label: "Audio",
  },
  archive: {
    icon: FileArchiveIcon,
    tone: "text-amber-600 bg-amber-500/10 dark:text-amber-400",
    label: "Archive",
  },
  code: { icon: FileCodeIcon, tone: "text-sky-600 bg-sky-500/10 dark:text-sky-400", label: "Code" },
  data: {
    icon: FileBracesIcon,
    tone: "text-sky-600 bg-sky-500/10 dark:text-sky-400",
    label: "Data",
  },
  mail: { icon: MailIcon, tone: "text-cyan-600 bg-cyan-500/10 dark:text-cyan-400", label: "Email" },
  calendar: {
    icon: CalendarIcon,
    tone: "text-teal-600 bg-teal-500/10 dark:text-teal-400",
    label: "Calendar",
  },
  link: {
    icon: LinkIcon,
    tone: "text-indigo-600 bg-indigo-500/10 dark:text-indigo-400",
    label: "Link",
  },
  diagram: {
    icon: NetworkIcon,
    tone: "text-indigo-600 bg-indigo-500/10 dark:text-indigo-400",
    label: "Diagram",
  },
  font: {
    icon: FileTypeIcon,
    tone: "text-slate-600 bg-slate-500/10 dark:text-slate-300",
    label: "Font",
  },
  app: {
    icon: PackageIcon,
    tone: "text-slate-600 bg-slate-500/10 dark:text-slate-300",
    label: "App or installer",
  },
  secret: {
    icon: FileLockIcon,
    tone: "text-yellow-700 bg-yellow-500/15 dark:text-yellow-400",
    label: "Secrets",
  },
  other: { icon: PlainFileIcon, tone: "text-muted-foreground bg-muted", label: "File" },
  folder: {
    icon: FolderIcon,
    tone: "text-sky-600 bg-sky-500/10 dark:text-sky-400",
    label: "Folder",
  },
};

const BY_EXT: Record<string, keyof typeof KINDS> = {};
const add = (kind: keyof typeof KINDS, exts: string) =>
  exts.split(" ").forEach((e) => (BY_EXT[e] = kind));
add("pdf", "pdf");
add("word", "doc docx docm dotx rtf odt pages");
add("text", "txt md markdown log rst");
add("sheet", "xls xlsx xlsm xlsb csv tsv ods numbers");
add("slides", "ppt pptx pptm potx ppsx odp key");
add("image", "png jpg jpeg gif svg webp bmp avif heic heif tif tiff ico psd ai");
add("video", "mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp ts m2ts mts ogv");
add("audio", "mp3 m4a aac wav ogg opus flac aiff vtt srt");
add("archive", "zip 7z rar gz tgz tar bz2 xz");
add(
  "code",
  "js mjs cjs ts tsx jsx css scss html htm py rb go rs java kt cs swift sh zsh bash ps1 sql graphql tf hcl bicep jmx",
);
add("data", "json jsonc xml yaml yml toml ini conf cfg properties");
add("mail", "eml msg");
add("calendar", "ics");
add("link", "url webloc");
add("diagram", "vsdx vsd drawio");
add("font", "ttf otf woff woff2");
add("app", "dmg pkg exe msi app");

function fileKind(name: string): Kind {
  if (isSecretName(name)) return KINDS.secret;
  return KINDS[BY_EXT[extOf(name)] ?? "other"];
}

/** A file's type as a tinted icon tile. Screen readers hear the type and extension. */
export function FileIcon({
  name,
  folder = false,
  size = "md",
  className,
}: {
  name: string;
  folder?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const kind = folder ? KINDS.folder : fileKind(name);
  const Icon = kind.icon;
  const ext = extOf(name);
  return (
    <span
      role="img"
      aria-label={folder ? "Folder" : `${kind.label}${ext ? ` (.${ext})` : ""}`}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md",
        size === "sm"
          ? "size-5 [&>svg]:size-3"
          : size === "lg"
            ? "size-12 rounded-xl [&>svg]:size-6"
            : "size-7 [&>svg]:size-4",
        kind.tone,
        className,
      )}
    >
      <Icon aria-hidden />
    </span>
  );
}
