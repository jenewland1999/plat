import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import {
  CheckIcon,
  CircleAlertIcon,
  CopyIcon,
  InfoIcon,
  LightbulbIcon,
  Maximize2Icon,
  MessageSquareWarningIcon,
  Minimize2Icon,
  OctagonAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { IconButton } from "@/components/keys";
import { highlight } from "@/lib/highlight";
import { useIsDark } from "@/lib/settings";
import { cn } from "cn";

/** Minimal hast shapes, so the alert plugin needs no extra packages. */
type HastText = { type: "text"; value: string };
type HastElement = {
  type: "element";
  tagName: string;
  properties?: Record<string, unknown>;
  children: HastNode[];
};
type HastNode = HastText | HastElement | { type: string; children?: HastNode[] };

const ALERTS = {
  note: {
    label: "Note",
    icon: InfoIcon,
    tone: "border-blue-500 [&_.alert-title]:text-blue-600 dark:[&_.alert-title]:text-blue-400",
  },
  tip: {
    label: "Tip",
    icon: LightbulbIcon,
    tone: "border-emerald-500 [&_.alert-title]:text-emerald-600 dark:[&_.alert-title]:text-emerald-400",
  },
  important: {
    label: "Important",
    icon: MessageSquareWarningIcon,
    tone: "border-violet-500 [&_.alert-title]:text-violet-600 dark:[&_.alert-title]:text-violet-400",
  },
  warning: {
    label: "Warning",
    icon: TriangleAlertIcon,
    tone: "border-amber-500 [&_.alert-title]:text-amber-600 dark:[&_.alert-title]:text-amber-400",
  },
  caution: {
    label: "Caution",
    icon: OctagonAlertIcon,
    tone: "border-red-500 [&_.alert-title]:text-red-600 dark:[&_.alert-title]:text-red-400",
  },
} as const;

/** Turns GitHub alert blockquotes ("> [!NOTE]") into callouts by tagging them and removing the marker. */
function rehypeAlerts() {
  const walk = (node: HastNode) => {
    if (node.type === "element" && (node as HastElement).tagName === "blockquote") {
      const bq = node as HastElement;
      const p = bq.children.find((c): c is HastElement => c.type === "element");
      const first = p?.tagName === "p" ? p.children[0] : undefined;
      const m =
        first?.type === "text"
          ? /^\s*\[!(note|tip|important|warning|caution)\]\s*/i.exec((first as HastText).value)
          : null;
      if (p && first && m) {
        (first as HastText).value = (first as HastText).value.slice(m[0].length);
        if (!(first as HastText).value) p.children.shift();
        if (p.children[0]?.type === "element" && (p.children[0] as HastElement).tagName === "br")
          p.children.shift();
        if (!p.children.length) bq.children.splice(bq.children.indexOf(p), 1);
        bq.properties = { ...bq.properties, dataAlert: m[1].toLowerCase() };
      }
    }
    for (const c of (node as { children?: HastNode[] }).children ?? []) walk(c);
  };
  return (tree: HastNode) => walk(tree);
}

const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ["className", /^language-./]],
  },
};

function textOf(node: HastNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return (node as HastText).value;
  return ((node as { children?: HastNode[] }).children ?? []).map(textOf).join("");
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? "Copied" : "Copy code"}
      side="left"
      className="bg-background/80 absolute top-1.5 right-1.5 opacity-0 backdrop-blur group-hover/code:opacity-100 focus-visible:opacity-100"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <CheckIcon /> : <CopyIcon />}
    </IconButton>
  );
}

/** A code block with syntax highlighting in both themes. Shows plain text until the highlighter loads. */
export function CodeBlock({
  code,
  lang,
  className,
}: {
  code: string;
  lang: string;
  className?: string;
}) {
  const [html, setHtml] = useState<string>();
  useEffect(() => {
    let live = true;
    highlight(code, lang).then(
      (h) => live && setHtml(h),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [code, lang]);
  return (
    <div className={cn("code-block group/code relative", className)}>
      {lang && (
        <span className="text-muted-foreground absolute top-2 right-11 font-mono text-[10px] tracking-wide uppercase opacity-70 group-hover/code:opacity-0">
          {lang}
        </span>
      )}
      {html ? (
        <div dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre>
          <code>{code}</code>
        </pre>
      )}
      <CopyButton text={code} />
    </div>
  );
}

function Mermaid({ code }: { code: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const dark = useIsDark();
  const [svg, setSvg] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    import("mermaid")
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: dark ? "dark" : "default",
          fontFamily: getComputedStyle(document.body).fontFamily,
        });
        const out = await mermaid.render(`mermaid-${id}-${dark ? "d" : "l"}`, code);
        if (live) setSvg(out.svg);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [code, dark, id]);
  if (error)
    return (
      <div>
        <p className="text-destructive flex items-center gap-1.5 text-xs">
          <CircleAlertIcon className="size-3.5" /> This diagram has an error: {error}
        </p>
        <CodeBlock code={code} lang="mermaid" />
      </div>
    );
  if (!svg)
    return (
      <div className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
        Drawing the diagram…
      </div>
    );
  return <Diagram svg={svg} />;
}

/** Shows a diagram at its own size so text stays readable. Wide diagrams scroll, or can shrink to fit. */
function Diagram({ svg }: { svg: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // Shrink to fit by default when text stays readable. Very wide diagrams scroll instead.
  const [choice, setChoice] = useState<boolean | null>(null);
  const [room, setRoom] = useState(0);
  const natural = Number(/max-width:\s*([\d.]+)px/.exec(svg)?.[1]) || 0;
  const html = useMemo(
    () => (natural ? svg.replace(/width="100%"/, `width="${natural}"`) : svg),
    [svg, natural],
  );
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth - 32));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wide = natural > room && room > 0;
  const fit = choice ?? (wide && room / natural >= 0.6);
  return (
    <div className="group/diagram relative">
      <div
        ref={ref}
        className={cn(
          "mermaid-diagram overflow-x-auto rounded-lg border p-4",
          fit && "mermaid-fit",
        )}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {wide && (
        <IconButton
          label={fit ? "Show at full size" : "Shrink to fit"}
          side="left"
          className="bg-background/80 absolute top-1.5 right-1.5 opacity-0 backdrop-blur group-hover/diagram:opacity-100 focus-visible:opacity-100"
          onClick={() => setChoice(!fit)}
        >
          {fit ? <Maximize2Icon /> : <Minimize2Icon />}
        </IconButton>
      )}
    </div>
  );
}

function splitFrontMatter(text: string) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: "", body: text };
}

interface Props {
  text: string;
  /** Turns a relative link or image path into a URL this app can serve. */
  resolve: (href: string) => string | undefined;
}

/** GitHub-flavoured Markdown: tables, task lists, alerts, highlighted code and Mermaid diagrams. */
export default function MarkdownView({ text, resolve }: Props) {
  const { front, body } = splitFrontMatter(text);
  const isRelative = (u: string) => !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(u);

  const components: Components = {
    a: ({ href = "", children, node: _node, ...rest }) => {
      if (href.startsWith("#"))
        return (
          <a href={href} {...rest}>
            {children}
          </a>
        );
      const url = isRelative(href) ? resolve(href) : href;
      return (
        <a href={url} target="_blank" rel="noopener noreferrer" {...rest}>
          {children}
        </a>
      );
    },
    img: ({ src = "", alt, node: _node, ...rest }) => (
      <img
        src={typeof src === "string" && isRelative(src) ? resolve(src) : (src as string)}
        alt={alt ?? ""}
        loading="lazy"
        {...rest}
      />
    ),
    pre: ({ node }) => {
      const code = node?.children.find((c) => c.type === "element" && c.tagName === "code") as
        | HastElement
        | undefined;
      const cls = ((code?.properties?.className as string[] | undefined) ?? []).find((c) =>
        c.startsWith("language-"),
      );
      const lang = cls ? cls.slice(9) : "";
      const source = textOf(code).replace(/\n$/, "");
      if (lang === "mermaid") return <Mermaid code={source} />;
      return <CodeBlock code={source} lang={lang} />;
    },
    table: ({ children, node: _node, ...rest }) => (
      <div className="table-wrap">
        <table {...rest}>{children}</table>
      </div>
    ),
    input: ({ type, checked, node: _node }) =>
      type === "checkbox" ? (
        <span
          role="checkbox"
          aria-checked={!!checked}
          aria-disabled
          className={cn("task-box", checked && "task-box-checked")}
        >
          {checked && <CheckIcon aria-hidden />}
        </span>
      ) : null,
    blockquote: ({ children, node }) => {
      const kind = node?.properties?.dataAlert as keyof typeof ALERTS | undefined;
      const alert = kind ? ALERTS[kind] : undefined;
      if (!alert) return <blockquote>{children}</blockquote>;
      const Icon = alert.icon;
      return (
        <div role="note" className={cn("alert", alert.tone)}>
          <p className="alert-title">
            <Icon aria-hidden className="size-4" /> {alert.label}
          </p>
          {children}
        </div>
      );
    },
  };

  return (
    <article className="markdown">
      {front && (
        <details className="front-matter">
          <summary>Front matter</summary>
          <CodeBlock code={front} lang="yaml" />
        </details>
      )}
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, schema], rehypeAlerts]}
        components={components}
      >
        {body}
      </Markdown>
    </article>
  );
}
