import { describe, expect, it } from "vitest";
import { buildReview, destinationFor, matchDancer, matchItem, matchSize, type CatalogItem, type ExtractedForm, type ExtractedLine, type RosterDancer } from "@/lib/form-match";

const size = (id: string, label: string, size_group: "youth" | "adult") => ({ id, label, size_group });
const tee: CatalogItem = {
  id: "tee", name: "Studio T-shirt", style_code: null, colors: [], printed_name: true, embroidery: false,
  sizes: [size("ty-s", "S", "youth"), size("ty-m", "M", "youth"), size("ta-s", "S", "adult"), size("ta-xl", "XL", "adult")],
};
const jersey: CatalogItem = {
  id: "jersey", name: "Baseball jersey", style_code: "AH9224", colors: [], printed_name: false, embroidery: false,
  sizes: [size("j-sc", "SC", "youth"), size("j-mc", "MC", "youth"), size("j-sa", "SA", "adult")],
};
const top: CatalogItem = {
  id: "top", name: "Cropped acro top", style_code: "MT12825", colors: ["Black", "Navy"], printed_name: false, embroidery: false,
  sizes: [size("t-mc", "MC", "youth")],
};
const items = [tee, jersey, top];

const roster: RosterDancer[] = [
  { id: "maya", family_id: "rodriguez", first_name: "Maya", last_name: "Rodriguez", team: "Competition", family_label: "Rodriguez family", emails: ["maria@example.com"] },
  { id: "sofia", family_id: "rodriguez", first_name: "Sofía", last_name: "Rodriguez", team: "Junior", family_label: "Rodriguez family", emails: ["maria@example.com"] },
  { id: "ava", family_id: "chen", first_name: "Ava", last_name: "Chen", team: null, family_label: "Chen family", emails: ["linda@example.com"] },
];

const line = (over: Partial<ExtractedLine> = {}): ExtractedLine => ({
  item: "Studio T-shirt", item_as_written: "Studio T-shirt", size_group: "youth", size: "M", color: null, qty: 1,
  printed_name: null, embroidery_text: null, unclear: false, note: null, ...over,
});
const form = (over: Partial<ExtractedForm> = {}): ExtractedForm => ({
  pages: [1], dancer_first_name: "Maya", dancer_last_name: "Rodriguez", parent_name: null, parent_email: null, team: null, lines: [line()], notes: null, ...over,
});

describe("matchSize", () => {
  it("uses the size row to tell youth S from adult S", () => {
    expect(matchSize(tee, "S", "youth")?.id).toBe("ty-s");
    expect(matchSize(tee, "s", "adult")?.id).toBe("ta-s");
  });
  it("takes a size that exists in only one row even if the row was misread", () => {
    expect(matchSize(tee, "XL", "youth")?.id).toBe("ta-xl");
  });
  it("matches the form's child/adult codes (S in the youth row = SC)", () => {
    expect(matchSize(jersey, "S", "youth")?.id).toBe("j-sc");
    expect(matchSize(jersey, "M C", "unknown")?.id).toBe("j-mc");
  });
  it("returns nothing for blank or unknown sizes", () => {
    expect(matchSize(tee, null, "youth")).toBeNull();
    expect(matchSize(tee, "XXXL", "adult")).toBeNull();
  });
});

describe("matchItem", () => {
  it("finds catalog items by name, written name, or style code", () => {
    expect(matchItem(items, { item: "Studio T-shirt", item_as_written: "" })?.id).toBe("tee");
    expect(matchItem(items, { item: "Other", item_as_written: "studio t-shirt" })?.id).toBe("tee");
    expect(matchItem(items, { item: "Other", item_as_written: "Jersey AH 9224" })?.id).toBe("jersey");
    expect(matchItem(items, { item: "Other", item_as_written: "Tutu" })).toBeNull();
  });
});

describe("matchDancer", () => {
  it("matches names ignoring case and accents", () => {
    expect(matchDancer(roster, { dancer_first_name: "SOFIA", dancer_last_name: "rodriguez", parent_email: null })).toMatchObject({ match: "exact", dancer: { id: "sofia" } });
  });
  it("suggests a close spelling as a likely match", () => {
    expect(matchDancer(roster, { dancer_first_name: "Maya", dancer_last_name: "Rodriquez", parent_email: null })).toMatchObject({ match: "likely", dancer: { id: "maya" } });
  });
  it("uses the parent email when the last name is missing", () => {
    expect(matchDancer(roster, { dancer_first_name: "Ava", dancer_last_name: "", parent_email: "Linda@Example.com" })).toMatchObject({ match: "exact", dancer: { id: "ava" } });
  });
  it("finds no one for a new dancer", () => {
    expect(matchDancer(roster, { dancer_first_name: "Zoe", dancer_last_name: "Okafor", parent_email: null })).toEqual({ dancer: null, match: "none" });
  });
  it("matches the name a dancer goes by", () => {
    const withNick: RosterDancer[] = [...roster, { id: "ceci", family_id: "brown", first_name: "Cecilia", last_name: "Brown", nickname: "Ceci", team: null, family_label: "Brown family", emails: [] }];
    expect(matchDancer(withNick, { dancer_first_name: "Ceci", dancer_last_name: "Brown", parent_email: null })).toMatchObject({ match: "exact", dancer: { id: "ceci" } });
    expect(matchDancer(withNick, { dancer_first_name: "Ceci", dancer_last_name: "Browne", parent_email: null })).toMatchObject({ match: "likely", dancer: { id: "ceci" } });
  });
});

describe("buildReview", () => {
  it("prefills a roster dancer and matched lines", () => {
    const [r] = buildReview([form({ lines: [line({ printed_name: "MAYA", qty: 2 })] })], items, roster);
    expect(r.include).toBe(true);
    expect(r.dancer).toEqual({ mode: "existing", dancer_id: "maya" });
    expect(r.lines[0]).toMatchObject({ include: true, item_id: "tee", size_id: "ty-m", qty: 2, printed_name: "MAYA", warnings: [] });
    expect(r.lines[0].read_as).toContain("youth M");
  });

  it("flags lines that need a person to check", () => {
    const [r] = buildReview(
      [form({ lines: [
        line({ item: "Other", item_as_written: "Tutu" }),
        line({ size: "XXXL", size_group: "adult" }),
        line({ item: "Cropped acro top", item_as_written: "Acro top", size: "MC", color: null }),
        line({ unclear: true, note: "circle between M and L" }),
        line({ qty: 40 }),
      ] })],
      items,
      roster,
    );
    expect(r.lines[0]).toMatchObject({ include: false, item_id: "" });
    expect(r.lines[0].warnings[0]).toContain("Not in the catalog");
    expect(r.lines[1].warnings).toContain(`Size "XXXL" isn't one of this item's sizes`);
    expect(r.lines[2].color).toBe("Black"); // defaults to the first color
    expect(r.lines[2].warnings).toContain("No color marked, so it's Black");
    expect(r.lines[3].warnings).toContain("Hard to read: circle between M and L");
    expect(r.lines[4]).toMatchObject({ qty: 20 });
  });

  it("sets up a new dancer from the form", () => {
    const [withEmail, without] = buildReview(
      [
        form({ dancer_first_name: "Zoe", dancer_last_name: "Okafor", parent_email: " Ada@Example.com ", parent_name: "Ada Okafor", team: "Teen" }),
        form({ dancer_first_name: "Zoe", dancer_last_name: "Okafor" }),
      ],
      items,
      roster,
    );
    expect(withEmail.dancer).toEqual({ mode: "new", first_name: "Zoe", last_name: "Okafor", parent_email: "ada@example.com", parent_name: "Ada Okafor", team: "Teen", family: "new" });
    expect(withEmail.include).toBe(true);
    // Same name on a second form is flagged as a repeat, not a sibling.
    expect(without.include).toBe(false);
  });
});

describe("several dancers in one PDF", () => {
  const ctx = {
    orders: {
      rodriguez: { code: "ROD1", status: "ordered", label: "ordered" },
      chen: { code: "CHE1", status: "submitted", label: "submitted" },
    },
    lines: { ava: [{ item_id: "tee", size_id: "ty-m" }] },
  };

  it("sends each dancer's form to their own family's order", () => {
    const reviews = buildReview(
      [
        form({ pages: [1], dancer_first_name: "Ava", dancer_last_name: "Chen", lines: [line({ size: "S" })] }),
        form({ pages: [2], dancer_first_name: "Zoe", dancer_last_name: "Park", parent_email: "jin@example.com" }),
        form({ pages: [3], dancer_first_name: "Theo", dancer_last_name: "Park", parent_email: "jin@example.com" }),
      ],
      items, roster, ctx,
    );
    expect(reviews.map((r) => r.dancer.mode === "existing" ? r.dancer.dancer_id : r.dancer.first_name)).toEqual(["ava", "Zoe", "Theo"]);
    expect(destinationFor(reviews[0].dancer, roster, ctx)).toEqual({ ok: true, text: "Adds to the Chen family order #CHE1 (submitted)" });
    expect(destinationFor(reviews[1].dancer, roster, ctx).text).toBe("New family for jin@example.com, with a new order");
    expect(reviews.every((r) => r.include)).toBe(true);
  });

  it("puts a new dancer in the family that has their parent email", () => {
    const [lia] = buildReview([form({ dancer_first_name: "Lia", dancer_last_name: "Chen", parent_email: "Linda@example.com " })], items, roster, ctx);
    expect(lia.dancer).toMatchObject({ mode: "new", family: "chen" });
  });

  it("adds a new dancer to a family picked by hand", () => {
    expect(destinationFor({ mode: "new", first_name: "Lia", last_name: "Chen", parent_email: "", parent_name: "", team: "", family: "chen" }, roster, ctx))
      .toEqual({ ok: true, text: "Adds to the Chen family order #CHE1 (submitted)" });
  });

  it("unticks forms whose order is already too far along", () => {
    const [maya] = buildReview([form()], items, roster, ctx);
    expect(maya.include).toBe(false);
    expect(destinationFor(maya.dancer, roster, ctx)).toEqual({ ok: false, text: "Rodriguez family order #ROD1 is already ordered, so this form will be skipped" });
  });

  it("unticks items already on the dancer's order", () => {
    const [ava] = buildReview([form({ dancer_first_name: "Ava", dancer_last_name: "Chen", lines: [line(), line({ size: "S" })] })], items, roster, ctx);
    expect(ava.lines[0]).toMatchObject({ include: false, warnings: ["Already on Ava's order"] });
    expect(ava.lines[1].include).toBe(true);
  });

  it("flags the same dancer on two forms and keeps only the first ticked", () => {
    const [first, again] = buildReview(
      [form({ pages: [1], dancer_first_name: "Ava", dancer_last_name: "Chen", lines: [line({ size: "S" })] }), form({ pages: [5], dancer_first_name: "AVA", dancer_last_name: "chen", lines: [line({ size: "S" })] })],
      items, roster, ctx,
    );
    expect(first.include).toBe(true);
    expect(first.warnings).toEqual(["AVA chen is also on page 5."]);
    expect(again.include).toBe(false);
    expect(again.warnings[0]).toContain("is also on page 1");
  });
});

describe("forms without parent emails", () => {
  it("imports new dancers with no email into a new family", () => {
    const [zoe] = buildReview([form({ dancer_first_name: "Zoe", dancer_last_name: "Park" })], items, roster);
    expect(zoe.include).toBe(true);
    expect(zoe.dancer).toMatchObject({ mode: "new", parent_email: "", family: "new" });
    expect(destinationFor(zoe.dancer, roster, { orders: {}, lines: {} }).text).toContain("No parent email yet");
  });

  it("suggests one family for new dancers with the same last name", () => {
    const reviews = buildReview(
      [
        form({ pages: [1], dancer_first_name: "Zoe", dancer_last_name: "Park" }),
        form({ pages: [2], dancer_first_name: "Ava", dancer_last_name: "Chen" }),
        form({ pages: [3], dancer_first_name: "Theo", dancer_last_name: "PARK" }),
        form({ pages: [4], dancer_first_name: "Ida", dancer_last_name: "Park", parent_email: "other@example.com" }),
        form({ pages: [5], dancer_first_name: "Max", dancer_last_name: "Lee" }),
      ],
      items, roster,
    );
    const [zoe, , theo, ida, max] = reviews;
    expect(zoe.dancer).toMatchObject({ family: "new" });
    expect(theo.dancer).toMatchObject({ family: "form:0" });
    expect(theo.warnings[0]).toContain("Put in one family with Zoe Park");
    expect(destinationFor(theo.dancer, roster, { orders: {}, lines: {} }, reviews).text).toBe("Joins Zoe Park's new family (page 1), on one shared order");
    // An email that doesn't match keeps them apart... unless Zoe had none: then it's still a suggestion.
    expect(ida.dancer).toMatchObject({ family: "form:0" });
    expect(max.dancer).toMatchObject({ family: "new" });
  });
});
