import { formatVacancyDate } from "@/lib/date.utils";
import type { VacancyWindowParams } from "../infrastructure/admin-api";

/**
 * O que a tela Vagas Empresa pede à API (28/12/2026: antes baixava o histórico inteiro, e o painel
 * repetia a cada 60 s). Guarda o NOME do recorte, não a data: o painel fica aberto de um dia para o
 * outro, e a janela é calculada na hora de cada pedido.
 */
export type VacancyScope =
  | { modo: "painel" }
  /** Um dia do serviço, no painel ou na tabela. */
  | { modo: "dia"; dia: string; busca: string }
  /** Os últimos N dias, tudo o que vem e as antigas sem desfecho. `null` = todo o histórico. */
  | { modo: "periodo"; dias: number | null }
  | { modo: "busca"; busca: string };

/**
 * O painel mostra vaga de dia passado com ação pendente até 7 dias depois do FIM do turno
 * (`DIAS_NO_PAINEL_DEPOIS_DO_TURNO`), e o turno pode acabar no dia seguinte ao do serviço.
 */
const DIAS_DO_PAINEL = 8;
/** Com 2 letras a busca casava com mais vagas que a abertura da tabela ("co": 1.120 de 1.783 em 28/12). */
export const MIN_LETRAS_DA_BUSCA = 3;
const DIA_MS = 86_400_000;

/** O dia "AAAA-MM-DD" de Brasília, `desloca` dias depois de `agora`. */
const diaDeBrasilia = (agora: Date, desloca: number) =>
  new Date(agora.getTime() + desloca * DIA_MS - 3 * 3_600_000).toISOString().slice(0, 10);

export function escopoDaLista(
  tela: {
    modoPainel: boolean;
    /** Dia escolhido na barra, ou "". */
    dia: string;
    /** Texto da busca da tabela. */
    busca: string;
    dias: number | null;
  },
  agora: Date = new Date(),
): VacancyScope {
  const busca = !tela.modoPainel && tela.busca.trim().length >= MIN_LETRAS_DA_BUSCA ? tela.busca.trim() : "";
  // Ontem, Hoje e Amanhã já estão na lista do painel: sem pedido novo nem espera.
  if (tela.modoPainel && tela.dia >= diaDeBrasilia(agora, -DIAS_DO_PAINEL)) return { modo: "painel" };
  // O campo de data emite "0002-10-05" enquanto o ano é digitado: só um ano de verdade vira pedido.
  if (/^20\d{2}-\d{2}-\d{2}$/.test(tela.dia)) return { modo: "dia", dia: tela.dia, busca };
  if (tela.modoPainel) return { modo: "painel" };
  return busca ? { modo: "busca", busca } : { modo: "periodo", dias: tela.dias };
}

export function janelaDoEscopo(escopo: VacancyScope, agora: Date = new Date()): VacancyWindowParams {
  switch (escopo.modo) {
    case "painel":
      return { from: diaDeBrasilia(agora, -DIAS_DO_PAINEL), pending: "in_progress" };
    case "dia":
      return {
        from: escopo.dia,
        to: escopo.dia,
        pending: "none",
        ...(escopo.busca ? { q: escopo.busca } : {}),
      };
    case "busca":
      return { q: escopo.busca };
    case "periodo":
      return escopo.dias === null ? {} : { from: diaDeBrasilia(agora, -escopo.dias), pending: "all" };
  }
}

/**
 * A frase que diz o que a tabela está mostrando. `fora` = vagas que existem com o mesmo filtro, mas
 * fora das datas pedidas (a conta é da API). `null` = a barra do dia já diz.
 */
export function textoDoRecorte(
  escopo: VacancyScope,
  total: number,
  fora: number,
  agora: Date = new Date(),
): string | null {
  const vagas = `${total} ${total === 1 ? "vaga" : "vagas"}`;
  const acentos = total + fora === 0 ? ' Confira os acentos: "cafe" não acha "café".' : "";
  if (escopo.modo === "busca") return `${vagas} com "${escopo.busca}" em todo o histórico.${acentos}`;
  if (escopo.modo === "dia") {
    if (!escopo.busca) return null;
    const outras = fora > 0 ? ` Outras ${fora} em outros dias.` : "";
    return `${vagas} com "${escopo.busca}" em ${formatVacancyDate(escopo.dia)}.${outras}${acentos}`;
  }
  const desde = janelaDoEscopo(escopo, agora).from;
  if (!desde || fora === 0) return `Todas as ${total} vagas do histórico.`;
  return `${vagas}: serviço de ${formatVacancyDate(desde)} em diante e as mais antigas ainda sem desfecho. Outras ${fora} mais antigas estão fora deste período.`;
}
