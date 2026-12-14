import type { FinanceBlock, FinanceLine } from "../infrastructure/admin-api";

/**
 * Financeiro → Visão Geral com cada card aberto em linhas (pedido do Diego, 09/12/2026), no jeito
 * do "Destino das vagas" do dashboard: o número grande, as linhas que formam ele (cada uma com
 * o "?" de o que é e de onde vem), a linha do total e a frase que diz se a soma bate.
 *
 * Toda conta vem pronta da API (`summary.breakdown`): aqui só se escolhe o que mostrar e como
 * escrever. As linhas zeradas somem, menos as que dão sentido à conta (`keep`).
 */

export type FinanceBlockId =
  | "entradas"
  | "saidas"
  | "estornos"
  | "liquido"
  | "caixaWoovi"
  | "faturado"
  | "lucro"
  | "liquidoCaixa"
  | "lucroServico"
  | "faturadoServico"
  | "receber"
  | "saldoWoovi";

export interface FinanceRowView {
  key: string;
  label: string;
  /** "+ R$ 1.080,39", "− R$ 1.208,80" ou "R$ 498,00" (fora da conta). */
  amount: string;
  tone: "plus" | "minus" | "neutral";
  /** "9 pagamentos", "1 vaga". `null` quando a linha não conta itens. */
  countText: string | null;
  help: string;
}

export interface FinanceBlockView {
  total: string;
  totalNegative: boolean;
  totalLabel: string;
  note: string | null;
  rows: FinanceRowView[];
  outside: FinanceRowView[];
  /** A frase de conferência embaixo do total. */
  check: string;
  checkOk: boolean;
}

type Unit = readonly [singular: string, plural: string];

const PAGAMENTO: Unit = ["pagamento", "pagamentos"];
const VAGA: Unit = ["vaga", "vagas"];
const FATURA: Unit = ["fatura", "faturas"];
const REPASSE: Unit = ["repasse", "repasses"];
const BONUS: Unit = ["bônus", "bônus"];

/** O que a quantidade de cada linha conta. `default` vale para as linhas sem entrada própria. */
const UNITS: Record<FinanceBlockId, Record<string, Unit>> = {
  entradas: { default: PAGAMENTO, fatura_pix: FATURA, fatura_manual: FATURA },
  saidas: { default: REPASSE, bonus: BONUS },
  estornos: { default: PAGAMENTO },
  liquido: { default: PAGAMENTO, saidas: ["transação", "transações"] },
  caixaWoovi: {
    default: PAGAMENTO,
    fatura_manual: FATURA,
    depositos: ["depósito", "depósitos"],
    mensalidades: ["mensalidade", "mensalidades"],
    gorjetas_in: ["gorjeta", "gorjetas"],
    gorjetas_out: ["gorjeta", "gorjetas"],
    saques: ["saque", "saques"],
  },
  faturado: { default: VAGA },
  lucro: {
    default: VAGA,
    tarifa_pix: ["Pix", "Pix"],
    bonus: BONUS,
    mensalidades: ["mensalidade", "mensalidades"],
  },
  liquidoCaixa: {
    default: PAGAMENTO,
    fatura_pix: FATURA,
    depositos: ["depósito", "depósitos"],
    mensalidades: ["mensalidade", "mensalidades"],
    gorjetas_in: ["gorjeta", "gorjetas"],
    gorjetas_out: ["gorjeta", "gorjetas"],
    repasses: REPASSE,
    bonus: BONUS,
    saques: ["saque", "saques"],
  },
  lucroServico: {
    default: VAGA,
    mensalidades: ["mensalidade", "mensalidades"],
    tarifa_pix: ["Pix", "Pix"],
    bonus: BONUS,
    nao_cobrado_por_fora: REPASSE,
  },
  faturadoServico: { default: VAGA },
  receber: { default: FATURA },
  saldoWoovi: {
    default: VAGA,
    carteiras: ["empresa", "empresas"],
    repasses_devidos: REPASSE,
    bonus_pendentes: BONUS,
    retido: REPASSE,
  },
};

/** Linhas que aparecem mesmo zeradas: sem elas a conta perde o sentido. */
const KEEP: Partial<Record<FinanceBlockId, string[]>> = {
  liquido: ["entradas", "saidas", "estornos"],
  caixaWoovi: ["liquido"],
  saldoWoovi: ["saldo", "carteiras", "repasses_devidos"],
  lucro: ["taxa_percentual", "taxa_fixa", "tarifa_pix"],
  lucroServico: ["taxa_percentual", "taxa_fixa", "mensalidades", "tarifa_pix"],
  liquidoCaixa: ["repasses"],
};

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

/** "− R$ 65,92" com o sinal de menos tipográfico; positivo sem sinal. */
export function formatSignedTotal(cents: number): string {
  return cents < 0 ? `− ${formatMoney(-cents)}` : formatMoney(cents);
}

function countText(id: FinanceBlockId, line: FinanceLine): string | null {
  if (line.count === null || line.count === undefined) return null;
  const units = UNITS[id];
  const [one, many] = units[line.key] ?? units.default;
  return `${line.count.toLocaleString("pt-BR")} ${line.count === 1 ? one : many}`;
}

function row(id: FinanceBlockId, line: FinanceLine, signed: boolean): FinanceRowView {
  const tone = !signed || line.cents === 0 ? "neutral" : line.cents > 0 ? "plus" : "minus";
  const abs = formatMoney(Math.abs(line.cents));
  return {
    key: line.key,
    label: line.label,
    // Zero não soma nem subtrai: sai sem sinal (ex.: "Vagas sem taxa %"). Fora da soma: sem "+",
    // mas o negativo mantém o "−" (senão "Pela conta antiga −R$ 65,92" apareceria positivo).
    amount:
      line.cents === 0 ? abs : line.cents < 0 ? `− ${abs}` : signed ? `+ ${abs}` : abs,
    tone,
    countText: countText(id, line),
    help: line.help,
  };
}

function visible(id: FinanceBlockId, line: FinanceLine): boolean {
  if (KEEP[id]?.includes(line.key)) return true;
  return line.cents !== 0 || (line.count ?? 0) > 0;
}

export function buildFinanceBlockView(id: FinanceBlockId, block: FinanceBlock): FinanceBlockView {
  const sum = block.lines.reduce((acc, l) => acc + l.cents, 0);
  const gap = block.lines.some((l) => l.key === "diferenca");
  const checkOk = !gap && sum === block.totalCents;
  return {
    total: formatSignedTotal(block.totalCents),
    totalNegative: block.totalCents < 0,
    totalLabel: block.totalLabel,
    note: block.note,
    rows: block.lines.filter((l) => visible(id, l)).map((l) => row(id, l, true)),
    outside: block.outside.filter((l) => visible(id, l)).map((l) => row(id, l, false)),
    check: checkOk
      ? "As linhas somadas dão exatamente o número do card."
      : "Um valor mudou enquanto a tela lia os números. Atualize a tela para a soma fechar.",
    checkOk,
  };
}
