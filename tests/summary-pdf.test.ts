import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderSummaryPdf, type PdfLine } from "@/lib/summary-pdf";

const base = { orgName: "Stambusky Studios", windowTitle: "Fall 2026 dancewear", filterLabel: "Paid", generatedAt: "December 2, 2026" };
const line = (i: number, over: Partial<PdfLine> = {}): PdfLine => ({
  order: `ORD${i}`, dancer: `Dancer ${i}`, item: "Studio T-shirt", size_group: "youth", size: "M", color: null, qty: 1, printed_name: null, embroidery: null, ...over,
});

describe("renderSummaryPdf", () => {
  it("gives each supplier its own pages and continues long lists onto new pages", async () => {
    const bytes = await renderSummaryPdf({
      ...base,
      sections: [
        { supplier: "InkMonkey", totals: [{ item: "Studio T-shirt", size: "M", size_group: "youth", size_sort: 1, qty: 120 }], lines: Array.from({ length: 120 }, (_, i) => line(i)) },
        { supplier: "Weissman", totals: [{ item: "Leggings", size: "MC", size_group: "youth", size_sort: 1, qty: 1 }], lines: [line(1, { item: "Leggings", size: "MC" })] },
      ],
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(4); // InkMonkey spills over 3+ pages, Weissman starts fresh
    expect(doc.getTitle()).toBe("Fall 2026 dancewear: supplier summary");
  });

  it("doesn't break on names the PDF font can't draw", async () => {
    const bytes = await renderSummaryPdf({
      ...base,
      sections: [{ supplier: "Amazon", totals: [], lines: [line(1, { dancer: "Zoë 李 Nguyễn 💃", printed_name: "ZOË", color: "Navy “blue”" })] }],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("still makes a page when nothing is ordered", async () => {
    const bytes = await renderSummaryPdf({ ...base, sections: [] });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
