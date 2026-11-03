import "server-only";
import { isEmail, normalizeEmail } from "./text";
import { db } from "./db";

export type Dancer = {
  id: string;
  family_id: string;
  first_name: string;
  last_name: string;
  team: string | null;
  added_by: "admin" | "family";
};

export type FamilyContact = { id: string; family_id: string; email: string; name: string | null };

export type Family = {
  id: string;
  name: string | null;
  contacts: FamilyContact[];
  dancers: Dancer[];
};

export function dancerName(d: Pick<Dancer, "first_name" | "last_name">): string {
  return [d.first_name, d.last_name].filter(Boolean).join(" ");
}

/** "Rodriguez family", from the family name or the first dancer's last name. */
export function familyLabel(f: Pick<Family, "name" | "dancers" | "contacts">): string {
  if (f.name) return f.name;
  const last = f.dancers.find((d) => d.last_name)?.last_name;
  if (last) return `${last} family`;
  return f.contacts[0]?.email ?? "Family";
}

export async function getFamily(id: string): Promise<Family | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sql = db();
  const [f] = await sql<{ id: string; name: string | null }[]>`select id, name from families where id = ${id}`;
  if (!f) return null;
  const [contacts, dancers] = await Promise.all([
    sql<FamilyContact[]>`select * from family_contacts where family_id = ${id} order by email`,
    sql<Dancer[]>`select * from dancers where family_id = ${id} order by first_name`,
  ]);
  return { ...f, contacts, dancers };
}

export async function listFamilies(): Promise<Family[]> {
  const sql = db();
  const [families, contacts, dancers] = await Promise.all([
    sql<{ id: string; name: string | null }[]>`select id, name from families order by created_at`,
    sql<FamilyContact[]>`select * from family_contacts order by email`,
    sql<Dancer[]>`select * from dancers order by first_name`,
  ]);
  return families
    .map((f) => ({ ...f, contacts: contacts.filter((c) => c.family_id === f.id), dancers: dancers.filter((d) => d.family_id === f.id) }))
    .sort((a, b) => familyLabel(a).localeCompare(familyLabel(b)));
}

export async function listDancers(): Promise<(Dancer & { family_label: string })[]> {
  const families = await listFamilies();
  return families
    .flatMap((f) => f.dancers.map((d) => ({ ...d, family_label: familyLabel(f) })))
    .sort((a, b) => dancerName(a).localeCompare(dancerName(b)));
}

export async function listTeams(): Promise<string[]> {
  const rows = await db()<{ team: string }[]>`select distinct team from dancers where team is not null and team <> '' order by team`;
  return rows.map((r) => r.team);
}

export async function addDancer(familyId: string, input: { first_name: string; last_name: string; team?: string | null }, addedBy: "admin" | "family") {
  const first = input.first_name.trim();
  if (!first) throw new Error("First name is required");
  const [d] = await db()<Dancer[]>`
    insert into dancers (family_id, first_name, last_name, team, added_by)
    values (${familyId}, ${first}, ${input.last_name.trim()}, ${input.team?.trim() || null}, ${addedBy})
    returning *`;
  return d;
}

export async function updateDancer(id: string, input: { first_name: string; last_name: string; team: string | null }) {
  await db()`
    update dancers set first_name = ${input.first_name.trim()}, last_name = ${input.last_name.trim()}, team = ${input.team?.trim() || null}
    where id = ${id}`;
}

export async function updateFamily(id: string, input: { name: string | null; emails: string[] }) {
  await db().begin(async (sql) => {
    await sql`update families set name = ${input.name} where id = ${id}`;
    const emails = [...new Set(input.emails.map(normalizeEmail).filter(Boolean))];
    if (emails.length === 0) throw new Error("A family needs at least one email");
    await sql`delete from family_contacts where family_id = ${id} and not (email = any(${emails}::text[]))`;
    for (const e of emails) {
      const [taken] = await sql<{ family_id: string }[]>`select family_id from family_contacts where email = ${e}`;
      if (taken && taken.family_id !== id) throw new Error(`${e} already belongs to another family`);
      if (!taken) await sql`insert into family_contacts (family_id, email) values (${id}, ${e})`;
    }
  });
}

export type RosterRow = { first_name: string; last_name: string; team: string | null; emails: string[]; parent_name: string | null };

/**
 * Parse a roster CSV: dancer_first, dancer_last, parent_email(s), team, parent_name.
 * Multiple emails can be separated by ";" or spaces. A header row is skipped.
 */
export function parseRosterCsv(text: string): { rows: RosterRow[]; errors: string[] } {
  const rows: RosterRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  lines.forEach((line, i) => {
    const cols = splitCsvLine(line).map((c) => c.trim());
    if (i === 0 && /first|dancer|name/i.test(cols[0] ?? "") && !cols.some((c) => c.includes("@"))) return; // header
    const [first, last, emailCol, team, parentName] = cols;
    const emails = (emailCol ?? "").split(/[;\s]+/).map(normalizeEmail).filter(Boolean);
    if (!first || emails.length === 0) {
      errors.push(`Line ${i + 1}: needs at least a dancer first name and a parent email`);
      return;
    }
    if (emails.some((e) => !isEmail(e))) {
      errors.push(`Line ${i + 1}: "${emailCol}" isn't a valid email`);
      return;
    }
    rows.push({ first_name: first, last_name: last ?? "", team: team || null, emails, parent_name: parentName || null });
  });
  return { rows, errors };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Import roster rows. Dancers who share any parent email land in the same
 * family; an existing dancer (same family + first + last name) is updated,
 * not duplicated. Returns counts.
 */
export async function importRoster(rows: RosterRow[]): Promise<{ families: number; dancers: number; updated: number }> {
  return (await db().begin(async (sql) => {
    let families = 0, dancers = 0, updated = 0;
    for (const r of rows) {
      const found = await sql<{ family_id: string }[]>`select family_id from family_contacts where email = any(${r.emails}::text[]) limit 1`;
      let familyId = found[0]?.family_id;
      if (!familyId) {
        const [f] = await sql<{ id: string }[]>`insert into families default values returning id`;
        familyId = f.id;
        families++;
      }
      for (const e of r.emails) {
        await sql`
          insert into family_contacts (family_id, email, name) values (${familyId}, ${e}, ${r.parent_name})
          on conflict (email) do nothing`;
      }
      const [existing] = await sql<{ id: string }[]>`
        select id from dancers where family_id = ${familyId}
          and lower(first_name) = lower(${r.first_name}) and lower(last_name) = lower(${r.last_name})`;
      if (existing) {
        await sql`update dancers set team = coalesce(${r.team}, team) where id = ${existing.id}`;
        updated++;
      } else {
        await sql`insert into dancers (family_id, first_name, last_name, team) values (${familyId}, ${r.first_name}, ${r.last_name}, ${r.team})`;
        dancers++;
      }
    }
    return { families, dancers, updated };
  })) as { families: number; dancers: number; updated: number };
}
