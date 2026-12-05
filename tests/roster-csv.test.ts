import { describe, expect, it } from "vitest";
import { parseRosterCsv } from "@/lib/roster";

describe("parseRosterCsv", () => {
  it("reads the plain column order with no header", () => {
    expect(parseRosterCsv("Maya,Rodriguez,maria@example.com;carlos@example.com,Junior,Maria Rodriguez").rows).toEqual([
      { first_name: "Maya", last_name: "Rodriguez", nickname: null, emails: ["maria@example.com", "carlos@example.com"], team: "Junior", parent_name: "Maria Rodriguez" },
    ]);
  });

  it("finds columns by header name, in any order, with several email columns", () => {
    const csv = [
      "Parent Name,Parent 1 Email,Dancer First Name,Dancer Last Name,Class,Parent 2 Email",
      "Kim Nguyen,KIM@example.com,Harper,Nguyen,Mini,tom@example.com",
      "Kim Nguyen,kim@example.com,Ella,Nguyen,,",
    ].join("\n");
    expect(parseRosterCsv(csv)).toEqual({
      errors: [],
      rows: [
        { first_name: "Harper", last_name: "Nguyen", nickname: null, emails: ["kim@example.com", "tom@example.com"], team: "Mini", parent_name: "Kim Nguyen" },
        { first_name: "Ella", last_name: "Nguyen", nickname: null, emails: ["kim@example.com"], team: null, parent_name: "Kim Nguyen" },
      ],
    });
  });

  it("splits a single dancer name column", () => {
    const { rows } = parseRosterCsv('Dancer,Email\nMary Ann Smith,a@example.com\n"Park, Zoe",b@example.com\nCher,c@example.com');
    expect(rows.map((r) => [r.first_name, r.last_name])).toEqual([["Mary Ann", "Smith"], ["Zoe", "Park"], ["Cher", ""]]);
  });

  it("reports rows without a name or a good email", () => {
    const { rows, errors } = parseRosterCsv("Dancer,Email\nZoe Park,\n,x@example.com\nTheo Park,theo@");
    expect(rows).toEqual([]);
    expect(errors).toEqual([
      "Line 2: needs at least a dancer first name and a parent email",
      "Line 3: needs at least a dancer first name and a parent email",
      'Line 4: "theo@" isn\'t a valid email',
    ]);
  });

  it("ignores a byte-order mark from Excel", () => {
    expect(parseRosterCsv("﻿First,Last,Email\nAva,Chen,linda@example.com").rows).toHaveLength(1);
  });
});
