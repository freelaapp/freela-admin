"use client";

/**
 * Seletor de empresa que procura no banco (desenho das listas, 4.7), no lugar do `<select>` com a
 * base inteira. A lista abre empurrando o que está embaixo: dentro de diálogo com rolagem, uma
 * lista flutuante ficaria cortada.
 */
import { useId, useState } from "react";
import { Check, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebounced } from "@/modules/shared/application/use-debounced";
import {
  contractorLabel,
  useContractorNames,
  useContractorSearch,
  type ContractorSource,
  type PickedContractor,
} from "@/modules/admin/application/use-contractor-options";

export type { PickedContractor };

export interface ContractorPickerProps {
  id?: string;
  label: string;
  hint?: string;
  /** "both" pergunta também ao Freela em Casa. */
  source?: ContractorSource;
  /** Qual código a tela guarda. */
  valueKey: "id" | "userId";
  value: string | null;
  onChange: (value: string | null, option: PickedContractor | null) => void;
  /** Mostra uma primeira opção que limpa. Sem isto, a escolha é obrigatória. */
  clearLabel?: string;
  error?: string | null;
  disabled?: boolean;
}

const SEARCH_DELAY_MS = 250;
const PRODUCT_NAME = { br: "Bares", casa: "Casa" } as const;

interface ComboboxProps {
  id: string;
  source: ContractorSource;
  /** O que o campo mostra com a lista fechada. */
  shown: string;
  placeholder: string;
  isChosen: (option: PickedContractor) => boolean;
  onPick: (option: PickedContractor | null) => void;
  clearLabel?: string;
  keepOpen?: boolean;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
}

function Combobox({
  id, source, shown, placeholder, isChosen, onPick, clearLabel, keepOpen, invalid, describedBy, disabled,
}: ComboboxProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const typed = text.trim().slice(0, 80);
  const q = useDebounced(typed, SEARCH_DELAY_MS);
  // Sem letra nem número a API responde 400, que pareceria falha de rede: não busca.
  const onlyPunctuation = q !== "" && !/[\p{L}\p{N}]/u.test(q);
  const search = useContractorSearch(onlyPunctuation ? "" : q, source, open && !onlyPunctuation);
  const rows: (PickedContractor | null)[] = [
    ...(clearLabel ? [null] : []),
    ...(onlyPunctuation ? [] : search.options),
  ];
  const current = Math.min(active, rows.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;

  const close = () => {
    setOpen(false);
    setText("");
    setActive(0);
  };
  const pick = (option: PickedContractor | null) => {
    onPick(option);
    if (!keepOpen) close();
  };
  const move = (index: number) => {
    const next = Math.max(0, Math.min(index, rows.length - 1));
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      // Fecha só a lista: o diálogo em volta continua aberto.
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (current >= 0) pick(rows[current]);
    } else {
      const to = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: rows.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      move(to);
    }
  };

  return (
    <div
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <Input
        id={id}
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        className="h-11 text-base md:h-9 md:text-sm"
        placeholder={open && shown ? shown : placeholder}
        value={open ? text : shown}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setOpen(true);
          setText(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        // O foco fica no campo: o toque numa opção não pode tirá-lo antes do clique.
        <div className="mt-1 rounded-lg border border-[#e5e5e5] bg-white" onMouseDown={(e) => e.preventDefault()}>
          <ul id={listId} role="listbox" aria-label="Empresas" className="max-h-72 overflow-y-auto p-1">
            {rows.map((option, index) => (
              <li
                key={option?.userId ?? "limpar"}
                id={optionId(index)}
                role="option"
                aria-selected={option ? isChosen(option) : false}
                onClick={() => pick(option)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                  index === current ? "bg-[#f7f7f7]" : ""
                }`}
              >
                {option ? (
                  <>
                    <Check aria-hidden className={`h-4 w-4 shrink-0 ${isChosen(option) ? "" : "opacity-0"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[#1d1d1b]">{contractorLabel(option)}</span>
                      {option.contactName && (
                        <span className="block text-xs text-[#525252]">Responsável: {option.contactName}</span>
                      )}
                    </span>
                    {source === "both" &&
                      option.products.map((p) => (
                        <span key={p} className="shrink-0 rounded-full border border-[#e5e5e5] px-2 text-xs text-[#525252]">
                          {PRODUCT_NAME[p]}
                        </span>
                      ))}
                  </>
                ) : (
                  <span className="text-[#1d1d1b]">{clearLabel}</span>
                )}
              </li>
            ))}
          </ul>
          <div role="status" className="px-3 pb-2 text-xs text-[#525252] empty:pb-0">
            {onlyPunctuation ? (
              <p>Digite uma letra ou um número.</p>
            ) : (
              <>
                {search.isSearching && <p>Procurando…</p>}
                {search.error &&
                  (search.error.status === 403 ? (
                    <p>Seu acesso não inclui a lista de empresas.</p>
                  ) : (
                    <>
                      <p>Não conseguimos buscar as empresas.</p>
                      <Button type="button" variant="outline" size="sm" className="mt-1 min-h-11 md:min-h-0" onClick={search.retry}>
                        Tentar de novo
                      </Button>
                    </>
                  ))}
                {!search.error && search.failed.length > 0 && (
                  <p>
                    Não conseguimos buscar {search.failed[0] === "casa" ? "no Freela em Casa" : "em Bares e Restaurantes"}.
                  </p>
                )}
                {!search.error && !search.isSearching && search.options.length === 0 && (
                  <p>{q ? `Nenhuma empresa com “${q}”. Confira os acentos.` : "Nenhuma empresa cadastrada."}</p>
                )}
                {search.hasMore && <p>Há mais empresas. Escreva mais letras.</p>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string | null; children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-[#525252]">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

const describedBy = (id: string, hint?: string, error?: string | null) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

export function ContractorPicker({
  id, label, hint, source = "br", valueKey, value, onChange, clearLabel, error, disabled,
}: ContractorPickerProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  // A opção escolhida aqui já traz o nome: não precisa buscar de novo.
  const [picked, setPicked] = useState<PickedContractor | null>(null);
  const known = picked && picked[valueKey] === value ? picked : null;
  const names = useContractorNames(value && !known ? [value] : [], source);

  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      <Combobox
        id={fieldId}
        source={source}
        disabled={disabled}
        invalid={!!error}
        describedBy={describedBy(fieldId, hint, error)}
        shown={value ? (known ? contractorLabel(known) : names.labelOf(value)) : ""}
        placeholder={clearLabel ?? "Digite o nome da empresa"}
        clearLabel={clearLabel}
        isChosen={(option) => option[valueKey] === value}
        onPick={(option) => {
          setPicked(option);
          onChange(option?.[valueKey] ?? null, option);
        }}
      />
    </Field>
  );
}

/** Várias lojas. A primeira é a principal. */
export interface ContractorMultiPickerProps
  extends Omit<ContractorPickerProps, "value" | "onChange" | "clearLabel"> {
  value: readonly string[];
  onChange: (value: string[], options: PickedContractor[]) => void;
  max?: number;
  /** Loja que não pode sair. */
  lockedId?: string;
}

export function ContractorMultiPicker({
  id, label, hint, source = "br", valueKey, value, onChange, max = 50, lockedId, error, disabled,
}: ContractorMultiPickerProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const [seen, setSeen] = useState<Record<string, PickedContractor>>({});
  const names = useContractorNames(value, source);
  const labelOf = (code: string) => (seen[code] ? contractorLabel(seen[code]) : names.labelOf(code));
  const full = value.length >= max;
  const change = (next: string[]) => onChange(next, next.flatMap((code) => (seen[code] ? [seen[code]] : [])));

  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      {value.length > 0 && (
        <ul aria-label="Lojas escolhidas" className="max-h-[24vh] space-y-1 overflow-y-auto">
          {value.map((code, index) => (
            <li key={code} className="flex min-h-11 items-center gap-2 rounded-lg border border-[#e5e5e5] px-3 text-sm">
              <span className="min-w-0 flex-1 break-words">{labelOf(code)}</span>
              {code === lockedId ? (
                <span className="text-xs text-[#525252]">principal, não muda</span>
              ) : (
                <>
                  {index === 0 && value.length > 1 && <span className="text-xs text-[#525252]">principal</span>}
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Tirar ${labelOf(code)}`}
                    onClick={() => change(value.filter((other) => other !== code))}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[#525252] hover:bg-[#f7f7f7] md:h-8 md:w-8"
                  >
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Combobox
        id={fieldId}
        source={source}
        disabled={disabled}
        invalid={!!error}
        describedBy={describedBy(fieldId, hint, error)}
        keepOpen
        shown=""
        placeholder="Digite o nome da empresa"
        isChosen={(option) => value.includes(option[valueKey])}
        onPick={(option) => {
          if (!option) return;
          const code = option[valueKey];
          if (code === lockedId) return;
          const chosen = value.includes(code);
          if (!chosen && full) return;
          const next = chosen ? value.filter((other) => other !== code) : [...value, code];
          setSeen((s) => ({ ...s, [code]: option }));
          onChange(next, next.flatMap((c) => (c === code ? [option] : seen[c] ? [seen[c]] : [])));
        }}
      />
      {full && <p className="text-xs text-[#525252]">Limite de {max} lojas.</p>}
    </Field>
  );
}
