import type {
  VacancyCandidacyItem,
  VacancyReserveChange,
  VacancyReservePerson,
  VacancyReservesView,
} from "../infrastructure/admin-api";
import type {
  AdminSelectionPerson,
  AdminSelectionRoundView,
} from "../infrastructure/selection-round-api";
import { situationLabel } from "./selection-round-presentation";
import type { VacancyShift } from "@/lib/vacancy-clock";
import { horaBr } from "./vacancy-operations-presentation";

/**
 * Aba "Pré-seleção" do detalhe da vaga: uma linha por pessoa, com a SITUAÇÃO dela em relação à
 * vaga. Puro (sem React). Junta três fontes que a tela já carrega:
 *  - rodada de seleção (`/selection-round`): a lista fotografada, a posição e a resposta;
 *  - suplentes (`/reserves`): o fato vivo (titular, suplente 1 e 2, chamado agora, saídas);
 *  - candidaturas da vaga (`/candidacies`): a distância e a média de avaliação, que nenhuma das
 *    duas rotas acima manda.
 * O fato vivo dos suplentes vale mais que a foto da rodada.
 */

export type SituacaoTom = "bom" | "espera" | "ruim" | "neutro";

export interface LinhaPreSelecao {
  candidacyId: string;
  /** Posição na lista mostrada (1 = primeiro). */
  posicao: number;
  /** Quantas pessoas a lista tem. */
  total: number;
  nome: string;
  /** Pedaços curtos, cada um já dizendo o que é ("3,2 km da vaga", "nota de ordenação 4,5"). */
  detalhes: string[];
  situacao: string;
  tom: SituacaoTom;
}

export interface PreSelecao {
  /** `rodada` = a lista fotografada da rodada de seleção; `fila` = a fila do `/reserves` (vaga sem rodada). */
  modo: "rodada" | "fila";
  linhas: LinhaPreSelecao[];
}

const km = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km da vaga`;

/** Distância e média de avaliação de quem já é candidato da vaga. */
function detalhesDaCandidatura(c: VacancyCandidacyItem | undefined): string[] {
  const p = c?.provider;
  if (!p) return [];
  const out: string[] = [];
  const distancia = p.distance?.km ?? p.distanceInKm;
  if (typeof distancia === "number") {
    out.push(`${p.distance?.approx || p.distanceApprox ? "cerca de " : ""}${km(distancia)}`);
  }
  if (typeof p.averageRating === "number" && p.averageRating > 0) {
    out.push(`média ${p.averageRating.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de 5`);
  }
  return out;
}

/** A linha mais recente de cada pessoa no histórico da lista de suplentes. */
function ultimaSaida(changes: VacancyReserveChange[] | undefined): Map<string, VacancyReserveChange> {
  const mapa = new Map<string, VacancyReserveChange>();
  const ordenadas = [...(changes ?? [])].sort(
    (a, b) => Date.parse(b.designatedAt) - Date.parse(a.designatedAt),
  );
  for (const c of ordenadas) if (!mapa.has(c.candidacyId)) mapa.set(c.candidacyId, c);
  return mapa;
}

const SAIDA_POR_STATUS: Record<string, string> = {
  DECLINED: "Disse não quando foi chamado",
  EXPIRED: "Não respondeu quando foi chamado",
  LEFT: "Saiu da lista de suplentes",
};

const SAIDA_POR_MOTIVO: Record<string, string> = {
  ACCEPTED_ELSEWHERE: "Pegou outra vaga no mesmo horário",
  CANDIDACY_GONE: "Saiu da vaga (retirou a candidatura)",
  NOT_READY: "Disse que não pode ficar de prontidão",
  LEFT_QUEUE: "Saiu da fila",
  REPLACED_BY_CONTRACTOR: "A empresa tirou da lista de suplentes",
  REMOVED_BY_CONTRACTOR: "A empresa tirou da lista de suplentes",
};

interface Situacao {
  texto: string;
  tom: SituacaoTom;
}

/** O que a rodada fotografou (usado quando os suplentes não dizem nada mais novo). */
function situacaoDaRodada(person: AdminSelectionPerson): Situacao {
  switch (person.situation) {
    case "ASKED":
      return { texto: "Perguntado, aguardando resposta", tom: "espera" };
    case "AVAILABLE":
      return { texto: "Disse sim (pode trabalhar)", tom: "bom" };
    case "NOT_AVAILABLE":
      return { texto: "Disse não", tom: "ruim" };
    case "NO_RESPONSE":
      return { texto: "Não respondeu", tom: "ruim" };
    case "SENT_TO_CONTRACTOR":
      return { texto: "Enviado à empresa, que ainda não escolheu", tom: "espera" };
    case "DECLINED_BY_CONTRACTOR":
      return { texto: "A empresa pediu outros nomes", tom: "neutro" };
    case "WAITLIST":
      return {
        texto: person.waitlistPosition ? `Fila de espera nº ${person.waitlistPosition}` : "Fila de espera",
        tom: "neutro",
      };
    case "LEFT_WAITLIST":
    case "LEFT_RESERVES":
    case "CANDIDACY_GONE":
    case "NOT_ARRIVED":
    case "RESERVE_ENDED":
      return { texto: situationLabel(person), tom: "ruim" };
    case "WORKING":
      return { texto: "Vai trabalhar", tom: "bom" };
    case "RESERVE":
      return { texto: situationLabel(person), tom: "bom" };
    default:
      return { texto: situationLabel(person), tom: "neutro" };
  }
}

/**
 * A situação de uma pessoa. Ordem: titular → suplente na lista agora (ou chamado) → saída gravada
 * no histórico dos suplentes → o que a rodada fotografou.
 */
function situacaoDe(
  candidacyId: string,
  view: VacancyReservesView | undefined,
  saidas: Map<string, VacancyReserveChange>,
  primeiroDaVez: string | null,
  daRodada: AdminSelectionPerson | undefined,
  shift?: VacancyShift,
): Situacao | null {
  if (view?.principal?.candidacyId === candidacyId) return { texto: "Titular (vai trabalhar)", tom: "bom" };

  const reservas = view?.chosen ?? view?.reserves ?? [];
  const reserva = reservas.find((r) => r.candidacyId === candidacyId);
  if (reserva) {
    const oferta = view?.openCall?.offeredTo;
    if (reserva.status === "OFFERED" || oferta?.candidacyId === candidacyId) {
      const ate = oferta?.expiresAt ? ` até ${horaBr(oferta.expiresAt, shift)}` : "";
      return { texto: `Chamado, aguardando resposta${ate}`, tom: "espera" };
    }
    const proximo = primeiroDaVez === candidacyId ? " · próximo a ser chamado" : "";
    return { texto: `Suplente ${reserva.position}${proximo}`, tom: "bom" };
  }

  const saida = saidas.get(candidacyId);
  if (saida?.releasedAt && saida.releaseReason !== "CHOICE_UNDONE") {
    // Pegar outra vaga é o motivo mais útil para quem lê, então vale mais que o status da linha.
    const texto =
      saida.releaseReason === "ACCEPTED_ELSEWHERE"
        ? SAIDA_POR_MOTIVO.ACCEPTED_ELSEWHERE
        : (SAIDA_POR_STATUS[saida.status] ?? SAIDA_POR_MOTIVO[saida.releaseReason ?? ""]);
    if (texto) return { texto, tom: "ruim" };
  }
  return daRodada ? situacaoDaRodada(daRodada) : null;
}

function pessoaDaFila(p: VacancyReservePerson, jaTemMedia: boolean): string[] {
  const out: string[] = [];
  if (!jaTemMedia && typeof p.averageRating === "number" && p.averageRating > 0) {
    out.push(`média ${p.averageRating.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de 5`);
  }
  if (typeof p.matchScore === "number") out.push(`${Math.round(p.matchScore)}% compatível com a vaga`);
  if (p.city) out.push(p.city);
  return out;
}

/**
 * Monta a lista. Com rodada (`round` não nulo e pessoas): a lista da rodada na ordem da posição.
 * Sem rodada (404, `round: null`, vaga em lote ou criada em cima da hora): a fila `candidates` do
 * `/reserves` (a API manda "elegíveis em ordem"; `eligible` é o contrato antigo e vem vazio).
 */
export function montarPreSelecao(input: {
  rodada: AdminSelectionRoundView | undefined;
  reservas: VacancyReservesView | undefined;
  candidacies: VacancyCandidacyItem[] | undefined;
  shift?: VacancyShift;
}): PreSelecao {
  const { rodada, reservas, candidacies, shift } = input;
  const porCandidatura = new Map((candidacies ?? []).map((c) => [c.id, c]));
  const saidas = ultimaSaida(reservas?.history?.reserveChanges);
  const naLista = reservas?.chosen ?? reservas?.reserves ?? [];
  const primeiroDaVez =
    reservas?.openCall
      ? null
      : ([...naLista].sort((a, b) => a.position - b.position).find((r) => r.status === "HELD")?.candidacyId ??
        null);

  if (rodada?.round) {
    const pessoas = [...rodada.people].sort((a, b) => a.position - b.position);
    const mostrarNota = pessoas.some((p) => typeof p.rankScore === "number");
    const linhas = pessoas.map<LinhaPreSelecao>((p, i) => {
      const detalhes = detalhesDaCandidatura(porCandidatura.get(p.candidacyId));
      if (mostrarNota && typeof p.rankScore === "number") {
        detalhes.push(`nota de ordenação ${p.rankScore.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`);
      }
      const s = situacaoDe(p.candidacyId, reservas, saidas, primeiroDaVez, p, shift) ?? situacaoDaRodada(p);
      return {
        candidacyId: p.candidacyId,
        posicao: p.position || i + 1,
        total: pessoas.length,
        nome: p.name,
        detalhes,
        situacao: s.texto,
        tom: s.tom,
      };
    });
    return { modo: "rodada", linhas };
  }

  const fila = reservas?.candidates ?? reservas?.eligible ?? [];
  let primeiraDaFila = true;
  const linhas = fila.map<LinhaPreSelecao>((p, i) => {
    const daCandidatura = detalhesDaCandidatura(porCandidatura.get(p.candidacyId));
    // A média vem das candidaturas e do cartão da fila: mostra uma vez só.
    const detalhes = [
      ...daCandidatura,
      ...pessoaDaFila(
        p,
        daCandidatura.some((d) => d.startsWith("média")),
      ),
    ];
    const viva = situacaoDe(p.candidacyId, reservas, saidas, primeiroDaVez, undefined, shift);
    let s: Situacao;
    if (viva) s = viva;
    else if (primeiraDaFila) {
      s = { texto: "Primeiro da fila", tom: "neutro" };
    } else s = { texto: "Na fila", tom: "neutro" };
    if (!viva) primeiraDaFila = false;
    return {
      candidacyId: p.candidacyId,
      posicao: i + 1,
      total: fila.length,
      nome: p.name,
      detalhes,
      situacao: s.texto,
      tom: s.tom,
    };
  });
  return { modo: "fila", linhas };
}

/** Fim da lista: o que acontece quando ela acaba (regra de hoje, sem inventar). */
export const QUANDO_A_LISTA_ACABA =
  "Quando a lista acaba, o sistema não convida gente de fora sozinho: o suporte recebe o alerta de lista curta.";

