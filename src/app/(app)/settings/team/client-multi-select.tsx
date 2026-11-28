"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ClientOpt {
  id: string;
  name: string;
}

/**
 * Searchable checklist of clients. Selected ids are submitted as hidden
 * `name` inputs, so clients hidden by the search stay selected.
 */
export function ClientMultiSelect({ name, clients, defaultSelected = [], legend }: { name: string; clients: ClientOpt[]; defaultSelected?: string[]; legend: string }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(defaultSelected.filter((c) => clients.some((x) => x.id === c))));
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? clients.filter((c) => c.name.toLowerCase().includes(needle)) : clients;
  }, [clients, q]);
  const toggle = (cid: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(cid);
      else next.delete(cid);
      return next;
    });
  const allShownSelected = shown.length > 0 && shown.every((c) => selected.has(c.id));

  return (
    <fieldset className="flex flex-col gap-1.5 sm:col-span-2" aria-describedby={`${id}-count`}>
      <legend className="mb-1.5 text-xs font-medium text-text-2">{legend}</legend>
      {[...selected].map((cid) => <input key={cid} type="hidden" name={name} value={cid} />)}
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Search clients" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 sm:max-w-64" />
        <Button type="button" variant="outline" size="sm" disabled={allShownSelected} onClick={() => setSelected((p) => new Set([...p, ...shown.map((c) => c.id)]))}>
          Select all shown
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
          Clear
        </Button>
        <span id={`${id}-count`} className="text-xs text-text-3 tabular" aria-live="polite">
          {selected.size} of {clients.length} selected
        </span>
      </div>
      <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto rounded-md border border-border bg-surface p-2 sm:grid-cols-2">
        {shown.map((c) => (
          <label key={c.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-surface-2">
            <input type="checkbox" checked={selected.has(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} className="h-4 w-4 shrink-0 accent-[var(--brand)]" />
            <span className="truncate">{c.name}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="px-1 py-2 text-sm text-text-3 sm:col-span-2">{clients.length ? `No clients match “${q.trim()}”.` : "No clients yet."}</p>}
      </div>
    </fieldset>
  );
}
