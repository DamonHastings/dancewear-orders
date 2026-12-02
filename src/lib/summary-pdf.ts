import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { summarizeBySize, type SummaryLine } from "./pricing";

// The supplier order summary as a printable PDF: per supplier, the size
// totals to order from, then every line with the dancer and printed name.

export type PdfLine = {
  order: string;
  dancer: string;
  item: string;
  size_group: string | null;
  size: string | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery: string | null;
};

export type PdfSection = { supplier: string; totals: SummaryLine[]; lines: PdfLine[] };

export type PdfInput = { orgName: string; windowTitle: string; filterLabel: string; generatedAt: string; sections: PdfSection[] };

const PAGE = { width: 612, height: 792 }; // US Letter
const MARGIN = 40;
const INK = rgb(0.12, 0.1, 0.14);
const MUTED = rgb(0.42, 0.4, 0.46);
const RULE = rgb(0.86, 0.85, 0.88);
const SHADE = rgb(0.95, 0.94, 0.97);

const sizeText = (group: string | null, size: string | null) =>
  size ? `${group === "adult" ? "Adult " : group === "youth" ? "Youth " : ""}${size}` : "No size";

export async function renderSummaryPdf(input: PdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${input.windowTitle}: supplier summary`);
  doc.setAuthor(input.orgName);
  doc.setCreator(input.orgName);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Helvetica only covers Western European characters; swap anything else so a name can't break the file.
  const safe = (font: PDFFont, text: string) =>
    [...text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')]
      .map((ch) => {
        try {
          font.encodeText(ch);
          return ch;
        } catch {
          return "?";
        }
      })
      .join("");
  const fit = (font: PDFFont, text: string, size: number, width: number) => {
    let t = safe(font, text);
    if (font.widthOfTextAtSize(t, size) <= width) return t;
    while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  };

  let page!: PDFPage;
  let y = 0;
  let pageNo = 0;
  const footer = () => {
    page.drawText(safe(regular, `${input.orgName} · ${input.windowTitle} · ${input.filterLabel} · ${input.generatedAt}`), { x: MARGIN, y: 22, size: 8, font: regular, color: MUTED });
    const label = `Page ${pageNo}`;
    page.drawText(label, { x: PAGE.width - MARGIN - regular.widthOfTextAtSize(label, 8), y: 22, size: 8, font: regular, color: MUTED });
  };
  const newPage = () => {
    page = doc.addPage([PAGE.width, PAGE.height]);
    pageNo++;
    footer();
    y = PAGE.height - MARGIN;
  };
  const text = (s: string, x: number, size: number, font = regular, color = INK, width?: number) =>
    page.drawText(width ? fit(font, s, size, width) : safe(font, s), { x, y, size, font, color });
  /** Start a new page if fewer than `h` points are left. Returns true if it did. */
  const room = (h: number) => {
    if (y - h < MARGIN + 20) {
      newPage();
      return true;
    }
    return false;
  };

  const sections = input.sections.length ? input.sections : [{ supplier: "No orders", totals: [], lines: [] }];
  for (const section of sections) {
    newPage();
    const qty = section.totals.reduce((s, l) => s + l.qty, 0);
    text(section.supplier, MARGIN, 20, bold);
    y -= 18;
    text(`${input.windowTitle} · ${input.filterLabel} · ${qty} item${qty === 1 ? "" : "s"}`, MARGIN, 10, regular, MUTED);
    y -= 26;

    // Size totals: one block per item.
    text("Size totals", MARGIN, 12, bold);
    y -= 8;
    if (section.totals.length === 0) {
      y -= 12;
      text("Nothing ordered in this group.", MARGIN, 10, regular, MUTED);
      y -= 10;
    }
    for (const item of summarizeBySize(section.totals)) {
      const chips = item.sizes.map((s) => `${s.group === "adult" ? "A " : s.group === "youth" ? "Y " : ""}${s.label}: ${s.qty}`);
      // Wrap the size list across lines.
      const rows: string[] = [];
      let cur = "";
      for (const c of chips) {
        const next = cur ? `${cur}     ${c}` : c;
        if (regular.widthOfTextAtSize(safe(regular, next), 10) > PAGE.width - MARGIN * 2 - 150 && cur) {
          rows.push(cur);
          cur = c;
        } else cur = next;
      }
      if (cur) rows.push(cur);
      room(16 + rows.length * 14);
      y -= 16;
      page.drawLine({ start: { x: MARGIN, y: y + 12 }, end: { x: PAGE.width - MARGIN, y: y + 12 }, thickness: 0.5, color: RULE });
      text(item.item, MARGIN, 10, bold, INK, 140);
      const total = `${item.total} total`;
      page.drawText(total, { x: PAGE.width - MARGIN - bold.widthOfTextAtSize(total, 10), y, size: 10, font: bold, color: INK });
      rows.forEach((r, i) => {
        if (i > 0) y -= 14;
        text(r, MARGIN + 150, 10, regular, INK, PAGE.width - MARGIN * 2 - 150 - 60);
      });
    }

    // Every line.
    const cols = [
      { label: "Item", w: 128, get: (l: PdfLine) => l.item },
      { label: "Size", w: 72, get: (l: PdfLine) => sizeText(l.size_group, l.size) },
      { label: "Color", w: 54, get: (l: PdfLine) => l.color ?? "" },
      { label: "Qty", w: 26, get: (l: PdfLine) => String(l.qty) },
      { label: "Name / embroidery", w: 98, get: (l: PdfLine) => [l.printed_name, l.embroidery].filter(Boolean).join(" / ") },
      { label: "Dancer", w: 104, get: (l: PdfLine) => l.dancer },
      { label: "Order", w: 50, get: (l: PdfLine) => `#${l.order}` },
    ];
    const header = () => {
      page.drawRectangle({ x: MARGIN, y: y - 4, width: PAGE.width - MARGIN * 2, height: 16, color: SHADE });
      let x = MARGIN + 4;
      for (const c of cols) {
        text(c.label, x, 8.5, bold, MUTED, c.w - 6);
        x += c.w;
      }
    };
    room(60);
    y -= 32;
    text("Every line", MARGIN, 12, bold);
    y -= 20;
    header();
    if (section.lines.length === 0) {
      y -= 16;
      text("No lines.", MARGIN + 4, 9, regular, MUTED);
    }
    for (const l of section.lines) {
      if (room(15)) {
        text(`${section.supplier} (continued)`, MARGIN, 10, bold, MUTED);
        y -= 18;
        header();
      }
      y -= 15;
      let x = MARGIN + 4;
      for (const c of cols) {
        text(c.get(l), x, 9, regular, INK, c.w - 6);
        x += c.w;
      }
      page.drawLine({ start: { x: MARGIN, y: y - 4 }, end: { x: PAGE.width - MARGIN, y: y - 4 }, thickness: 0.4, color: RULE });
    }
  }
  return doc.save();
}
