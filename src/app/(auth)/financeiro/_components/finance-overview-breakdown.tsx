"use client";

import {
  ArrowRightLeft,
  DollarSign,
  FileClock,
  PiggyBank,
  Receipt,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { buildFinanceBlockView } from "@/modules/admin/application/finance-breakdown-presentation";
import type { FinanceBreakdown } from "@/modules/admin/infrastructure/admin-api";
import { FinanceBlockCard } from "./finance-block-card";

/**
 * Visão Geral com os cards abertos (API com `summary.breakdown`). Os números grandes são os
 * mesmos de antes; cada card mostra as linhas que formam ele. A ordem segue a leitura: o que
 * entrou, o que saiu, o que voltou, o que sobrou, e só então a ponte até o caixa da Woovi.
 */

/** Saldo: a sobra livre na Woovi (o saldo menos o que é dos outros) e o que as empresas do faturado devem. */
export function BalanceBreakdownGrid({ breakdown }: { breakdown: FinanceBreakdown }) {
  if (!breakdown.saldoWoovi && !breakdown.receber) return null;
  return (
    <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      {breakdown.saldoWoovi && (
        <FinanceBlockCard
          title="Sobra livre na Woovi (o que é da Freela)"
          icon={Wallet}
          help="Não é o saldo: é o que sobra dele. O saldo da Woovi guarda dinheiro das empresas (crédito na carteira) e dos freelancers (repasses que ainda vão sair). Tirando isso, sobra o que é da Freela."
          view={buildFinanceBlockView("saldoWoovi", breakdown.saldoWoovi)}
        />
      )}
      {breakdown.receber && (
        <FinanceBlockCard
          title="A receber (faturado)"
          icon={FileClock}
          iconColor="text-[#b45309]"
          help="Quanto as empresas do faturado devem agora. Não é dinheiro em conta."
          view={buildFinanceBlockView("receber", breakdown.receber)}
        />
      )}
    </div>
  );
}

/** Fluxo no período: os seis cards abertos e a ponte do líquido ao caixa da Woovi. */
export function FlowBreakdownGrid({
  breakdown,
  lucroLabel,
}: {
  breakdown: FinanceBreakdown;
  lucroLabel: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <FinanceBlockCard
        title="Entradas"
        icon={TrendingUp}
        iconColor="text-green-600"
        help="Tudo que as empresas pagaram no período. A maior parte não é da Freela: vai para o freelancer. O lucro está no card Lucro."
        view={buildFinanceBlockView("entradas", breakdown.entradas)}
      />
      <FinanceBlockCard
        title="Saídas (repasses + bônus)"
        icon={TrendingDown}
        iconColor="text-red-600"
        help="Dinheiro que saiu para os freelancers no período."
        view={buildFinanceBlockView("saidas", breakdown.saidas)}
      />
      <FinanceBlockCard
        title="Estornos"
        icon={RotateCcw}
        help="Pagamentos devolvidos às empresas no período. Também estão dentro das Entradas."
        view={buildFinanceBlockView("estornos", breakdown.estornos)}
      />
      <FinanceBlockCard
        title="Líquido no período"
        icon={PiggyBank}
        iconColor={breakdown.liquido.totalCents >= 0 ? "text-green-600" : "text-red-600"}
        help="Entradas menos saídas menos estornos. Não é o dinheiro que mexeu na Woovi: veja o card ao lado."
        view={buildFinanceBlockView("liquido", breakdown.liquido)}
      />
      <FinanceBlockCard
        title="Do líquido ao caixa da Woovi"
        icon={ArrowRightLeft}
        iconColor={breakdown.caixaWoovi.totalCents >= 0 ? "text-green-600" : "text-red-600"}
        help="Parte do Líquido e corrige o que não é dinheiro entrando ou saindo da Woovi (crédito na carteira, cartão, fatura paga por fora) e soma o que mexe na Woovi e não está nos cards (depósito e saque da carteira, mensalidade, gorjeta)."
        view={buildFinanceBlockView("caixaWoovi", breakdown.caixaWoovi)}
        className="lg:col-span-2 xl:col-span-2"
      />
      <FinanceBlockCard
        title="Faturado no período (não é caixa)"
        icon={Receipt}
        iconColor="text-[#525252]"
        help="Vagas contratadas no faturado no período: é venda, não dinheiro em conta. O dinheiro entra quando a fatura é paga."
        view={buildFinanceBlockView("faturado", breakdown.faturado)}
      />
      <FinanceBlockCard
        title={lucroLabel}
        icon={DollarSign}
        iconColor={breakdown.lucro.totalCents >= 0 ? "text-green-600" : "text-red-600"}
        help="O que a Freela ganhou nas vagas do período: a taxa dela, menos a tarifa do Pix e os bônus pagos."
        view={buildFinanceBlockView("lucro", breakdown.lucro)}
        className="xl:col-span-2"
      />
    </div>
  );
}
