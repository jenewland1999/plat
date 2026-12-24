import { DocxEditor } from "@betteroffice/docx-react";
import "@betteroffice/docx-react/styles.css";
import { XlsxEditor } from "@betteroffice/xlsx-react";
import { PptxEditor } from "@betteroffice/pptx-react";
import { configureFontCdn, type FontDefinition, type FontSource } from "@betteroffice/fonts";

// Fonts come from this app's own server. Nothing is fetched from a CDN.
configureFontCdn({ baseUrl: false, remote: "off" });
const fontSource: FontSource = { bundled: { packs: ["latin"], baseUrl: "/fonts/" } };

export interface OfficeViewerProps {
  kind: "docx" | "xlsx" | "pptx";
  bytes: ArrayBuffer;
  name: string;
  /** Faces installed on this Mac, such as Office's Aptos and Calibri. */
  fonts: FontDefinition[];
}

/** Read-only Word, Excel and PowerPoint previews, rendered locally with BetterOffice. */
export default function OfficeViewer({ kind, bytes, name, fonts }: OfficeViewerProps) {
  if (kind === "docx")
    return (
      <DocxEditor
        documentBuffer={bytes}
        readOnly
        showToolbar={false}
        showRuler={false}
        fontSource={fontSource}
        fonts={fonts}
      />
    );
  if (kind === "xlsx")
    return (
      <XlsxEditor
        file={bytes}
        fileName={name}
        readOnly
        showToolbar={false}
        fontSource={fontSource}
        fonts={fonts}
      />
    );
  return (
    <PptxEditor file={bytes} readOnly showToolbar={false} fontSource={fontSource} fonts={fonts} />
  );
}
