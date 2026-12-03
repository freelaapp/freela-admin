import type { VacancyReservesView } from "../infrastructure/admin-api";

/**
 * "Desvincular suplente" no bloco "Quem vai trabalhar" (pedido do Denner, 03/12, depois da
 * reclamação do Diego de 02/12: "não tem mais a opção de desalocar o freela").
 *
 * O suplente sai pela TROCA DA LISTA (o mesmo PUT do "Mudar suplentes no lugar da empresa"), nunca
 * pela rota de desvincular a candidatura: aquela recusa a candidatura e não tira ninguém da lista
 * na hora (a linha só some na varredura seguinte, sem aviso). A troca da lista libera a linha
 * agora, avisa quem já sabia que era suplente e, com a vaga paga, repõe o próximo.
 *
 * O PUT do suporte não confere a versão da lista na API: a tela relê a lista na hora de confirmar
 * e só manda se ela ainda for a que o diálogo mostrou (`mesmaLista`).
 */
export type PlanoTirarSuplente =
  /**
   * Dá para tirar: `ids` = quem fica, na ordem de chamada (vazio tira o único suplente).
   * `tambemSaem` = suplentes do GRUPO de vagas iguais (mesma empresa, função e horário) que não
   * são candidatos desta vaga: a lista é do grupo e o PUT só aceita candidatos desta vaga, então
   * eles saem junto. O diálogo avisa pelo nome.
   */
  | { tipo: "tirar"; ids: string[]; ficam: string[]; tambemSaem: string[] }
  /** A pessoa já não está na lista (saiu, foi chamada e aceitou, a lista mudou). */
  | { tipo: "fora"; mensagem: string }
  /** Está na lista, mas a lista não pode mudar agora; `mensagem` diz o porquê. */
  | { tipo: "travada"; mensagem: string };

export const SUPLENTE_CHAMADA_ABERTA =
  "Há uma chamada de suplente em andamento. Espere a resposta ou cancele a chamada na seção Suplentes.";
export const SUPLENTE_LISTA_FECHADA =
  "A lista de suplentes desta vaga não pode mais ser mudada agora.";
export const SUPLENTES_DESLIGADOS = "Os suplentes estão desligados agora.";

export function planoTirarSuplente(
  view: VacancyReservesView,
  candidacyId: string,
  nome: string,
): PlanoTirarSuplente {
  const lista = [...(view.chosen ?? view.reserves ?? [])].sort((a, b) => a.position - b.position);
  if (!lista.some((r) => r.candidacyId === candidacyId)) {
    return { tipo: "fora", mensagem: `${nome} já não está na lista de suplentes.` };
  }
  if (!view.enabled) return { tipo: "travada", mensagem: SUPLENTES_DESLIGADOS };
  // Com chamada aberta a API recusa (409 RESERVE_CALL_OPEN) e `canChoose` vem falso.
  if (view.openCall || lista.some((r) => r.status === "OFFERED")) {
    return { tipo: "travada", mensagem: SUPLENTE_CHAMADA_ABERTA };
  }
  // API anterior não manda `canChoose` nem tem o PUT do suporte: nada a fazer pela tela.
  if (view.canChoose !== true) return { tipo: "travada", mensagem: SUPLENTE_LISTA_FECHADA };
  const ficam = lista.filter((r) => r.status === "HELD" && r.candidacyId !== candidacyId);
  return {
    tipo: "tirar",
    ids: ficam.map((r) => r.candidacyId),
    ficam: ficam.map((r) => r.name?.trim() || "Suplente"),
    tambemSaem: suplentesSoDeOutraVaga(view, lista),
  };
}

/**
 * Suplentes do grupo de vagas iguais que não estão na lista desta vaga. A posição é a do grupo
 * (a mesma em todas as vagas iguais) e a pessoa é a mesma pelo `providerGlobalId`; API anterior
 * sem `groupReserves`: ninguém.
 */
function suplentesSoDeOutraVaga(
  view: VacancyReservesView,
  lista: Array<{ position: number; providerGlobalId?: string | null }>,
): string[] {
  return [...(view.groupReserves ?? [])]
    .sort((a, b) => a.position - b.position)
    .filter(
      (g) =>
        !lista.some(
          (r) =>
            r.position === g.position ||
            (g.providerGlobalId != null && r.providerGlobalId === g.providerGlobalId),
        ),
    )
    .map((g) => g.name?.trim() || "Suplente de outra vaga igual");
}

/** A lista que vai no PUT é a mesma que o diálogo mostrou (mesmas pessoas, mesma ordem). */
export function mesmaLista(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Releitura na hora de confirmar: o PUT do suporte não confere a versão da lista, então só manda
 * se quem fica E quem sai junto (das vagas iguais) ainda são os que o diálogo mostrou.
 */
export function mesmoPlano(
  agora: PlanoTirarSuplente,
  antes: { ids: string[]; tambemSaem: string[] },
): boolean {
  return (
    agora.tipo === "tirar" &&
    mesmaLista(agora.ids, antes.ids) &&
    mesmaLista(agora.tambemSaem, antes.tambemSaem)
  );
}
