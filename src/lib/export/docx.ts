import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { marked, type Token, type Tokens } from "marked";

/** Chuyển Markdown (câu trả lời của AI) thành file Word .docx — chạy ở trình duyệt */

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
  code?: boolean;
}

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

function decode(text: string) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function run(text: string, style: RunStyle) {
  return new TextRun({
    text: decode(text),
    bold: style.bold,
    italics: style.italics,
    strike: style.strike,
    font: style.code ? "Consolas" : undefined,
    shading: style.code ? { type: ShadingType.CLEAR, fill: "F4F4F5", color: "auto" } : undefined,
  });
}

function inline(tokens: Token[] | undefined, style: RunStyle = {}): ParagraphChild[] {
  if (!tokens) return [];
  const out: ParagraphChild[] = [];
  for (const t of tokens) {
    switch (t.type) {
      case "strong":
        out.push(...inline((t as Tokens.Strong).tokens, { ...style, bold: true }));
        break;
      case "em":
        out.push(...inline((t as Tokens.Em).tokens, { ...style, italics: true }));
        break;
      case "del":
        out.push(...inline((t as Tokens.Del).tokens, { ...style, strike: true }));
        break;
      case "codespan":
        out.push(run((t as Tokens.Codespan).text, { ...style, code: true }));
        break;
      case "br":
        out.push(new TextRun({ break: 1 }));
        break;
      case "link": {
        const l = t as Tokens.Link;
        out.push(
          new ExternalHyperlink({
            link: l.href,
            children: [new TextRun({ text: decode(l.text), style: "Hyperlink", bold: style.bold, italics: style.italics })],
          }),
        );
        break;
      }
      case "text": {
        const tx = t as Tokens.Text;
        if (tx.tokens && tx.tokens.length > 0) out.push(...inline(tx.tokens, style));
        else out.push(run(tx.text, style));
        break;
      }
      case "escape":
        out.push(run((t as Tokens.Escape).text, style));
        break;
      case "image":
        out.push(run(`[Ảnh: ${(t as Tokens.Image).text || (t as Tokens.Image).href}]`, { ...style, italics: true }));
        break;
      default:
        if ("raw" in t && typeof t.raw === "string") out.push(run(t.raw, style));
    }
  }
  return out;
}

class Builder {
  blocks: (Paragraph | Table)[] = [];
  private listInstance = 0;

  add(tokens: Token[], opts: { indent?: number; quote?: boolean } = {}) {
    for (const t of tokens) this.block(t, opts);
  }

  private block(t: Token, opts: { indent?: number; quote?: boolean }) {
    const indent = opts.indent ? { left: opts.indent } : undefined;
    const quoteBorder = opts.quote
      ? { left: { style: BorderStyle.SINGLE, size: 12, color: "F59E0B", space: 8 } }
      : undefined;

    switch (t.type) {
      case "heading": {
        const h = t as Tokens.Heading;
        this.blocks.push(new Paragraph({ heading: HEADINGS[Math.min(h.depth, 6) - 1], children: inline(h.tokens) }));
        break;
      }
      case "paragraph":
        this.blocks.push(
          new Paragraph({
            children: inline((t as Tokens.Paragraph).tokens, { italics: opts.quote }),
            indent,
            border: quoteBorder,
            spacing: { after: 120 },
          }),
        );
        break;
      case "text":
        this.blocks.push(new Paragraph({ children: inline([t]), indent, spacing: { after: 80 } }));
        break;
      case "list":
        this.list(t as Tokens.List, 0);
        break;
      case "code": {
        const lines = (t as Tokens.Code).text.split("\n");
        for (const line of lines) {
          this.blocks.push(
            new Paragraph({
              children: [new TextRun({ text: line || " ", font: "Consolas", size: 19 })],
              shading: { type: ShadingType.CLEAR, fill: "F4F4F5", color: "auto" },
              spacing: { after: 0 },
            }),
          );
        }
        this.blocks.push(new Paragraph({ children: [] }));
        break;
      }
      case "blockquote":
        this.add((t as Tokens.Blockquote).tokens, { ...opts, quote: true, indent: (opts.indent ?? 0) + 240 });
        break;
      case "table":
        this.table(t as Tokens.Table);
        break;
      case "hr":
        this.blocks.push(
          new Paragraph({
            children: [],
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "D4D4D8", space: 1 } },
          }),
        );
        break;
      case "space":
        break;
      default:
        if ("raw" in t && typeof t.raw === "string" && t.raw.trim()) {
          this.blocks.push(new Paragraph({ children: [run(t.raw.trim(), {})] }));
        }
    }
  }

  private list(list: Tokens.List, level: number) {
    const instance = ++this.listInstance;
    for (const item of list.items) {
      let first = true;
      for (const child of item.tokens) {
        if (child.type === "list") {
          this.list(child as Tokens.List, Math.min(level + 1, 3));
          continue;
        }
        const children =
          child.type === "text" || child.type === "paragraph"
            ? inline((child as Tokens.Text).tokens ?? [child])
            : inline([child]);
        if (first && item.task) children.unshift(new TextRun({ text: item.checked ? "☑ " : "☐ " }));

        this.blocks.push(
          new Paragraph({
            children,
            ...(first
              ? list.ordered
                ? { numbering: { reference: "ordered", level, instance } }
                : { bullet: { level } }
              : { indent: { left: 720 * (level + 1) } }),
            spacing: { after: 60 },
          }),
        );
        first = false;
      }
    }
  }

  private table(t: Tokens.Table) {
    const cell = (c: Tokens.TableCell, header: boolean) =>
      new TableCell({
        children: [new Paragraph({ children: inline(c.tokens, { bold: header }) })],
        shading: header ? { type: ShadingType.CLEAR, fill: "F4F4F5", color: "auto" } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
      });

    this.blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ tableHeader: true, children: t.header.map((c) => cell(c, true)) }),
          ...t.rows.map((r) => new TableRow({ children: r.map((c) => cell(c, false)) })),
        ],
      }),
    );
    this.blocks.push(new Paragraph({ children: [] }));
  }
}

export async function markdownToDocxBlob(markdown: string): Promise<Blob> {
  const tokens = marked.lexer(markdown, { gfm: true });
  const b = new Builder();
  b.add(tokens);

  const doc = new Document({
    creator: "NetViet AI Studio",
    title: "NetViet AI Studio",
    styles: {
      default: {
        document: { run: { font: "Arial", size: 22 }, paragraph: { spacing: { line: 300 } } },
        heading1: { run: { font: "Arial", size: 32, bold: true, color: "B91C1C" } },
        heading2: { run: { font: "Arial", size: 28, bold: true, color: "18181B" } },
        heading3: { run: { font: "Arial", size: 24, bold: true, color: "18181B" } },
      },
    },
    numbering: {
      config: [
        {
          reference: "ordered",
          levels: [0, 1, 2, 3].map((level) => ({
            level,
            format: level % 2 === 0 ? LevelFormat.DECIMAL : LevelFormat.LOWER_LETTER,
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children: b.blocks }],
  });

  return Packer.toBlob(doc);
}
