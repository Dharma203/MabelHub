"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PROPOSAL_TERM_GROUPS, type TermGroup } from "@/lib/sales-proposal";

const PRESET_ORDER = PROPOSAL_TERM_GROUPS.flatMap((g) => g.terms.map((t) => t.text));
const PRESET = new Set(PRESET_ORDER);
const OPEN_BY_DEFAULT = PROPOSAL_TERM_GROUPS.filter((g) => g.terms.some((t) => t.isDefault)).map((g) => g.category);

/** `value` berisi teks T&C terpilih; yang di luar daftar baku adalah tambahan manual. */
export function TermsPicker({ value, onChange, columns = 1 }: { value: string[]; onChange: (terms: string[]) => void; columns?: 1 | 3 }) {
  const [open, setOpen] = useState<string[]>(OPEN_BY_DEFAULT);
  const selected = new Set(value.filter((t) => PRESET.has(t)));
  const custom = value.filter((t) => !PRESET.has(t));

  // Urutan di surat mengikuti urutan kelompok, bukan urutan klik.
  const toggle = (texts: string[], checked: boolean) => {
    const next = new Set(selected);
    texts.forEach((t) => (checked ? next.add(t) : next.delete(t)));
    onChange([...PRESET_ORDER.filter((t) => next.has(t)), ...custom]);
  };
  const setCustom = (next: string[]) => onChange([...PRESET_ORDER.filter((t) => selected.has(t)), ...next]);

  const toggleGroup = (group: TermGroup, checked: boolean) => {
    toggle(
      group.terms.map((t) => t.text),
      checked,
    );
    if (checked && !open.includes(group.category)) setOpen([...open, group.category]);
  };

  return (
    <div className="flex flex-col gap-4">
      <Accordion type="multiple" value={open} onValueChange={setOpen} className={columns === 3 ? "grid items-start gap-x-6 md:grid-cols-3" : undefined}>
        {/* Tiap kolom tumpukan sendiri, agar tinggi satu kelompok tidak menggeser kolom lain. */}
        {Array.from({ length: columns }, (_, col) => (
          <div key={col} className="min-w-0">
            {PROPOSAL_TERM_GROUPS.filter((_, i) => i % columns === col).map((group) => {
              const count = group.terms.filter((t) => selected.has(t.text)).length;
              return (
                <AccordionItem key={group.category} value={group.category}>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      aria-label={`Pilih semua ${group.category}`}
                      checked={count === 0 ? false : count === group.terms.length ? true : "indeterminate"}
                      onCheckedChange={(checked) => toggleGroup(group, checked === true)}
                      className="data-[state=indeterminate]:border-primary data-[state=indeterminate]:text-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <AccordionTrigger className="items-center py-3 font-semibold hover:no-underline">
                        <span className="flex-1">{group.category}</span>
                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                          {count}/{group.terms.length}
                        </span>
                      </AccordionTrigger>
                    </div>
                  </div>
                  <AccordionContent className="flex flex-col gap-2.5 pb-3 pl-7">
                    {group.terms.map((term) => (
                      <label key={term.text} className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <Checkbox
                          checked={selected.has(term.text)}
                          onCheckedChange={(checked) => toggle([term.text], checked === true)}
                          className="mt-0.5"
                        />
                        <span>{term.text}</span>
                      </label>
                    ))}
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </div>
        ))}
      </Accordion>

      <div className="flex flex-col items-start gap-2 border-t border-border pt-4">
        <p className="text-sm font-semibold">T&amp;C Tambahan (Manual)</p>
        {custom.map((term, i) => (
          <div key={i} className="flex w-full items-center gap-2">
            <Input
              aria-label={`Term tambahan ${i + 1}`}
              placeholder="Ketik S&K tambahan..."
              value={term}
              onChange={(e) => setCustom(custom.map((t, j) => (j === i ? e.target.value : t)))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Hapus term tambahan ${i + 1}`}
              onClick={() => setCustom(custom.filter((_, j) => j !== i))}
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setCustom([...custom, ""])}>
          <Plus aria-hidden />
          Tambah T&amp;C
        </Button>
      </div>
    </div>
  );
}
