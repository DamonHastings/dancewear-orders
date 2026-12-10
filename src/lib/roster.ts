import "server-only";
import { isEmail, normalizeEmail } from "./text";
import type { Tx } from "./catalog";
import { db } from "./db";
export { callName } from "./builder";

export type Dancer = {
  id: string;
  family_id: string;
  first_name: string;
  last_name: string;
  /** What they go by, if not their first name. */
  nickname: string | null;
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

/** Official name, with the nickname if there is one: "Cecilia (Ceci) Brown". */
export function dancerName(d: Pick<Dancer, "first_name" | "last_name"> & { nickname?: string | null }): string {
  const nick = d.nickname?.trim();
  const first = nick && nick.toLowerCase() !== d.first_name.trim().toLowerCase() ? `${d.first_name} (${nick})` : d.first_name;
  return [first, d.last_name].filter(Boolean).join(" ");
}

/** "Geneva (Eva)" or 'Eveline "Evie"' into a first name and a nickname. */
export function splitNickname(first: string): { first_name: string; nickname: string | null } {
  const m = first.trim().match(/^(.+?)\s*(?:\((.+?)\)|["“”'‘’](.+?)["“”'‘’])\s*$/);
  if (!m) return { first_name: first.trim(), nickname: null };
  return { first_name: m[1].trim(), nickname: (m[2] ?? m[3]).trim() || null };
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

export async function addDancer(
  familyId: string,
  input: { first_name: string; last_name: string; nickname?: string | null; team?: string | null },
  addedBy: "admin" | "family",
) {
  const first = input.first_name.trim();
  if (!first) throw new Error("First name is required");
  const [d] = await db()<Dancer[]>`
    insert into dancers (family_id, first_name, last_name, nickname, team, added_by)
    values (${familyId}, ${first}, ${input.last_name.trim()}, ${input.nickname?.trim() || null}, ${input.team?.trim() || null}, ${addedBy})
    returning *`;
  return d;
}

export type NewDancer = { first_name: string; last_name: string; nickname?: string | null; team?: string | null };

/** A family added by hand in admin: optional name and parent emails, and its dancers. */
export async function createFamily(input: { name: string | null; emails: string[]; dancers: NewDancer[] }): Promise<string> {
  const dancers = input.dancers.filter((d) => d.first_name.trim());
  if (dancers.length === 0) throw new Error("Add at least one dancer");
  return (await db().begin(async (sql) => {
    const [f] = await sql<{ id: string }[]>`insert into families (name) values (${input.name?.trim() || null}) returning id`;
    await replaceEmails(sql, f.id, input.emails);
    for (const d of dancers) {
      await sql`
        insert into dancers (family_id, first_name, last_name, nickname, team, added_by)
        values (${f.id}, ${d.first_name.trim()}, ${d.last_name.trim()}, ${d.nickname?.trim() || null}, ${d.team?.trim() || null}, 'admin')`;
    }
    return f.id;
  })) as string;
}

export async function updateDancer(id: string, input: { first_name: string; last_name: string; nickname: string | null; team: string | null }) {
  await db()`
    update dancers set first_name = ${input.first_name.trim()}, last_name = ${input.last_name.trim()},
      nickname = ${input.nickname?.trim() || null}, team = ${input.team?.trim() || null}
    where id = ${id}`;
}

export async function updateFamily(id: string, input: { name: string | null; emails: string[] }) {
  await db().begin(async (sql) => {
    await sql`update families set name = ${input.name} where id = ${id}`;
    await replaceEmails(sql, id, input.emails);
  });
}

/** Set a family's parent emails, leaving everything else alone (the roster table's inline edit). */
export async function setFamilyEmails(id: string, emails: string[]) {
  await db().begin(async (sql) => {
    const [f] = await sql`select 1 from families where id = ${id}`;
    if (!f) throw new Error("That family no longer exists");
    await replaceEmails(sql, id, emails);
  });
}

async function replaceEmails(sql: Tx, id: string, input: string[]) {
  const emails = [...new Set(input.map(normalizeEmail).filter(Boolean))];
  // No emails is allowed (paper-form families until a parent email is known); they just can't sign in yet.
  await sql`delete from family_contacts where family_id = ${id} and not (email = any(${emails}::text[]))`;
  for (const e of emails) {
    const [taken] = await sql<{ family_id: string }[]>`select family_id from family_contacts where email = ${e}`;
    if (taken && taken.family_id !== id) throw new Error(`${e} already belongs to another family`);
    if (!taken) await sql`insert into family_contacts (family_id, email) values (${id}, ${e})`;
  }
}

export type RosterRow = { first_name: string; last_name: string; nickname: string | null; team: string | null; emails: string[]; parent_name: string | null };

type Columns = { first: number; last: number; full: number; emails: number[]; team: number; parent: number };

const POSITIONAL: Columns = { first: 0, last: 1, full: -1, emails: [2], team: 3, parent: 4 };

/** Read a header row: names like "Dancer first name", "Parent 1 email", "Team". Null if it isn't a header. */
function headerColumns(cols: string[]): Columns | null {
  if (cols.some((c) => c.includes("@"))) return null;
  const key = cols.map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const find = (test: (k: string) => boolean) => key.findIndex(test);
  const emails = key.flatMap((k, i) => (/email|mail/.test(k) ? [i] : []));
  const first = find((k) => /^(dancer|student|child)?first(name)?$/.test(k));
  const last = find((k) => /^(dancer|student|child)?(last(name)?|surname)$/.test(k));
  const full = find((k) => /^(dancer|student|child)(fullname|name)?$|^(full)?name$/.test(k));
  if (emails.length === 0 && first < 0 && full < 0) return null;
  return {
    first,
    last,
    full: first < 0 ? full : -1,
    emails,
    team: find((k) => /^(team|class|group|level|company)/.test(k)),
    parent: find((k) => /(parent|guardian)/.test(k) && !/mail|phone/.test(k)),
  };
}

/** "Smith, Mary Ann" or "Mary Ann Smith" into first and last. */
function splitFullName(name: string): [string, string] {
  if (name.includes(",")) {
    const [last, first] = name.split(",", 2).map((p) => p.trim());
    return [first ?? "", last ?? ""];
  }
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? [parts.slice(0, -1).join(" "), parts.at(-1)!] : [parts[0] ?? "", ""];
}

/**
 * Parse a roster CSV. With a header row, columns are found by name, in any
 * order: dancer first/last name (or one "Dancer" name column), one or more
 * email columns, team, parent name. Without one the order is: first name,
 * last name, parent email(s), team, parent name. Several emails in one cell
 * can be separated by ";" or spaces.
 */
export function parseRosterCsv(text: string): { rows: RosterRow[]; errors: string[] } {
  const rows: RosterRow[] = [];
  const errors: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  let columns = POSITIONAL;
  lines.forEach((line, i) => {
    const cols = splitCsvLine(line).map((c) => c.trim());
    if (i === 0) {
      const header = headerColumns(cols);
      if (header) {
        columns = header;
        return;
      }
    }
    const at = (n: number) => (n >= 0 ? cols[n] ?? "" : "");
    let [first, last] = [at(columns.first), at(columns.last)];
    if (columns.full >= 0) [first, last] = splitFullName(at(columns.full));
    const named = splitNickname(first);
    first = named.first_name;
    const emailText = columns.emails.map(at).join(" ");
    const emails = [...new Set(emailText.split(/[;,\s]+/).map(normalizeEmail).filter(Boolean))];
    if (!first || emails.length === 0) {
      errors.push(`Line ${i + 1}: needs at least a dancer first name and a parent email`);
      return;
    }
    const bad = emails.find((e) => !isEmail(e));
    if (bad) {
      errors.push(`Line ${i + 1}: "${bad}" isn't a valid email`);
      return;
    }
    rows.push({ first_name: first, last_name: last, nickname: named.nickname, team: at(columns.team) || null, emails, parent_name: at(columns.parent) || null });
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

export type RosterImportResult = {
  families: number;
  dancers: number;
  updated: number;
  /** Emails added to a family that already had the dancer (e.g. paper-form families with no email yet). */
  linked: number;
  /** Rows that need a person, with why. */
  problems: string[];
};

/**
 * Import roster rows. A row's emails find its family; if none of them is on
 * the roster yet, a dancer already on the roster with that exact name gets
 * the emails added to their family (that's how families imported from paper
 * forms, with no email, are connected). Otherwise a new family is made.
 * Dancers who share an email land in the same family; an existing dancer
 * (same family + name) is updated, not duplicated.
 */
export async function importRoster(rows: RosterRow[]): Promise<RosterImportResult> {
  return (await db().begin(async (sql) => {
    const result: RosterImportResult = { families: 0, dancers: 0, updated: 0, linked: 0, problems: [] };
    for (const r of rows) {
      const who = `${r.first_name} ${r.last_name}`.trim();
      const owners = await sql<{ family_id: string }[]>`select distinct family_id from family_contacts where email = any(${r.emails}::text[])`;
      if (owners.length > 1) {
        result.problems.push(`${who}: ${r.emails.join(", ")} belong to different families`);
        continue;
      }
      const sameName = await sql<{ id: string; family_id: string; emails: number }[]>`
        select d.id, d.family_id, (select count(*)::int from family_contacts c where c.family_id = d.family_id) as emails
        from dancers d
        where lower(btrim(d.first_name)) = lower(${r.first_name}) and lower(btrim(d.last_name)) = lower(${r.last_name})`;

      let familyId = owners[0]?.family_id;
      if (familyId) {
        // The email's family. A same-name dancer stuck in an email-less family elsewhere would be a duplicate.
        const elsewhere = sameName.filter((d) => d.family_id !== familyId && d.emails === 0);
        if (!sameName.some((d) => d.family_id === familyId) && elsewhere.length) {
          result.problems.push(`${who} is already in a family with no email; add ${r.emails[0]} to that family on the roster instead`);
          continue;
        }
      } else if (sameName.length === 1) {
        familyId = sameName[0].family_id;
        result.linked++;
      } else if (sameName.length > 1) {
        result.problems.push(`${who} matches ${sameName.length} dancers; add ${r.emails[0]} to the right family on the roster`);
        continue;
      } else {
        const [f] = await sql<{ id: string }[]>`insert into families default values returning id`;
        familyId = f.id;
        result.families++;
      }

      for (const e of r.emails) {
        await sql`
          insert into family_contacts (family_id, email, name) values (${familyId}, ${e}, ${r.parent_name})
          on conflict (email) do nothing`;
      }
      const [existing] = await sql<{ id: string }[]>`
        select id from dancers where family_id = ${familyId}
          and lower(btrim(first_name)) = lower(${r.first_name}) and lower(btrim(last_name)) = lower(${r.last_name})`;
      if (existing) {
        await sql`update dancers set team = coalesce(${r.team}, team), nickname = coalesce(${r.nickname}, nickname) where id = ${existing.id}`;
        result.updated++;
      } else {
        await sql`insert into dancers (family_id, first_name, last_name, nickname, team) values (${familyId}, ${r.first_name}, ${r.last_name}, ${r.nickname}, ${r.team})`;
        result.dancers++;
      }
    }
    return result;
  })) as RosterImportResult;
}
