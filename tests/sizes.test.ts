import { describe, expect, it } from "vitest";
import { parseSizeList } from "@/lib/catalog";

describe("parseSizeList", () => {
  it("splits on commas, semicolons and new lines, keeping multi-word sizes", () => {
    expect(parseSizeList("XS, S,M ;L\nXL")).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(parseSizeList("One size")).toEqual(["One size"]);
    expect(parseSizeList("  5/6 ,  7/8, 5/6,, ")).toEqual(["5/6", "7/8"]);
  });
});
