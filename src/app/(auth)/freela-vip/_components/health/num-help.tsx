"use client";

import { useId, useState } from "react";

/**
 * "(?) como contamos": toda número da tela mostra o que é e de onde veio. Funciona no toque (botão que abre e fecha),
 * no teclado e com leitor de tela; o `title` ajuda no mouse. O alvo de toque tem 44 px, a bolinha é menor.
 */
export function NumHelp({ label, how, source }: { label: string; how: string; source: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Como contamos: ${label}`}
        title={`${how} Fonte: ${source}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="-my-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center md:-my-1 md:h-7 md:w-7"
      >
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#CBD5E1] text-[11px] font-semibold text-[#64748B]">?</span>
      </button>
      {open && (
        <span id={id} role="note" className="basis-full rounded-md bg-[#F8FAFC] p-2 text-[12px] leading-snug text-[#475569]">
          {how}
          <span className="mt-1 block text-[#94A3B8]">Fonte: {source}</span>
        </span>
      )}
    </>
  );
}

/** Um número do grupo: rótulo, valor e a explicação. Em linha no celular, em coluna no computador. */
export function StatNumber({
  label,
  value,
  sub,
  how,
  source,
}: {
  label: string;
  value: string;
  sub?: string;
  how: string;
  source: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-[13px]">
      <span className="text-[#64748B]">{label}</span>
      <NumHelp label={label} how={how} source={source} />
      <span className="ml-auto font-semibold tabular-nums text-[#0F172A] md:ml-0 md:basis-full">{value}</span>
      {sub && <span className="basis-full text-[12px] tabular-nums text-[#94A3B8]">{sub}</span>}
    </div>
  );
}
