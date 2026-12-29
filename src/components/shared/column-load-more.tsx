"use client";

import { useEffect, useRef, useState } from "react";

/** Pé de uma coluna de quadro: quantos cartões vieram e o botão para trazer mais. */
export function ColumnLoadMore({
  shown,
  count,
  hasMore,
  loading,
  failed,
  onLoadMore,
}: {
  shown: number;
  /** Total da coluna no servidor. */
  count: number;
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadMore: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState(false);
  const done = asked && !hasMore && !loading && !failed;
  // Na última página o botão some: o foco fica na coluna, e não volta para o começo da tela.
  useEffect(() => {
    if (done && document.activeElement === document.body) box.current?.focus({ preventScroll: true });
  }, [done]);

  return (
    <div ref={box} tabIndex={-1} className="space-y-1 empty:hidden">
      {failed && (
        <p role="alert" className="text-center text-[12px] text-red-700">
          Não carregou.
        </p>
      )}
      {(hasMore || failed) && (
        <button
          type="button"
          // `aria-disabled`, e não `disabled`: botão desligado perde o foco.
          aria-disabled={loading}
          onClick={() => {
            if (loading) return;
            setAsked(true);
            onLoadMore();
          }}
          className="min-h-11 w-full rounded-[10px] border border-dashed border-[#94A3B8] px-2 text-[12px] font-medium text-[#334155] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-[#1d1d1b] aria-disabled:opacity-60"
        >
          {loading ? "Carregando…" : failed ? "Tentar de novo" : "Carregar mais"}
        </button>
      )}
      {(hasMore || failed || done) && (
        <p className="text-center text-[11px] text-[#64748B]">
          {shown} de {count} carregados
        </p>
      )}
    </div>
  );
}
