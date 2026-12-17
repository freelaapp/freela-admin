"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  CLIENT_SEARCH_EMPTY,
  CLIENT_SEARCH_PLACEHOLDER,
  clientDetail,
  clientIneligibleText,
  isClientEligible,
  searchClients,
} from "@/modules/admin/application/client-report-presentation";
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
 * Cliente com busca por nome, razão social, CNPJ ou cidade, sem depender de acento. Clientes que não geram o relatório
 * (Premium) aparecem no fim, com o motivo, e não podem ser escolhidos. A lista mostra cidade e plano porque
 * há clientes com o mesmo nome. Só vale cliente escolhido na lista: texto solto não vira filtro.
 */
export function ClientPicker({ clients, value, onChange, disabled, placeholder }: ClientPickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);

  const found = useMemo(() => searchClients(clients, text), [clients, text]);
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
        placeholder={placeholder ?? CLIENT_SEARCH_PLACEHOLDER}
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
            if (isClientEligible(shown[active].client)) pick(shown[active].client);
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
          {shown.map(({ client: c, also }, i) => {
            const eligible = isClientEligible(c);
            return (
              <li
                key={c.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={c.id === value?.id}
                aria-disabled={eligible ? undefined : true}
                onClick={() => eligible && pick(c)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "px-3 py-2",
                  eligible ? "cursor-pointer" : "cursor-not-allowed opacity-70",
                  i === active && "bg-[#eca826]/15",
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 truncate text-sm text-[#1d1d1b]">{c.name}</span>
                  {eligible ? null : <span className="shrink-0 rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[11px] font-medium text-[#475569]">{c.planName}</span>}
                </span>
                {also ? <span className="block text-xs text-[#525252]">Também: {also}</span> : null}
                <span className="block text-xs text-[#737373]">{clientDetail(c)}</span>
                {eligible ? null : <span className="block text-xs text-[#737373]">{clientIneligibleText(c)}</span>}
              </li>
            );
          })}
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-sm text-[#737373]">{CLIENT_SEARCH_EMPTY}</li>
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
