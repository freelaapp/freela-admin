"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { clientDetail } from "@/modules/admin/application/client-report-presentation";
import { normalizeText } from "@/modules/admin/application/search-text";
import type { ReportClient } from "@/modules/admin/infrastructure/client-report-api";

const MAX_SHOWN = 50;

interface ClientPickerProps {
  clients: ReportClient[];
  value: ReportClient | null;
  onChange: (client: ReportClient | null) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Cliente com busca por nome ou cidade, sem depender de acento. A lista mostra cidade e plano porque
 * há clientes com o mesmo nome. Só vale cliente escolhido na lista: texto solto não vira filtro.
 */
export function ClientPicker({ clients, value, onChange, disabled, placeholder }: ClientPickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);

  const found = useMemo(() => {
    const words = normalizeText(text).split(/\s+/).filter(Boolean);
    return clients.filter((c) => {
      const hay = normalizeText(`${c.name} ${c.city ?? ""} ${c.uf ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
  }, [clients, text]);
  const shown = found.slice(0, MAX_SHOWN);

  const show = () => {
    setText("");
    setActive(0);
    setOpen(true);
  };
  const pick = (client: ReportClient) => {
    onChange(client);
    setOpen(false);
    input.current?.blur();
  };
  const move = (step: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, active + step));
    setActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <div className="relative">
      <label htmlFor={`${id}-input`} className="mb-1 block text-xs font-medium text-[#737373]">
        Cliente
      </label>
      <input
        ref={input}
        id={`${id}-input`}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder ?? "Busque pelo nome ou pela cidade"}
        value={open ? text : (value?.name ?? "")}
        onFocus={show}
        onClick={() => !open && show()}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (!open) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            move(e.key === "ArrowDown" ? 1 : -1);
          }
          if (e.key === "Enter" && shown[active]) {
            e.preventDefault();
            pick(shown[active]);
          }
        }}
        className="h-11 w-full rounded-lg border border-[#e5e5e5] bg-white pl-3 pr-9 text-sm text-[#1d1d1b] placeholder:text-[#737373] focus:outline-none focus:ring-2 focus:ring-[#eca826]/40 disabled:cursor-not-allowed disabled:opacity-60 sm:h-10"
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 text-[#737373]"
      />
      {open ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Clientes"
          // O clique na lista não pode tirar o foco do campo antes de escolher.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-[#e5e5e5] bg-white py-1 shadow-lg"
        >
          {shown.map((c, i) => (
            <li
              key={c.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={c.id === value?.id}
              onClick={() => pick(c)}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer px-3 py-2", i === active && "bg-[#eca826]/15")}
            >
              <span className="block text-sm text-[#1d1d1b]">{c.name}</span>
              <span className="block text-xs text-[#737373]">{clientDetail(c)}</span>
            </li>
          ))}
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-sm text-[#737373]">
              Nenhum cliente com esse nome. Clientes do plano Premium não entram neste relatório.
            </li>
          ) : null}
          {found.length > shown.length ? (
            <li className="px-3 py-2 text-xs text-[#737373]">
              Mostrando {shown.length} de {found.length}. Digite mais letras para achar o cliente.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
