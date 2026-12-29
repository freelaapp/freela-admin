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
  if (!hasMore && !failed) return null;
  return (
    <div className="space-y-1">
      {failed && (
        <p role="alert" className="text-center text-[12px] text-red-700">
          Não carregou.
        </p>
      )}
      <button
        type="button"
        onClick={onLoadMore}
        disabled={loading}
        className="min-h-11 w-full rounded-[10px] border border-dashed border-[#94A3B8] px-2 text-[12px] font-medium text-[#334155] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-[#1d1d1b] disabled:opacity-60"
      >
        {loading ? "Carregando…" : failed ? "Tentar de novo" : "Carregar mais"}
      </button>
      <p className="text-center text-[11px] text-[#64748B]">
        {shown} de {count} carregados
      </p>
    </div>
  );
}
