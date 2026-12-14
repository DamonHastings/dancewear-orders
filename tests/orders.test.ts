import { execSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLoginToken, redeemLoginToken } from "@/lib/auth";
import { createItem, createWindow, listItems, type Item } from "@/lib/catalog";
import { db } from "@/lib/db";
import {
  adminSaveLines, adminSubmitOrder, approveOrder, assignItem, billApprovedOrders, billOrder, getLines, getOrCreateOrder, getOrder, markOrderPaid,
  listOrders, listRowProblem, pendingSupplierLines, quoteOrder, recordSubmission, requestChanges, saveFamilyLines, setOnHold, submitOrder, summaryLines,
  type LineInput,
} from "@/lib/orders";
import { catalogUnitPrice, salesTax, summarizeBySize } from "@/lib/pricing";
import { createFamily, getFamily, importRoster, parseRosterCsv } from "@/lib/roster";

const sql = db();
let windowId: string;
let tee: Item, acro: Item, jacket: Item;
let familyId: string, otherFamilyId: string;
let maya: string, sofia: string, ava: string;

beforeAll(() => {
  execSync("npx tsx scripts/migrate.ts", { env: { ...process.env }, stdio: "ignore" });
});

beforeEach(async () => {
  await sql`truncate order_events, order_lines, orders, supplier_submissions, item_sizes, items, order_windows, dancers, family_contacts, families, suppliers, login_tokens, rate_limits cascade`;
  const [ink] = await sql<{ id: string }[]>`insert into suppliers (name, submit_method, email) values ('InkMonkey', 'email', 'orders@inkmonkey.example') returning id`;
  const w = await createWindow({ slug: "t", title: "Test window", status: "open", closes_at: null, notes: null });
  windowId = w.id;
  const base = { style_code: null, supplier_url: null, image_url: null, colors: [] as string[], cost_cents: 0, printed_name: false,
    printed_name_fee_cents: 0, embroidery: false, embroidery_fee_cents: 0, sort: 0, active: true };
  await createItem(windowId, { ...base, name: "Studio T-shirt", supplier_id: ink.id, price_cents: 2000, printed_name: true, printed_name_fee_cents: 500 },
    { youth: ["S", "M"], adult: ["S", "XXL"] });
  await createItem(windowId, { ...base, name: "Cropped acro top", supplier_id: null, price_cents: 3000, colors: ["Black", "Pink"], sort: 1 },
    { youth: ["SC"], adult: ["SA"] });
  await createItem(windowId, { ...base, name: "Varsity jacket", supplier_id: null, price_cents: 6000, embroidery: true, embroidery_fee_cents: 1200, sort: 2 },
    { youth: ["7/8"], adult: ["M"] });
  [tee, acro, jacket] = await listItems(windowId);
  // Adult XXL tee costs $3 more.
  const xxl = tee.sizes.find((s) => s.label === "XXL")!;
  await sql`update item_sizes set price_cents = 2300 where id = ${xxl.id}`;
  [tee] = await listItems(windowId);

  await importRoster(parseRosterCsv(
    "Maya,Rodriguez,maria@example.com,Competition\nSofia,Rodriguez,maria@example.com;carlos@example.com,Junior\nAva,Chen,linda@example.com,Competition",
  ).rows);
  const ds = await sql<{ id: string; first_name: string; family_id: string }[]>`select id, first_name, family_id from dancers`;
  maya = ds.find((d) => d.first_name === "Maya")!.id;
  sofia = ds.find((d) => d.first_name === "Sofia")!.id;
  ava = ds.find((d) => d.first_name === "Ava")!.id;
  familyId = ds.find((d) => d.first_name === "Maya")!.family_id;
  otherFamilyId = ds.find((d) => d.first_name === "Ava")!.family_id;
});

afterAll(() => sql.end());

const size = (item: Item, group: "youth" | "adult", label: string) => item.sizes.find((s) => s.size_group === group && s.label === label)!.id;
const line = (over: Partial<LineInput> & Pick<LineInput, "dancer_id" | "item_id">): LineInput => ({
  size_id: null, color: null, qty: 1, printed_name: null, embroidery: false, embroidery_text: null, ...over,
});

describe("pricing helpers", () => {
  it("unit price = size override or base + printed name + embroidery", () => {
    const item = { price_cents: 2000, printed_name: true, printed_name_fee_cents: 500, embroidery: true, embroidery_fee_cents: 1200 };
    expect(catalogUnitPrice(item, null, { printed_name: null, embroidery: false })).toBe(2000);
    expect(catalogUnitPrice(item, { price_cents: 2300 }, { printed_name: "MAYA", embroidery: true })).toBe(2300 + 500 + 1200);
    expect(catalogUnitPrice({ ...item, printed_name: false }, null, { printed_name: "MAYA", embroidery: false })).toBe(2000);
  });

  it("summarizes item → size → qty with youth before adult", () => {
    const rows = summarizeBySize([
      { item: "Tee", size: "S", size_group: "adult", size_sort: 0, qty: 2 },
      { item: "Tee", size: "M", size_group: "youth", size_sort: 1, qty: 1 },
      { item: "Tee", size: "S", size_group: "youth", size_sort: 0, qty: 3 },
      { item: "Tee", size: null, size_group: null, size_sort: null, qty: 1 },
    ]);
    expect(rows[0].sizes.map((s) => `${s.group}:${s.label}=${s.qty}`)).toEqual(["adult:S=2", "youth:S=3", "youth:M=1", "null:Size TBD=1"]);
    expect(rows[0].total).toBe(7);
  });
});

describe("roster", () => {
  it("siblings sharing a parent email land in one family with both contacts", async () => {
    const f = (await getFamily(familyId))!;
    expect(f.dancers.map((d) => d.first_name).sort()).toEqual(["Maya", "Sofia"]);
    expect(f.contacts.map((c) => c.email).sort()).toEqual(["carlos@example.com", "maria@example.com"]);
  });

  it("re-importing updates instead of duplicating", async () => {
    const r = await importRoster(parseRosterCsv("Maya,Rodriguez,MARIA@example.com,Senior").rows);
    expect(r).toMatchObject({ families: 0, dancers: 0, updated: 1, linked: 0, problems: [] });
    const [{ team }] = await sql`select team from dancers where id = ${maya}`;
    expect(team).toBe("Senior");
  });

  it("adds emails to families that have none (paper-form families) instead of duplicating dancers", async () => {
    const [fam] = await sql<{ id: string }[]>`insert into families default values returning id`;
    const [zoe] = await sql<{ id: string }[]>`insert into dancers (family_id, first_name, last_name) values (${fam.id}, 'Zoe', 'Park') returning id`;
    await sql`insert into dancers (family_id, first_name, last_name) values (${fam.id}, 'Theo', 'Park')`;

    const r = await importRoster(parseRosterCsv("Dancer,Parent email,Team\nZOE PARK,jin@example.com,Mini\nTheo Park,jin@example.com;sam@example.com,").rows);
    expect(r).toMatchObject({ families: 0, dancers: 0, updated: 2, linked: 1, problems: [] });
    const f = (await getFamily(fam.id))!;
    expect(f.contacts.map((c) => c.email).sort()).toEqual(["jin@example.com", "sam@example.com"]);
    expect(f.dancers).toHaveLength(2);
    const [{ team }] = await sql`select team from dancers where id = ${zoe.id}`;
    expect(team).toBe("Mini");
  });

  it("asks a person about names it can't place", async () => {
    for (const fam of [1, 2]) {
      const [f] = await sql<{ id: string }[]>`insert into families default values returning id`;
      await sql`insert into dancers (family_id, first_name, last_name) values (${f.id}, 'Lee', ${fam === 1 ? "Kim" : "Kim"})`;
    }
    const r = await importRoster(parseRosterCsv("Lee,Kim,lee.parent@example.com\nMaya,Rodriguez,maria@example.com;linda@example.com").rows);
    expect(r.problems).toEqual([
      "Lee Kim matches 2 dancers; add lee.parent@example.com to the right family on the roster",
      "Maya Rodriguez: maria@example.com, linda@example.com belong to different families",
    ]);
    expect(r.families).toBe(0);
  });

  it("reports bad rows", () => {
    const { rows, errors } = parseRosterCsv("dancer_first,last,email\nMaya,R,not-an-email\n,X,a@b.co");
    expect(rows).toHaveLength(0);
    expect(errors).toHaveLength(2);
  });
});

describe("sign-in links", () => {
  it("work once, and unknown emails get a new family", async () => {
    const token = await createLoginToken("Maria@Example.com");
    expect(await redeemLoginToken(token)).toBe(familyId);
    expect(await redeemLoginToken(token)).toBeNull();

    const fresh = await createLoginToken("new.parent@example.com");
    const newFamily = await redeemLoginToken(fresh);
    expect(newFamily).toBeTruthy();
    expect(newFamily).not.toBe(familyId);
  });

  it("expire", async () => {
    const token = await createLoginToken("maria@example.com");
    await sql`update login_tokens set expires_at = now() - interval '1 minute'`;
    expect(await redeemLoginToken(token)).toBeNull();
  });
});

describe("family order flow", () => {
  it("one order covers every dancer in the family, through quote → changes → approve → bill → paid", async () => {
    const order = await getOrCreateOrder(windowId, familyId);
    expect((await getOrCreateOrder(windowId, familyId)).id).toBe(order.id);

    await saveFamilyLines(order.id, familyId, [
      line({ dancer_id: maya, item_id: tee.id, size_id: size(tee, "adult", "XXL"), printed_name: "MAYA" }),
      line({ dancer_id: maya, item_id: tee.id, size_id: size(tee, "youth", "M"), qty: 2 }),
      line({ dancer_id: sofia, item_id: acro.id, size_id: size(acro, "youth", "SC"), color: "Pink" }),
      line({ dancer_id: sofia, item_id: jacket.id, size_id: size(jacket, "youth", "7/8"), embroidery: true, embroidery_text: "Sofia" }),
    ]);
    await submitOrder(order.id, familyId);
    await expect(saveFamilyLines(order.id, familyId, [])).rejects.toThrow(/can't be changed/);

    const quoted = await quoteOrder(order.id, "Pickup at the studio.");
    // 23 + 5 (XXL, printed) + 2×20 (youth M) + 30 (acro) + 60 + 12 (jacket, embroidered)
    // plus 9.25% sales tax: $170.00 → $15.73
    expect(quoted.tax_cents).toBe(1573);
    expect(quoted.total_cents).toBe(2800 + 4000 + 3000 + 7200 + 1573);
    expect(quoted.status).toBe("quoted");

    await requestChanges(order.id, familyId, "Make Maya's youth tees qty 1 please");
    const lines = await getLines(order.id);
    const youthTee = lines.find((l) => l.size_label === "M")!;
    await saveFamilyLines(order.id, familyId, lines.map((l) => ({
      id: l.id, dancer_id: l.dancer_id, item_id: l.item_id, size_id: l.size_id, color: l.color,
      qty: l.id === youthTee.id ? 1 : l.qty, printed_name: l.printed_name, embroidery: l.embroidery, embroidery_text: l.embroidery_text,
    })));
    const after = await getLines(order.id);
    expect(after.find((l) => l.id === youthTee.id)!.unit_price_cents).toBeNull(); // changed → re-priced
    expect(after.find((l) => l.size_label === "XXL")!.unit_price_cents).toBe(2800); // untouched keeps its price

    await submitOrder(order.id, familyId);
    expect((await quoteOrder(order.id, null)).total_cents).toBe(15000 + salesTax(15000, 9.25));
    await expect(billOrder(order.id)).rejects.toThrow(/approved/);
    await approveOrder(order.id, familyId, "Maria Rodriguez");
    const billed = (await getOrder(order.id))!;
    expect(billed.status).toBe("billed"); // no studio step in between
    expect(billed.billed_at).not.toBeNull();
    const kinds = (await sql<{ kind: string }[]>`select kind from order_events where order_id = ${order.id}`).map((e) => e.kind);
    expect(kinds.filter((k) => k === "approved" || k === "billed").sort()).toEqual(["approved", "billed"]);
    expect(await markOrderPaid(order.id, { method: "venmo_manual", ref: "v123" })).toEqual({ ok: true });
    expect(await markOrderPaid(order.id, { method: "venmo_manual" })).toEqual({ ok: false, reason: "already_paid" });
    expect((await getOrder(order.id))!.approver_name).toBe("Maria Rodriguez");
  });

  it("can't submit without sizes or add another family's dancer; a missing color is the item's first", async () => {
    const order = await getOrCreateOrder(windowId, familyId);
    await saveFamilyLines(order.id, familyId, [line({ dancer_id: maya, item_id: acro.id })]);
    expect((await getLines(order.id))[0].color).toBe("Black");
    await expect(submitOrder(order.id, familyId)).rejects.toThrow(/size/);
    await expect(saveFamilyLines(order.id, familyId, [line({ dancer_id: ava, item_id: tee.id })])).rejects.toThrow(/isn't in this family/);
    await expect(saveFamilyLines(order.id, familyId, [line({ dancer_id: maya, item_id: tee.id, size_id: size(acro, "adult", "SA") })])).rejects.toThrow(/size/);
    await expect(saveFamilyLines(order.id, otherFamilyId, [])).rejects.toThrow(/not found/);
  });
});

describe("studio assignments", () => {
  it("required items can be sized but not removed; duplicates and billed orders are skipped", async () => {
    const r = await assignItem({ windowId, itemId: jacket.id, dancerIds: [maya, sofia, ava], sizeId: null, required: true });
    expect(r).toEqual({ added: 3, skipped: 0 });
    expect(await assignItem({ windowId, itemId: jacket.id, dancerIds: [maya], sizeId: null, required: true })).toEqual({ added: 0, skipped: 1 });

    const order = await getOrCreateOrder(windowId, familyId);
    const lines = await getLines(order.id);
    await expect(saveFamilyLines(order.id, familyId, [])).rejects.toThrow(/Required/);
    await expect(submitOrder(order.id, familyId)).rejects.toThrow(/size/);
    await saveFamilyLines(order.id, familyId, lines.map((l) => line({ id: l.id, dancer_id: l.dancer_id, item_id: l.item_id, size_id: size(jacket, "youth", "7/8") })));
    await submitOrder(order.id, familyId);

    // Ava's family gets billed; a new assignment skips them.
    const avaOrder = await getOrCreateOrder(windowId, otherFamilyId);
    const avaLines = await getLines(avaOrder.id);
    await adminSaveLines(avaOrder.id, avaLines.map((l) => ({ ...line({ id: l.id, dancer_id: l.dancer_id, item_id: l.item_id, size_id: size(jacket, "adult", "M") }), unit_price_cents: null, required: true })));
    await quoteOrder(avaOrder.id, null);
    await approveOrder(avaOrder.id, otherFamilyId, "Linda Chen");
    expect(await assignItem({ windowId, itemId: tee.id, dancerIds: [ava], sizeId: null, required: false })).toEqual({ added: 0, skipped: 1 });
  });

  it("admin edits after approval send the order back for re-approval", async () => {
    const order = await getOrCreateOrder(windowId, familyId);
    await saveFamilyLines(order.id, familyId, [line({ dancer_id: maya, item_id: tee.id, size_id: size(tee, "youth", "S") })]);
    await submitOrder(order.id, familyId);
    await quoteOrder(order.id, null);
    await approveOrder(order.id, familyId, "Maria");
    await expect(adminSaveLines(order.id, [])).rejects.toThrow(/billed/);
    await sql`update orders set status = 'approved', billed_at = null where id = ${order.id}`; // approved before approval billed on its own
    const [l] = await getLines(order.id);
    await adminSaveLines(order.id, [{ ...line({ id: l.id, dancer_id: maya, item_id: tee.id, size_id: l.size_id }), unit_price_cents: 1500, required: false }]);
    expect((await getOrder(order.id))!.status).toBe("quoted");
  });
});

describe("billing orders approved earlier", () => {
  it("bills each approved order once and leaves the rest alone", async () => {
    const approved = await getOrCreateOrder(windowId, familyId);
    const draft = await getOrCreateOrder(windowId, otherFamilyId);
    await sql`update orders set status = 'approved', approved_at = now(), approver_name = 'Maria' where id = ${approved.id}`;

    expect(await billApprovedOrders(windowId)).toEqual([approved.id]);
    const o = (await getOrder(approved.id))!;
    expect([o.status, o.approver_name]).toEqual(["billed", "Maria"]);
    expect(o.billed_at).not.toBeNull();
    expect((await getOrder(draft.id))!.status).toBe("draft");
    expect(await billApprovedOrders(windowId)).toEqual([]);
  });
});

describe("summaries and supplier submissions", () => {
  async function paidOrder(fid: string, lines: LineInput[]) {
    const o = await getOrCreateOrder(windowId, fid);
    await saveFamilyLines(o.id, fid, lines);
    await submitOrder(o.id, fid);
    await quoteOrder(o.id, null);
    await approveOrder(o.id, fid, "Parent");
    await markOrderPaid(o.id, { method: "paypal_link" });
    return o.id;
  }

  it("totals by size and sends each paid line to the supplier exactly once", async () => {
    const a = await paidOrder(familyId, [
      line({ dancer_id: maya, item_id: tee.id, size_id: size(tee, "youth", "S"), printed_name: "MAYA" }),
      line({ dancer_id: sofia, item_id: tee.id, size_id: size(tee, "youth", "S"), qty: 2 }),
      line({ dancer_id: sofia, item_id: acro.id, size_id: size(acro, "youth", "SC"), color: "Black" }),
    ]);
    const b = await paidOrder(otherFamilyId, [line({ dancer_id: ava, item_id: tee.id, size_id: size(tee, "adult", "S") })]);

    const summary = summarizeBySize(await summaryLines(windowId, ["paid"]));
    const teeRow = summary.find((r) => r.item === "Studio T-shirt")!;
    expect(teeRow.sizes.map((s) => `${s.group}:${s.label}=${s.qty}`)).toEqual(["adult:S=1", "youth:S=3"]);

    const inkId = tee.supplier_id!;
    const pending = await pendingSupplierLines(windowId, inkId);
    expect(pending).toHaveLength(3);
    expect(pending.find((p) => p.printed_name === "MAYA")).toBeTruthy();
    const first = await recordSubmission({ windowId, supplierId: inkId, lineIds: pending.map((p) => p.id), method: "email", recipient: "orders@inkmonkey.example" });
    expect(first.lines).toBe(3);
    const again = await recordSubmission({ windowId, supplierId: inkId, lineIds: pending.map((p) => p.id), method: "email", recipient: null });
    expect(again.lines).toBe(0);
    expect(await pendingSupplierLines(windowId, inkId)).toHaveLength(0);
    // Order A still has its acro top to order (no supplier yet), so it stays "paid"; Ava's is fully ordered.
    expect((await getOrder(a))!.status).toBe("paid");
    expect((await getOrder(b))!.status).toBe("ordered");
  });

  it("holds an order back from the send-all list, and lists what's missing", async () => {
    const order = await getOrCreateOrder(windowId, familyId);
    await saveFamilyLines(order.id, familyId, [
      line({ dancer_id: maya, item_id: tee.id, size_id: size(tee, "youth", "M") }),
      line({ dancer_id: sofia, item_id: acro.id }), // no size yet
    ]);
    let [row] = await listOrders(windowId, "all");
    expect(listRowProblem(row)).toBe("1 item without a size");
    await setOnHold(order.id, true);
    await setOnHold(order.id, true); // no second event
    expect((await getOrder(order.id))!.on_hold).toBe(true);
    expect((await listOrders(windowId, "held")).map((o) => o.id)).toEqual([order.id]);
    await setOnHold(order.id, false);
    [row] = await listOrders(windowId, ["draft", "submitted"]);
    expect(row.on_hold).toBe(false);
    const kinds = (await sql<{ kind: string }[]>`select kind from order_events where order_id = ${order.id} order by created_at`).map((e) => e.kind);
    expect(kinds).toEqual(["held", "released"]);
  });

  it("the studio can submit an order it started, once every line has a size", async () => {
    const order = await getOrCreateOrder(windowId, familyId);
    await expect(adminSubmitOrder(order.id)).rejects.toThrow(/at least one item/);
    await adminSaveLines(order.id, [{ ...line({ dancer_id: maya, item_id: tee.id }), unit_price_cents: null, required: false }]);
    await expect(adminSubmitOrder(order.id)).rejects.toThrow(/size/);
    const [l] = await getLines(order.id);
    await adminSaveLines(order.id, [{ ...line({ id: l.id, dancer_id: maya, item_id: tee.id, size_id: size(tee, "youth", "M") }), unit_price_cents: null, required: false }]);
    await adminSubmitOrder(order.id);
    expect((await getOrder(order.id))!.status).toBe("submitted");
    await expect(adminSubmitOrder(order.id)).rejects.toThrow(/already submitted/);
  });

  it("adds a family by hand with its dancers and emails", async () => {
    const id = await createFamily({
      name: null, emails: ["Kim@Example.com"],
      dancers: [{ first_name: "Lena", last_name: "Kim", nickname: "Lee", team: "Mini" }, { first_name: " ", last_name: "" }],
    });
    const f = (await getFamily(id))!;
    expect(f.contacts.map((c) => c.email)).toEqual(["kim@example.com"]);
    expect(f.dancers).toMatchObject([{ first_name: "Lena", nickname: "Lee", team: "Mini", added_by: "admin" }]);
    await expect(createFamily({ name: "X", emails: [], dancers: [] })).rejects.toThrow(/dancer/);
    await expect(createFamily({ name: "Y", emails: ["maria@example.com"], dancers: [{ first_name: "Z", last_name: "" }] })).rejects.toThrow(/another family/);
    expect(await sql`select 1 from families where name = 'Y'`).toHaveLength(0); // rolled back
  });
});
