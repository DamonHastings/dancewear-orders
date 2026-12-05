import { describe, expect, it } from "vitest";
import { dancerName, parseRosterCsv, splitNickname } from "@/lib/roster";

describe("nicknames", () => {
  it("reads a nickname written into the first name", () => {
    expect(splitNickname("Geneva (Eva)")).toEqual({ first_name: "Geneva", nickname: "Eva" });
    expect(splitNickname("Eveline “Evie” ")).toEqual({ first_name: "Eveline", nickname: "Evie" });
    expect(splitNickname("Mary Ann")).toEqual({ first_name: "Mary Ann", nickname: null });
  });
  it("shows the nickname alongside the official name", () => {
    expect(dancerName({ first_name: "Cecilia", last_name: "Brown", nickname: "Ceci" })).toBe("Cecilia (Ceci) Brown");
    expect(dancerName({ first_name: "Cecilia", last_name: "Brown", nickname: null })).toBe("Cecilia Brown");
    expect(dancerName({ first_name: "Ava", last_name: "", nickname: "ava" })).toBe("Ava");
  });
  it("keeps the nickname from a roster CSV", () => {
    const { rows } = parseRosterCsv('"Geneva (Eva)",Jannusch,eva@example.com');
    expect(rows[0]).toMatchObject({ first_name: "Geneva", last_name: "Jannusch", nickname: "Eva" });
  });
});
