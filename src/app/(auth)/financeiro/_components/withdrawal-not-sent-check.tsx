"use client";

/** O último saque ficou sem resposta: sem esta confirmação, reenviar poderia pagar duas vezes. */
export function WithdrawalNotSentCheck({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#1d1d1b]">
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        A Woovi não respondeu se o último saque saiu. <strong>Conferi na Woovi que ele não saiu.</strong>
      </span>
    </label>
  );
}
