"use client";

import { Input } from "@/components/ui/input";
import { useState } from "react";
import { toggleStoreSelection, vipSelectionSummary } from "@/modules/admin/application/vip-groups-presentation";

export interface StoreOption {
  id: string;
  label: string;
}

/**
 * Escolha de UMA OU MAIS lojas (grupo VIP e ciclo). A ordem em que são marcadas vale:
 * a primeira é a principal. Só apresentação: quem usa decide de onde vêm as opções.
 */
export function StoresPicker({
  options,
  selected,
  onChange,
  disabled,
  lockedId,
  emptyText = "Nenhuma loja disponível.",
  idPrefix = "stores",
}: {
  options: StoreOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  /** Loja que não pode ser desmarcada (a principal de um ciclo já criado). */
  lockedId?: string;
  emptyText?: string;
  idPrefix?: string;
}) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q) || selected.includes(o.id)) : options;
  const labelOf = (id: string) => options.find((o) => o.id === id)?.label ?? id;
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        placeholder="Filtrar loja por nome ou cidade…"
        aria-label="Filtrar lojas"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        disabled={disabled}
      />
      <ul aria-label="Lojas" className="max-h-[32vh] space-y-1 overflow-y-auto">
        {shown.map((o) => {
          const pos = selected.indexOf(o.id);
          return (
            <li key={o.id}>
              <label
                htmlFor={`${idPrefix}-${o.id}`}
                className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                  pos >= 0 ? "border-[#eca826] bg-[#eca826]/10 font-semibold" : "border-[#e5e5e5] hover:bg-[#f7f7f7]"
                }`}
              >
                <input
                  id={`${idPrefix}-${o.id}`}
                  type="checkbox"
                  checked={pos >= 0}
                  disabled={disabled || o.id === lockedId}
                  onChange={() => onChange(toggleStoreSelection(selected, o.id))}
                />
                <span className="flex-1">{o.label}</span>
                {o.id === lockedId ? (
                  <span className="text-[11px] text-[#737373]">principal, não muda</span>
                ) : (
                  pos === 0 && selected.length > 1 && <span className="text-[11px] text-[#737373]">principal</span>
                )}
              </label>
            </li>
          );
        })}
        {shown.length === 0 && <li className="text-sm text-[#737373]">{emptyText}</li>}
      </ul>
      <p className="text-[12px] text-[#737373]" aria-live="polite">
        {vipSelectionSummary(selected.length)}
        {selected.length > 1 && ` (${selected.map(labelOf).join(" + ")})`}
      </p>
    </div>
  );
}
