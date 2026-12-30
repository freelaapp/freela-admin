"use client";

import { forwardRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { FOCUS, TOUCH } from "../../_components/case-states";

export interface NoteFieldProps {
  id: string;
  label: string;
  hint: string;
  value: string;
  min: number;
  max: number;
  shortcuts: string[];
  error: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}

/** "Escreva pelo menos 10 letras. Faltam 4.", ou nulo se já basta. */
export function shortNote(text: string, min: number): string | null {
  const missing = min - text.trim().length;
  if (missing <= 0) return null;
  return `Escreva pelo menos ${min} letras. ${missing === 1 ? "Falta" : "Faltam"} ${missing}.`;
}

/** O campo nunca corta o que foi digitado em 500: o teto menor é conferido no envio. */
const HARD_MAX = 1000;

/** O motivo da decisão. Os atalhos acrescentam a frase, sem apagar. */
export const NoteField = forwardRef<HTMLTextAreaElement, NoteFieldProps>(function NoteField(
  { id, label, hint, value, min, max, shortcuts, error, disabled, onChange },
  ref,
) {
  const add = (text: string) =>
    onChange(`${value.trim() ? `${value.trimEnd()} ` : ""}${text}. `.slice(0, HARD_MAX));
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        ref={ref}
        rows={3}
        minLength={min}
        maxLength={HARD_MAX}
        readOnly={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-erro ${id}-dica` : `${id}-dica`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base read-only:bg-[#f7f7f7] lg:text-sm",
          FOCUS,
        )}
      />
      {error && (
        <p id={`${id}-erro`} role="alert" className="text-[#b91c1c]">
          {error}
        </p>
      )}
      {shortcuts.length > 0 && !disabled && (
        <div className="flex flex-wrap gap-2">
          {shortcuts.map((text) => (
            <Button
              key={text}
              type="button"
              variant="outline"
              className={TOUCH}
              onClick={() => add(text)}
            >
              {text}
            </Button>
          ))}
        </div>
      )}
      <p id={`${id}-dica`} className="text-[#525252]">
        {hint}
        {value.length >= max * 0.9 && ` ${value.length} de ${max}.`}
      </p>
    </div>
  );
});
