"use client";

import { useState } from "react";

type D = { id: string; name: string; team: string | null; family: string; has: boolean };

/** Dancer checkboxes grouped by team, with select-all per team. */
export function DancerChecklist({ dancers }: { dancers: D[] }) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const teams = [...new Set(dancers.map((d) => d.team ?? "No team"))].sort();
  const toggle = (ids: string[], on: boolean) =>
    setChecked((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{checked.size} selected</p>
      {teams.map((t) => {
        const group = dancers.filter((d) => (d.team ?? "No team") === t);
        const eligible = group.filter((d) => !d.has).map((d) => d.id);
        const all = eligible.length > 0 && eligible.every((id) => checked.has(id));
        return (
          <div key={t}>
            <label className="mb-1 flex items-center gap-2 font-semibold">
              <input type="checkbox" className="size-4 accent-brand" checked={all} onChange={(e) => toggle(eligible, e.target.checked)} disabled={eligible.length === 0} />
              {t} <span className="font-normal text-muted">({group.length})</span>
            </label>
            <div className="grid gap-1 pl-6 sm:grid-cols-2 lg:grid-cols-3">
              {group.map((d) => (
                <label key={d.id} className={`flex items-center gap-2 text-sm ${d.has ? "opacity-50" : ""}`}>
                  <input type="checkbox" name="dancer_id" value={d.id} className="size-4 accent-brand" disabled={d.has} checked={checked.has(d.id)} onChange={(e) => toggle([d.id], e.target.checked)} />
                  {d.name} <span className="text-xs text-muted">{d.has ? "already has it" : d.family}</span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
