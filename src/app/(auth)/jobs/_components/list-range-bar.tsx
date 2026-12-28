"use client";

const PERIODOS = [30, 90];

/** O período da tabela, com a frase do que ela mostra (a busca também passa por aqui). */
export function ListRangeBar({
  dias,
  onDias,
  texto,
  carregando,
  mostrarPeriodo,
}: {
  /** Quantos dias para trás; `null` = todo o histórico. */
  dias: number | null;
  onDias: (dias: number | null) => void;
  texto: string | null;
  /** As vagas na tela ainda são as do pedido anterior: nenhum número é afirmado. */
  carregando: boolean;
  /** Com busca ou dia escolhido, o período não vale. */
  mostrarPeriodo: boolean;
}) {
  if (!mostrarPeriodo && !texto && !carregando) return null;
  // "Carregar mais" leva a um período que não está na lista (60 dias): entra como opção.
  const opcoes = dias === null || PERIODOS.includes(dias) ? PERIODOS : [...PERIODOS, dias].sort((a, b) => a - b);
  return (
    <div className="mb-3 flex flex-col gap-x-3 gap-y-2 rounded-lg border border-[#e5e5e5] bg-white px-3 py-2 sm:flex-row sm:items-center">
      {mostrarPeriodo ? (
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor="periodo-da-lista" className="text-xs font-medium text-[#737373]">
            Período:
          </label>
          <select
            id="periodo-da-lista"
            value={dias ?? "tudo"}
            onChange={(e) => onDias(e.target.value === "tudo" ? null : Number(e.target.value))}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#e5e5e5] bg-white px-3 text-sm text-[#1d1d1b] focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
          >
            {opcoes.map((n) => (
              <option key={n} value={n}>
                Últimos {n} dias e próximas
              </option>
            ))}
            <option value="tudo">Todo o histórico</option>
          </select>
        </div>
      ) : null}
      <p role="status" data-testid="recorte-da-lista" className="text-xs text-[#737373]">
        {carregando ? "Carregando as vagas…" : texto}
      </p>
    </div>
  );
}
