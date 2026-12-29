"use client";

import { CONTACT_OPTIONS } from "@/modules/admin/application/occurrences-presentation";
import type { CaseProblem } from "@/modules/admin/application/cases-presentation";
import type { CaseChoiceView, DecisionDetails } from "@/modules/admin/infrastructure/cases-api";
import type { SuspensionLiftReason } from "@/modules/admin/infrastructure/suspensions-api";
import { cn } from "@/lib/utils";

import { FOCUS } from "../../_components/case-states";

export interface PenaltyFieldsProps {
  /** Começo dos ids e dos nomes dos grupos: único por etapa. */
  id: string;
  choice: CaseChoiceView;
  value: DecisionDetails;
  onChange: (value: DecisionDetails) => void;
  problemField: CaseProblem["field"];
  problemText: string | null;
  personFirstName: string;
  disabled: boolean;
}

const LIFT_REASONS: { value: SuspensionLiftReason; label: string }[] = [
  { value: "CONTEST_ACCEPTED", label: "A contestação foi aceita" },
  { value: "SYSTEM_ERROR", label: "Erro do sistema" },
  { value: "OTHER", label: "Outro motivo" },
];

/** Os campos que a opção pede (`choice.fields`). Rádios nativos, nada marcado. */
export function PenaltyFields(props: PenaltyFieldsProps) {
  const { id, choice, value, onChange, personFirstName: name, disabled } = props;
  const has = (field: string) => choice.fields.includes(field);
  const errorOf = (field: CaseProblem["field"]) =>
    props.problemField === field ? props.problemText : null;
  const radios = { disabled };
  const talked = value.contactResult === "CALL" || value.contactResult === "WHATSAPP";

  return (
    <>
      {has("SUSPENSION_DAYS") && (
        <RadioGroup
          {...radios}
          id={`${id}-suspensionDays`}
          legend="Por quanto tempo?"
          options={choice.suspensionOptions.map((o) => ({ value: o.days, label: o.label }))}
          value={value.suspensionDays}
          error={errorOf("suspensionDays")}
          onPick={(suspensionDays) => onChange({ ...value, suspensionDays })}
        />
      )}
      {has("CONTACT_RESULT") && (
        <RadioGroup
          {...radios}
          id={`${id}-contactResult`}
          legend={`Falou com ${name}?`}
          options={CONTACT_OPTIONS}
          value={value.contactResult}
          error={errorOf("contactResult")}
          onPick={(contactResult) => onChange({ ...value, contactResult })}
        />
      )}
      {has("PROVIDER_SAID") && talked && (
        <div className="space-y-2">
          <label htmlFor={`${id}-disse`} className="block font-semibold">
            O que {name} disse? (opcional)
          </label>
          <textarea
            id={`${id}-disse`}
            rows={2}
            maxLength={1000}
            readOnly={disabled}
            value={value.providerSaid ?? ""}
            onChange={(e) => onChange({ ...value, providerSaid: e.target.value })}
            className={cn(
              "w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base read-only:bg-[#f7f7f7] lg:text-sm",
              FOCUS,
            )}
          />
        </div>
      )}
      {has("LIFT_REASON") && (
        <RadioGroup
          {...radios}
          id={`${id}-liftReason`}
          legend="Por que tirar a suspensão?"
          options={LIFT_REASONS}
          value={value.liftReason}
          error={errorOf("liftReason")}
          onPick={(liftReason) => onChange({ ...value, liftReason })}
        />
      )}
    </>
  );
}

interface RadioGroupProps<T extends string | number> {
  id: string;
  legend: string;
  options: { value: T; label: string }[];
  value: T | undefined;
  error: string | null;
  disabled: boolean;
  onPick: (value: T) => void;
}

function RadioGroup<T extends string | number>(props: RadioGroupProps<T>) {
  const { id, legend, options, value, error, disabled, onPick } = props;
  return (
    <fieldset id={id} aria-describedby={error ? `${id}-erro` : undefined}>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-lg border border-[#e5e5e5] px-3 has-[:checked]:border-[#1d1d1b] lg:min-h-9",
              !disabled && "cursor-pointer",
            )}
          >
            <input
              type="radio"
              name={id}
              className={cn("h-4 w-4 shrink-0 accent-[#1d1d1b]", FOCUS)}
              checked={value === o.value}
              disabled={disabled}
              onChange={() => onPick(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-erro`} role="alert" className="mt-2 text-[#b91c1c]">
          {error}
        </p>
      )}
    </fieldset>
  );
}
