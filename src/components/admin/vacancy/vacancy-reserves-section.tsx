"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  Clock,
  History,
  ListOrdered,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { MOTIVO, POR_QUEM } from "@/modules/admin/application/reserve-history-labels";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useCancelReserveCall,
  useOpenReserveCall,
  useReinstateReserve,
  useReplaceReserves,
  useVacancyReserves,
} from "@/modules/admin/application/use-vacancy-reserves";
import type {
  AdminReserveCallReason,
  VacancyCandidacyItem,
  VacancyReserveCallHistory,
  VacancyReserveCallView,
  VacancyReserveChange,
  VacancyReserveItem,
  VacancyReservePerson,
  VacancyReservesView,
} from "@/modules/admin/infrastructure/admin-api";
import { chamadosJuntos, quemAceitarPrimeiro } from "@/modules/admin/application/vacancy-operations-presentation";
import { useVacancyClock } from "@/lib/vacancy-clock-context";
import { approvalLabel } from "./approval-basis";
import { aceiteDaLinha, seloDaLinha } from "@/modules/admin/application/reserve-selo";
import { RotationBadgeLine, isRotationBlocked } from "./rotation-badge";
import { ApproveOnBehalfDialog } from "@/app/(auth)/fila-do-suporte/_components/approve-on-behalf-dialog";
import { ReserveAutoSwapNotice } from "./reserve-auto-swap-notice";
import { SupportAuthorizationDialog } from "@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog";
import { formatRating } from "@/lib/rating";

/**
 * F2.1 (brecha F2-R7): com a chave da F2 ligada, a API responde 422 com este código quando o
 * suporte escolhe suplentes no lugar da empresa, chama um suplente posto pelo suporte ou recoloca
 * alguém como suplente (ruling de completude de 25/11) sem dizer quem da empresa autorizou. A tela
 * abre o diálogo e reenvia o mesmo pedido com os campos.
 */
const AUTORIZACAO_EXIGIDA = "SUPPORT_AUTHORIZATION_REQUIRED";

/** O pedido que espera quem da empresa autorizou (diálogo aberto). */
type Autorizando =
  | { tipo: "lista"; ids: string[]; nomes: string[] }
  | {
      tipo: "chamada";
      nome: string;
      posicao: number;
      motivo: AdminReserveCallReason;
      nota: string;
    }
  | {
      tipo: "recolocar";
      /** A linha da saída, como foi pedida (o reenvio é o mesmo). */
      reserveId: string;
      candidacyId: string;
      nome: string;
      /** O que valia quando o suporte confirmou o "Recolocar" (o texto do diálogo e do aviso). */
      semTitular: boolean;
      comChamada: boolean;
    };

/** Motivos que o suporte pode escolher (a API recusa os outros). */
const MOTIVOS_DO_SUPORTE: AdminReserveCallReason[] = [
  "PRESTART_NO_RESPONSE",
  "PRESTART_DECLINED",
  "PRINCIPAL_UNCONFIRMED",
  "CONTRACTOR_CHOICE",
];

const QUEM: Record<string, string> = {
  CONTRACTOR: "a empresa",
  ADMIN: "o suporte",
  SYSTEM: "o sistema",
};

const SITUACAO_CHAMADA: Record<string, string> = {
  OPEN: "Em andamento",
  FILLED: "Um suplente aceitou",
  EXHAUSTED: "Nenhum suplente aceitou",
  CANCELLED: "Cancelada",
};

const FIM_CHAMADA: Record<string, string> = {
  CONTRACTOR_CANCELLED: "o escolhido foi mantido",
  PRINCIPAL_STARTED: "o escolhido começou o serviço",
  VACANCY_CANCELLED: "a vaga foi cancelada",
  NO_RESERVE_LEFT: "acabaram os suplentes",
  SLOT_FILLED: "a vaga foi preenchida por outro caminho",
};

const RESPOSTA_OFERTA: Record<string, string> = {
  OFFERED: "chamado agora",
  ACCEPTED: "aceitou",
  DECLINED: "não pôde",
  EXPIRED: "não respondeu a tempo",
  RELEASED: "liberado",
  LEFT: "saiu da lista de suplentes",
  HELD: "na espera",
};

const primeiroNome = (nome: string | null | undefined) =>
  (nome ?? "").trim().split(/\s+/)[0] || "O freelancer";

/**
 * E7: quem saiu da lista e não volta sozinho (recusou o chamado, deixou vencer ou saiu). Só o
 * suporte recoloca.
 */
const SAIDA_QUE_NAO_VOLTA: Record<string, string> = {
  DECLINED: "não pôde quando foi chamado",
  EXPIRED: "não respondeu a tempo",
  LEFT: "saiu da lista de suplentes",
};

/**
 * E7: as saídas que o suporte ainda pode recolocar, uma por pessoa (a mais recente; a API manda
 * da mais nova para a mais antiga), sem quem já está na lista agora.
 */
function saidasRecolocaveis(
  changes: VacancyReserveChange[],
  naListaAgora: Set<string>,
): VacancyReserveChange[] {
  const vistas = new Set<string>();
  const saidas: VacancyReserveChange[] = [];
  for (const c of changes) {
    if (vistas.has(c.candidacyId)) continue;
    vistas.add(c.candidacyId);
    if (!SAIDA_QUE_NAO_VOLTA[c.status] || c.reinstatedAt) continue;
    if (naListaAgora.has(c.candidacyId)) continue;
    saidas.push(c);
  }
  return saidas;
}

function linhaPessoa(p: {
  averageRating?: number | null;
  city?: string | null;
  matchScore?: number | null;
}) {
  const partes: string[] = [];
  if (typeof p.averageRating === "number" && p.averageRating > 0)
    partes.push(`★ ${formatRating(p.averageRating)}`);
  if (typeof p.matchScore === "number")
    partes.push(`${Math.round(p.matchScore)}% compatível`);
  if (p.city) partes.push(p.city);
  return partes.join(" · ");
}

/** Nome de quem aparece no histórico: reservas, escolhido e candidatos desta vaga. */
function montarNomes(
  view: VacancyReservesView,
  candidacies: VacancyCandidacyItem[] | undefined,
) {
  const nomes = new Map<string, string>();
  for (const c of candidacies ?? [])
    if (c.providerName) nomes.set(c.id, c.providerName);
  for (const p of [
    ...view.reserves,
    ...view.eligible,
    ...(view.chosen ?? []),
    ...(view.candidates ?? []),
  ])
    nomes.set(p.candidacyId, p.name);
  if (view.principal)
    nomes.set(view.principal.candidacyId, view.principal.name);
  return (id: string | null) =>
    id ? (nomes.get(id) ?? `candidatura ${id.slice(0, 8)}`) : "—";
}

function LinhaChamada({
  chamada,
  nome,
}: {
  chamada: VacancyReserveCallHistory;
  nome: (id: string | null) => string;
}) {
  const clock = useVacancyClock();
  const ofertas = [...chamada.offers].sort((a, b) => a.position - b.position);
  const fim = chamada.closeReason ? FIM_CHAMADA[chamada.closeReason] : null;
  return (
    <li className="rounded-md bg-white px-2.5 py-2 text-xs">
      <p className="text-[#1d1d1b]">
        <span className="font-semibold">
          {clock.dateTime(chamada.createdAt)}
        </span>
        {` · ${QUEM[chamada.requestedByKind] ?? chamada.requestedByKind} chamou o suplente`}
        {chamada.replacedCandidacyId &&
          ` no lugar de ${nome(chamada.replacedCandidacyId)}`}
      </p>
      <p className="text-[#737373]">
        {`Motivo: ${MOTIVO[chamada.reason] ?? chamada.reason}`}
        {chamada.note && ` — "${chamada.note}"`}
      </p>
      {ofertas.length > 0 && (
        <p className="text-[#737373]">
          {ofertas
            .map((o) => {
              // Com dois chamados juntos, quem não levou volta para a espera.
              const resposta =
                chamada.status === "FILLED" && o.status === "HELD"
                  ? "outra pessoa aceitou primeiro"
                  : (RESPOSTA_OFERTA[o.status] ?? o.status);
              return `${nome(o.candidacyId)} (suplente ${o.position}): ${resposta}`;
            })
            .join(" · ")}
        </p>
      )}
      <p className="font-medium text-[#1d1d1b]">
        {SITUACAO_CHAMADA[chamada.status] ?? chamada.status}
        {chamada.status === "FILLED" &&
          chamada.filledByCandidacyId &&
          `: ${nome(chamada.filledByCandidacyId)} entrou`}
        {chamada.status !== "FILLED" && fim && `: ${fim}`}
      </p>
    </li>
  );
}

/** Saída da lista sem ninguém tirar: o que aconteceu com a pessoa. */
const SAIU_SOZINHA: Record<string, string> = {
  ACCEPTED_ELSEWHERE: "foi escolhido em outra vaga no mesmo horário",
  CANDIDACY_GONE: "retirou a candidatura",
  // Fluxo v2, fatia C1: "Não posso" na prontidão (sem pontos).
  NOT_READY: "disse que não pode ficar de prontidão",
  // Fluxo v2, fatia B2: o suplente saiu sozinho (botão do W29, página, site ou "Cancelar candidatura").
  LEFT_QUEUE: 'tocou em "Sair da fila"',
  // Fluxo v2, fatia E (lote 3): o "Escolher" da rodada gravou a lista e o aceite não passou.
  CHOICE_UNDONE: 'o "Escolher" não passou e a lista voltou a ser a de antes',
};

/** Fim da lista inteira (cron), por motivo. */
const RESERVAS_TERMINARAM: Record<string, (prazo: string) => string> = {
  HOLD_ENDED: (prazo) => `prazo das ${prazo}`,
  VACANCY_CANCELLED: () => "a vaga foi cancelada",
  PRINCIPAL_STARTED: () => "o escolhido começou o serviço",
  POLICY_CHANGED: () => "a regra dos suplentes mudou (28/10)",
};

type LinhaDaLista = { id: string; em: string; texto: string; detalhe?: string };

/**
 * Trocas na lista de reservas (UX 2026-10-28 §6.6), agrupadas pelo instante: as
 * linhas de uma mesma troca saem com o mesmo horário. Quem pôs e quem tirou vem
 * das linhas (`designatedBy`/`releasedBy`); antes de 29/10 só a empresa tirava.
 * Saídas dentro de uma chamada ficam com a chamada.
 */
function linhasDaLista(
  changes: VacancyReserveChange[],
  holdUntil: string,
  hora: (instant: string) => string,
): LinhaDaLista[] {
  type Grupo = {
    postas: VacancyReserveChange[];
    tiradas: VacancyReserveChange[];
    reordenadas: VacancyReserveChange[];
    sozinhas: VacancyReserveChange[];
  };
  const grupos = new Map<string, Grupo>();
  // E7: a linha que o suporte criou ao recolocar nasce no mesmo instante do perdão da saída.
  const recolocacoes = new Set(
    changes
      .filter((c) => c.reinstatedAt)
      .map((c) => `${c.candidacyId}@${c.reinstatedAt}`),
  );
  const grupo = (em: string) => {
    let g = grupos.get(em);
    if (!g) {
      g = { postas: [], tiradas: [], reordenadas: [], sozinhas: [] };
      grupos.set(em, g);
    }
    return g;
  };
  for (const c of changes) {
    grupo(c.designatedAt).postas.push(c);
    if (!c.releasedAt || c.callId) continue;
    // REMOVED_BY_CONTRACTOR: "Remover" de 1 toque (fluxo v2, fatia B1).
    if (
      c.releaseReason === "REPLACED_BY_CONTRACTOR" ||
      c.releaseReason === "REMOVED_BY_CONTRACTOR"
    )
      grupo(c.releasedAt).tiradas.push(c);
    else if (c.releaseReason === "REORDERED")
      grupo(c.releasedAt).reordenadas.push(c);
    else grupo(c.releasedAt).sozinhas.push(c);
  }

  // No admin, o nome completo; a posição é a da escolha, não a de agora (lote 3, QA de 04/11, 12).
  const nomeCompleto = (c: VacancyReserveChange) => c.name.trim() || "O freelancer";
  const posicao = (c: VacancyReserveChange) => c.designatedPosition ?? c.position;
  const prazo = hora(holdUntil);
  const linhas: LinhaDaLista[] = [];
  for (const [em, g] of grupos) {
    const mexida = [...g.tiradas, ...g.reordenadas][0];
    const autor = g.postas[0]
      ? {
          quem: g.postas[0].designatedBy,
          email: g.postas[0].designatedByLabel,
        }
      : mexida
        ? {
            quem: mexida.releasedBy ?? "CONTRACTOR",
            email: mexida.releasedByLabel,
          }
        : null;
    if (autor) {
      const ordenadas = [...g.postas].sort((a, b) => posicao(a) - posicao(b));
      const recolocadas = ordenadas.filter((c) =>
        recolocacoes.has(`${c.candidacyId}@${c.designatedAt}`),
      );
      const postas = ordenadas.filter((c) => !recolocadas.includes(c));
      const reordenadas = new Set(g.reordenadas.map((c) => c.candidacyId));
      const novas = postas.filter((c) => !reordenadas.has(c.candidacyId));
      const partes: string[] = [];
      if (recolocadas.length > 0)
        partes.push(
          `recolocou ${recolocadas.map((c) => `${nomeCompleto(c)} como suplente ${posicao(c)}`).join(" e ")}`,
        );
      if (novas.length > 0)
        partes.push(
          `escolheu os suplentes: ${postas.map((c) => `${posicao(c)} ${nomeCompleto(c)}`).join(" · ")}`,
        );
      else if (postas.length > 0)
        partes.push(
          `mudou a ordem: ${postas.map((c) => `${nomeCompleto(c)} passou para ${posicao(c)}`).join(", ")}`,
        );
      if (g.tiradas.length > 0)
        partes.push(
          `tirou ${g.tiradas.map(nomeCompleto).join(" e ")} da lista de suplentes`,
        );
      // F2: o rótulo da aprovação de cada linha (só com a chave da API ligada).
      const aprovacoes = ordenadas
        .filter((c) => c.approvalLabel)
        .map((c) => `${nomeCompleto(c)}: ${c.approvalLabel}`);
      linhas.push({
        id: `lista-${em}`,
        em,
        texto: `${QUEM[autor.quem] ?? autor.quem} ${partes.join("; ")}${autor.email ? ` (${autor.email})` : ""}`,
        ...(aprovacoes.length > 0 ? { detalhe: aprovacoes.join(" · ") } : {}),
      });
    }
    const fimDaLista = g.sozinhas.find(
      (c) => RESERVAS_TERMINARAM[c.releaseReason ?? ""],
    );
    if (fimDaLista)
      linhas.push({
        id: `fim-${em}`,
        em,
        texto: `a lista de suplentes terminou: ${RESERVAS_TERMINARAM[fimDaLista.releaseReason ?? ""](prazo)}`,
      });
    for (const c of g.sozinhas.filter(
      (s) => !RESERVAS_TERMINARAM[s.releaseReason ?? ""],
    ))
      linhas.push({
        id: `saiu-${c.reserveId}`,
        em,
        texto: SAIU_SOZINHA[c.releaseReason ?? ""]
          ? `${nomeCompleto(c)} saiu da lista de suplentes: ${SAIU_SOZINHA[c.releaseReason ?? ""]}`
          : `${nomeCompleto(c)} saiu da lista de suplentes`,
      });
  }
  return linhas;
}

/** Chamadas, trocas e mudanças na lista numa linha só, da mais recente para a mais antiga. */
function linhaDoTempo(
  historico: VacancyReservesView["history"],
  holdUntil: string,
  hora: (instant: string) => string,
) {
  const itens = [
    ...historico.calls.map((chamada) => ({
      tipo: "chamada" as const,
      em: chamada.createdAt,
      chamada,
    })),
    ...historico.principalChanges.map((troca) => ({
      tipo: "troca" as const,
      em: troca.occurredAt,
      troca,
    })),
    ...linhasDaLista(historico.reserveChanges ?? [], holdUntil, hora).map(
      (linha) => ({ tipo: "lista" as const, em: linha.em, linha }),
    ),
  ];
  return itens.sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
}

/** O histórico de chamadas, trocas e mudanças na lista (da mais recente para a mais antiga). */
function ListaDoHistorico({
  historico,
  holdUntil,
  nome,
}: {
  historico: VacancyReservesView["history"];
  holdUntil: string;
  nome: (id: string | null) => string;
}) {
  const clock = useVacancyClock();
  return (
    <ul className="space-y-1.5 rounded-md bg-[#f7f7f7] p-1.5">
      {linhaDoTempo(historico, holdUntil, clock.time).map((item) =>
        item.tipo === "lista" ? (
          <li
            key={item.linha.id}
            className="rounded-md bg-white px-2.5 py-2 text-xs"
          >
            <p className="text-[#1d1d1b]">
              <span className="font-semibold">
                {clock.dateTime(item.em)}
              </span>
              {` · ${item.linha.texto}`}
            </p>
            {item.linha.detalhe && (
              <p className="text-[#737373]">{item.linha.detalhe}</p>
            )}
          </li>
        ) : item.tipo === "chamada" ? (
          <LinhaChamada
            key={item.chamada.id}
            chamada={item.chamada}
            nome={nome}
          />
        ) : (
          <li
            key={item.troca.id}
            className="rounded-md bg-white px-2.5 py-2 text-xs"
          >
            <p className="text-[#1d1d1b]">
              <span className="font-semibold">
                {clock.dateTime(item.troca.occurredAt)}
              </span>
              {item.troca.kind === "SUBSTITUTED"
                ? ` · ${nome(item.troca.fromCandidacyId)} saiu e ${nome(item.troca.toCandidacyId)} entrou`
                : ` · a vaga de ${nome(item.troca.fromCandidacyId)} foi liberada`}
            </p>
            <p className="text-[#737373]">
              {`${MOTIVO[item.troca.reason] ?? item.troca.reason} · ${POR_QUEM[item.troca.actorKind] ?? item.troca.actorKind}`}
              {item.troca.note && ` — "${item.troca.note}"`}
            </p>
            {approvalLabel(item.troca, clock.shift) && (
              <p className="text-[#737373]">{`Base: ${approvalLabel(item.troca, clock.shift)}`}</p>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * Reservas da vaga (Fase B, AD-2), no modal de detalhes: a lista que a empresa
 * escolheu (desde 28/10 é ela quem monta; com RESERVE_TELL_PROVIDER_ENABLED,
 * ligada na produção, cada pessoa recebe o W29 "você é suplente nº N"), a chamada aberta com "Cancelar a chamada", o "Chamar reserva" no
 * lugar da empresa (só com `canCall`) e o histórico de chamadas e trocas.
 *
 * Some quando não há nada a mostrar (chave desligada e sem histórico, vaga sem
 * escolhido nem reserva, ou a API não reconhece a vaga).
 */
export function VacancyReservesSection({
  vacancyId,
  candidacies,
  callFormOpen,
  onCallFormOpenChange,
  mode = "all",
  embedded = false,
}: {
  vacancyId: string;
  candidacies?: VacancyCandidacyItem[];
  /**
   * O formulário "Chamar suplente" aberto, controlado pela página (o "Chamar agora" do cartão do
   * suplente 1 abre este mesmo formulário: motivo, nota e o 422 de autorização ficam num lugar só).
   * Ausente = o estado é da própria seção, como antes.
   */
  callFormOpen?: boolean;
  onCallFormOpenChange?: (open: boolean) => void;
  /**
   * Qual parte da seção desenhar (tela "Detalhes da vaga" reorganizada, 09/12):
   * - `all` (padrão): tudo, como sempre (fila do suporte e testes antigos).
   * - `controls`: as regras, a chamada aberta, os pedidos de OK e todos os botões e diálogos
   *   (Chamar suplente, Mudar suplentes, Recolocar). Sem a lista de pessoas (elas já estão nos
   *   cartões "Suplente 1/2" de "Quem vai trabalhar") e sem o histórico.
   * - `withList`: como `controls`, mais a lista de suplentes e o texto "a empresa não escolheu
   *   suplentes" (a tela sem os cartões de "Quem vai trabalhar"). Sem o histórico.
   * - `history`: só o histórico de chamadas e trocas, sem nenhuma ação.
   */
  mode?: "all" | "controls" | "withList" | "history";
  /** Dentro do cartão "Quem vai trabalhar": sem borda e sem recuo próprios. */
  embedded?: boolean;
}) {
  const { data: view, isError } = useVacancyReserves(vacancyId);
  const chamar = useOpenReserveCall(vacancyId);
  const cancelar = useCancelReserveCall(vacancyId);
  const trocar = useReplaceReserves(vacancyId);
  const recolocar = useReinstateReserve(vacancyId);
  const clock = useVacancyClock();
  const [formInterno, setFormInterno] = useState(false);
  const formAberto = callFormOpen ?? formInterno;
  const setFormAberto = (aberto: boolean) => {
    setFormInterno(aberto);
    onCallFormOpenChange?.(aberto);
  };
  const [escolhendoEstado, setEscolhendo] = useState(false);
  // O formulário de chamada pode abrir de fora ("Chamar agora" do cartão): os dois fluxos nunca
  // aparecem juntos, e a escolha em andamento volta quando o formulário fecha.
  const escolhendo = escolhendoEstado && !formAberto;
  const [selecao, setSelecao] = useState<string[]>([]);
  // Nenhum motivo vem marcado: o suporte escolhe (09/11, o padrão "Não confirmou presença"
  // punia freelancer que já tinha confirmado).
  const [motivo, setMotivo] = useState<AdminReserveCallReason | null>(null);
  const [nota, setNota] = useState("");
  // F2: o pedido de OK que o suporte está aprovando em nome da empresa (diálogo aberto).
  const [aprovando, setAprovando] = useState<string | null>(null);
  // F2.1: o pedido (lista ou chamada) que a API devolveu pedindo quem da empresa autorizou.
  const [autorizando, setAutorizando] = useState<Autorizando | null>(null);
  const chave = useRef(`admin-reserve-${vacancyId}-${Date.now()}`);

  if (isError || !view) return null;
  const historico = view.history ?? { calls: [], principalChanges: [] };
  const temHistorico =
    historico.calls.length > 0 ||
    historico.principalChanges.length > 0 ||
    (historico.reserveChanges?.length ?? 0) > 0;
  if (mode === "history") {
    return (
      <section aria-label="Histórico de chamadas e trocas" data-testid="historico-suplentes">
        {temHistorico ? (
          <ListaDoHistorico historico={historico} holdUntil={view.holdUntil} nome={montarNomes(view, candidacies)} />
        ) : (
          <p className="text-xs text-[#737373]">
            Ainda não há chamadas nem trocas de suplentes nesta vaga.
          </p>
        )}
      </section>
    );
  }
  // A lista já teve gente (sem contar a linha desfeita pelo "Escolher" que não passou).
  const jaTeveSuplentes = (historico.reserveChanges ?? []).some(
    (c) => c.releaseReason !== "CHOICE_UNDONE",
  );
  if (!view.enabled && !temHistorico) return null;
  const reservas = [...(view.chosen ?? view.reserves)].sort(
    (a, b) => a.position - b.position,
  );
  const candidatos = view.candidates ?? view.eligible;
  const chamadaAberta = view.openCall ?? null;
  const juntos = chamadosJuntos(chamadaAberta?.offeredTo, chamadaAberta?.alsoOfferedTo);
  // Desde 29/10 (API #669) a lista pode ser montada antes de alguém ser aceito:
  // a seção aparece sempre que dá para escolher, mesmo sem escolhido.
  const daParaEscolher =
    view.enabled && view.canChoose === true && candidatos.length > 0;
  if (
    !view.principal &&
    reservas.length === 0 &&
    !chamadaAberta &&
    !temHistorico &&
    !daParaEscolher
  )
    return null;

  const nome = montarNomes(view, candidacies);
  // `controls`: sem a lista (os cartões de "Quem vai trabalhar" já mostram as pessoas).
  const soControles = mode === "controls";
  const semHistorico = mode === "controls" || mode === "withList";
  // F2: tudo atrás dos campos novos da API; ausentes, a tela é a de sempre.
  const comChave = view.approvalRequests !== undefined;
  const pedidosVivos = (view.approvalRequests ?? []).filter(
    (p) => p.status === "OPEN" || p.status === "EXPIRED",
  );
  const trilhaPorLinha = new Map(
    (historico.reserveChanges ?? [])
      .filter((c) => c.approvalLabel)
      .map((c) => [c.reserveId, c.approvalLabel as string]),
  );
  const nomeEscolhido = primeiroNome(view.principal?.name);
  const naEspera = reservas.filter((r) => r.status === "HELD");
  const proxima = naEspera[0];
  // API anterior não manda `canCall`: vale a regra antiga (lista só com a vaga paga).
  const chamavel = view.canCall ?? true;
  const podeChamar = view.enabled && !chamadaAberta && !!proxima && chamavel;
  const ocupado =
    chamar.isPending ||
    cancelar.isPending ||
    trocar.isPending ||
    recolocar.isPending;
  // E7: "Recolocar como suplente" só com a API que manda `canReinstate` (lista valendo e com lugar).
  const saidas = saidasRecolocaveis(
    historico.reserveChanges ?? [],
    new Set(reservas.map((r) => r.candidacyId)),
  );
  const podeRecolocar =
    view.enabled && view.canReinstate === true && saidas.length > 0;
  const faltaNota =
    !motivo || (motivo === "CONTRACTOR_CHOICE" && !nota.trim());
  // Escolher no lugar da empresa (a pedido dela): só com `canChoose` explícito —
  // API anterior não manda e não tem a rota. Vale antes ou depois do aceite (29/10).
  const naLista = reservas.filter((r) => r.status === "HELD");
  const opcoes: VacancyReservePerson[] = [
    ...naLista,
    ...candidatos.filter(
      (c) => !naLista.some((r) => r.candidacyId === c.candidacyId),
    ),
  ];
  const podeEscolher =
    view.enabled &&
    view.canChoose === true &&
    !chamadaAberta &&
    opcoes.length > 0;
  const listaAtual = naLista.map((r) => r.candidacyId);
  const mudou = selecao.join(",") !== listaAtual.join(",");
  const maximo = view.max;
  const cheia = selecao.length >= maximo;

  function alternar(id: string) {
    setSelecao((atual) =>
      atual.includes(id)
        ? atual.filter((s) => s !== id)
        : atual.length >= maximo
          ? atual
          : [...atual, id],
    );
  }

  const nomeDaOpcao = (id: string) =>
    primeiroNome(opcoes.find((o) => o.candidacyId === id)?.name);

  function reservasGuardadas(ids: string[]) {
    toast.success(
      ids.length > 0
        ? `Suplentes guardados: ${ids.map((id, i) => `${i + 1} ${nomeDaOpcao(id)}`).join(" · ")}.`
        : "Suplentes tirados.",
    );
    setEscolhendo(false);
  }

  async function guardarReservas() {
    const ids = selecao;
    try {
      await trocar.mutateAsync(ids);
      reservasGuardadas(ids);
    } catch (e) {
      const api = apiErrorOf(e);
      if (api.status === 422 && api.code === AUTORIZACAO_EXIGIDA) {
        // F2.1: a API pede quem da empresa autorizou; o diálogo reenvia a mesma lista.
        setAutorizando({ tipo: "lista", ids, nomes: ids.map(nomeDaOpcao) });
        return;
      }
      toast.error(
        getAxiosErrorMessage(e, "Não foi possível guardar os suplentes."),
      );
    }
  }

  function recolocado(
    depois: VacancyReservesView,
    pedido: { candidacyId: string; nome: string; semTitular: boolean; comChamada: boolean },
  ) {
    const posicao = (depois.chosen ?? depois.reserves).find(
      (r) => r.candidacyId === pedido.candidacyId,
    )?.position;
    const voltou = posicao
      ? `${pedido.nome} voltou como suplente ${posicao}.`
      : `${pedido.nome} voltou para a lista de suplentes.`;
    toast.success(
      pedido.semTitular && !pedido.comChamada
        ? `${voltou} Toque em "Chamar suplente" para oferecer a vaga.`
        : voltou,
    );
  }

  async function recolocarComoSuplente(saida: VacancyReserveChange) {
    const nomeSaida = primeiroNome(saida.name);
    // O aviso "você é suplente" (W29/W26) só sai com titular aceito e a vaga paga; sem titular,
    // ninguém chama sozinho: o suporte chama em seguida.
    const semTitular = !view?.principal;
    const texto = chamadaAberta
      ? `Recolocar ${nomeSaida} como suplente? Entra no fim da lista e, como há uma chamada em andamento, só recebe a oferta se ninguém antes aceitar. Fica registrado que foi o suporte.`
      : semTitular
        ? `Recolocar ${nomeSaida} como suplente? Entra no fim da lista. A vaga está sem titular: ${nomeSaida} só fica sabendo quando for chamada, então toque em "Chamar suplente" em seguida. Fica registrado que foi o suporte.`
        : `Recolocar ${nomeSaida} como suplente? Entra no fim da lista e recebe o aviso de suplente quando a vaga estiver paga (em até uns 10 minutos). Fica registrado que foi o suporte.`;
    if (!window.confirm(texto)) return;
    const pedido = {
      reserveId: saida.reserveId,
      candidacyId: saida.candidacyId,
      nome: nomeSaida,
      semTitular,
      comChamada: Boolean(chamadaAberta),
    };
    try {
      const depois = await recolocar.mutateAsync(saida.reserveId);
      recolocado(depois, pedido);
    } catch (e) {
      const api = apiErrorOf(e);
      if (api.status === 422 && api.code === AUTORIZACAO_EXIGIDA) {
        // F2.1 (ruling de completude): a API pede quem da empresa autorizou. Nada foi gravado: o
        // diálogo reenvia a mesma linha da saída.
        setAutorizando({ tipo: "recolocar", ...pedido });
        return;
      }
      toast.error(
        getAxiosErrorMessage(e, "Não foi possível recolocar como suplente."),
      );
    }
  }

  function chamadaFeita(nomeChamado: string, posicao: number, aberta?: VacancyReserveCallView) {
    const dois = chamadosJuntos(aberta?.offeredTo, aberta?.alsoOfferedTo);
    toast.success(dois ? `Chamamos ${dois.nomes}.` : `Chamamos ${nomeChamado} (suplente ${posicao}).`);
    chave.current = `admin-reserve-${vacancyId}-${Date.now()}`;
    setFormAberto(false);
    setNota("");
    setMotivo(null);
  }

  async function confirmarChamada() {
    if (!proxima || !motivo || faltaNota) return;
    try {
      const aberta = await chamar.mutateAsync({
        reason: motivo,
        note: nota.trim() || undefined,
        idempotencyKey: chave.current,
      });
      chamadaFeita(primeiroNome(proxima.name), proxima.position, aberta);
    } catch (e) {
      const api = apiErrorOf(e);
      if (api.status === 422 && api.code === AUTORIZACAO_EXIGIDA) {
        // F2.1: o suplente foi posto pelo suporte; a API pede quem da empresa autorizou. Nada foi
        // gravado: o diálogo reenvia o mesmo motivo, a mesma nota e a mesma chave.
        const detalhe = api.extra.details as { firstName?: unknown } | undefined;
        setAutorizando({
          tipo: "chamada",
          nome:
            typeof detalhe?.firstName === "string" && detalhe.firstName
              ? detalhe.firstName
              : primeiroNome(proxima.name),
          posicao: proxima.position,
          motivo,
          nota: nota.trim(),
        });
        return;
      }
      // Titular que já confirmou: a API recusa "Não confirmou presença" com a mensagem pronta.
      setMotivo(null);
      const details = api.extra.details as { requestId?: unknown } | undefined;
      if (
        api.status === 422 &&
        api.code === "RESERVE_APPROVAL_NEEDED" &&
        typeof details?.requestId === "string"
      ) {
        // F2: a API abriu o pedido de OK; o suporte aprova pelo bloco "Pedido de OK aberto".
        toast.error(
          `${api.message ?? "O suplente sugerido ainda não tem o OK da empresa."} Abrimos o pedido de OK: use "Aprovar em nome da empresa" abaixo.`,
        );
        return;
      }
      toast.error(
        getAxiosErrorMessage(e, "Não foi possível chamar o suplente."),
      );
    }
  }

  async function cancelarChamada(callId: string) {
    const texto = view?.principal
      ? `Cancelar a chamada? ${nomeEscolhido} continua na vaga.`
      : "Cancelar a chamada do suplente?";
    if (!window.confirm(texto)) return;
    try {
      await cancelar.mutateAsync(callId);
      toast.success("Chamada cancelada.");
    } catch (e) {
      toast.error(
        getAxiosErrorMessage(e, "Não foi possível cancelar a chamada."),
      );
    }
  }

  return (
    <section
      className={
        embedded
          ? "space-y-3 border-t border-[#f0f0f0] pt-3"
          : "space-y-3 rounded-lg border border-[#e5e5e5] p-3"
      }
      aria-label="Suplentes"
    >
      <div>
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[#737373]">
          <Users className="h-3.5 w-3.5" />
          Suplentes
        </p>
        {view.enabled ? (
          (reservas.length > 0 || mode !== "all") && (
            <p className="mt-1 text-xs text-[#737373]">
              {`Valem até ${clock.time(view.holdUntil)}. Cada suplente recebe uma mensagem dizendo que é o suplente nº 1 ou 2, e pode sair da fila. Ao chamar, o suplente tem até 15 minutos para aceitar; se não aceitar, chamamos o próximo.`}
            </p>
          )
        ) : (
          <p className="mt-1 text-xs text-[#737373]">
            {semHistorico ? "Suplentes desligados agora." : "Suplentes desligados agora. Abaixo, só o histórico."}
          </p>
        )}
      </div>

      {chamadaAberta?.offeredTo && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <BellRing className="h-3.5 w-3.5" />
            {juntos
              ? `Chamada aberta: chamamos ${juntos.nomes}. ${quemAceitarPrimeiro(juntos.ate, clock.time)}`
              : `Chamada aberta: ${primeiroNome(chamadaAberta.offeredTo.name)} (suplente ${chamadaAberta.offeredTo.position}) tem até ${clock.time(chamadaAberta.offeredTo.expiresAt)} para aceitar`}
          </p>
          <p className="mt-0.5 opacity-80">
            {`Motivo: ${MOTIVO[chamadaAberta.reason] ?? chamadaAberta.reason}.`}
            {view.principal &&
              ` ${nomeEscolhido} continua na vaga até um suplente aceitar.`}
          </p>
          <button
            type="button"
            onClick={() => cancelarChamada(chamadaAberta.callId)}
            disabled={ocupado}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
          >
            {cancelar.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
            {view.principal
              ? `Cancelar a chamada (manter ${nomeEscolhido})`
              : "Cancelar a chamada"}
          </button>
        </div>
      )}

      {view.enabled &&
        pedidosVivos.map((p) => {
          const venceu = p.status === "EXPIRED";
          const esperaChamada =
            chamadaAberta?.awaitingApproval?.requestId === p.requestId;
          return (
            <div
              key={p.requestId}
              role="group"
              aria-label="Pedido de OK aberto"
              className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900"
            >
              <p className="font-semibold">Pedido de OK aberto</p>
              <p className="mt-0.5 opacity-80">
                {`${p.title}. Sugerido: ${p.suggested.name}.`}
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-semibold">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {venceu
                  ? `O prazo da empresa venceu às ${clock.time(p.expiredAt ?? p.deadlineAt)}. Caso aberto na fila do suporte.`
                  : `Aguardando o OK da empresa até ${clock.time(p.deadlineAt)}`}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {venceu && (
                  <Link
                    href="/fila-do-suporte"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                  >
                    Abrir o caso
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setAprovando(p.requestId)}
                  disabled={ocupado}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[#1d1d1b] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#333] disabled:opacity-60"
                >
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Aprovar em nome da empresa
                </button>
                {esperaChamada && chamadaAberta && (
                  <button
                    type="button"
                    onClick={() => cancelarChamada(chamadaAberta.callId)}
                    disabled={ocupado}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
                  >
                    {cancelar.isPending && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    {view.principal
                      ? `Cancelar a chamada (manter ${nomeEscolhido})`
                      : "Cancelar a chamada"}
                  </button>
                )}
              </div>
            </div>
          );
        })}

      {view.enabled &&
        !soControles &&
        (reservas.length === 0 ? (
          <p className="text-xs text-[#737373]">
            {jaTeveSuplentes
              ? // Lote 3 (QA de 04/11, achado 12): a empresa escolheu; só não há suplente ativo agora.
                `Nenhum suplente ativo agora.${candidatos.length > 0 ? ` ${candidatos.length === 1 ? "1 candidato pode entrar" : `${candidatos.length} candidatos podem entrar`} na lista.` : ""}`
              : candidatos.length === 0
              ? "A empresa não escolheu suplentes."
              : view.principal
                ? `A empresa não escolheu suplentes. ${candidatos.length === 1 ? "1 outro candidato pode entrar" : `${candidatos.length} outros candidatos podem entrar`} na lista; a empresa marca no botão Escolher como suplente de cada candidato, na tela da vaga.`
                : `Ninguém aceito ainda e a empresa não escolheu suplentes. ${candidatos.length === 1 ? "1 candidato pode entrar" : `${candidatos.length} candidatos podem entrar`} na lista, antes ou depois do aceite; a empresa marca no botão Escolher como suplente de cada candidato, na tela da vaga.`}
          </p>
        ) : (
          <ol className="space-y-1.5">
            {reservas.map((r) => (
              <li
                key={r.reserveId}
                className="flex items-center gap-2 rounded-md bg-[#f7f7f7] px-2.5 py-1.5 text-xs"
              >
                <span className="shrink-0 font-semibold text-[#737373]">{`Suplente ${r.position}`}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-[#1d1d1b]">
                    {r.name}
                  </p>
                  {linhaPessoa(r) && (
                    <p className="text-[11px] text-[#737373]">
                      {linhaPessoa(r)}
                    </p>
                  )}
                  <RotationBadgeLine rotation={r.rotation} />
                  <AceiteLine r={r} />
                </div>
                <span className="min-w-0 max-w-[55%] break-words text-right text-[11px] text-[#737373]">
                  {seloDaLinha(r, comChave, trilhaPorLinha)}
                </span>
              </li>
            ))}
          </ol>
        ))}

      {view.enabled && !chamadaAberta && !!proxima && !chamavel && (
        <p className="text-xs text-[#737373]">
          Chamar suplente fica disponível depois que a empresa pagar a vaga e
          enquanto os suplentes valem.
        </p>
      )}

      {podeRecolocar && !escolhendo && !formAberto && (
        <div
          className="space-y-1.5 rounded-md border border-[#e5e5e5] p-2.5 text-xs"
          role="group"
          aria-label="Saíram da lista"
        >
          <p className="font-semibold text-[#1d1d1b]">Saíram da lista</p>
          <p className="text-[#737373]">
            Quem não pôde, não respondeu a tempo ou saiu não volta sozinho. O
            suporte pode recolocar: entra no fim da lista, com as mesmas
            conferências de sempre (horário livre, sem bloqueio nem suspensão).
          </p>
          <ul className="space-y-1">
            {saidas.map((s) => (
              <li
                key={s.reserveId}
                className="flex items-center gap-2 rounded-md bg-[#f7f7f7] px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-[#1d1d1b]">
                    {s.name.trim() || "O freelancer"}
                  </p>
                  <p className="text-[11px] text-[#737373]">
                    {SAIDA_QUE_NAO_VOLTA[s.status]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => recolocarComoSuplente(s)}
                  disabled={ocupado}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-2 py-1 text-[11px] sm:min-h-9 font-semibold text-[#1d1d1b] transition-colors hover:bg-[#f0f0f0] disabled:opacity-60"
                >
                  {recolocar.isPending && recolocar.variables === s.reserveId ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  Recolocar como suplente
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {podeEscolher && !escolhendo && !formAberto && (
        <button
          type="button"
          onClick={() => {
            setSelecao(listaAtual);
            setEscolhendo(true);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-3 py-2 text-xs font-semibold sm:min-h-9 text-[#1d1d1b] transition-colors hover:bg-[#f0f0f0]"
        >
          <ListOrdered className="h-3.5 w-3.5" />
          {naLista.length > 0
            ? "Mudar suplentes no lugar da empresa"
            : "Escolher suplentes no lugar da empresa"}
        </button>
      )}

      {podeEscolher && escolhendo && (
        <div
          className="space-y-2 rounded-md border border-[#e5e5e5] bg-[#f7f7f7] p-2.5 text-xs"
          role="group"
          aria-label="Escolher suplentes no lugar da empresa"
        >
          <p className="font-semibold text-[#1d1d1b]">
            Escolher suplentes no lugar da empresa
          </p>
          <ul className="list-disc space-y-0.5 pl-4 text-[#737373]">
            <li>Só quando a empresa pedir (por exemplo, quem usa só o app).</li>
            <li>{`A ordem em que você marca é a ordem de chamada. Até ${view.max}.`}</li>
            <li>
              Ninguém é avisado agora: o suplente só recebe mensagem se for
              chamado.
            </li>
            <li>Fica registrado como &quot;Escolhido pelo suporte&quot;.</li>
          </ul>
          <ul className="space-y-1">
            {opcoes.map((o) => {
              const posicao = selecao.indexOf(o.candidacyId) + 1;
              const marcada = posicao > 0;
              const noLimite = !marcada && isRotationBlocked(o.rotation);
              const apagada = (cheia && !marcada) || noLimite;
              return (
                <li key={o.candidacyId}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={marcada}
                    aria-label={
                      marcada ? `${o.name}, suplente ${posicao}` : o.name
                    }
                    disabled={apagada || ocupado}
                    onClick={() => alternar(o.candidacyId)}
                    className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left ${marcada ? "border-amber-300 bg-amber-50" : "border-[#e5e5e5] bg-white"} disabled:opacity-50`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${marcada ? "border-amber-400 bg-amber-400 text-[#1d1d1b]" : "border-[#d4d4d4]"}`}
                    >
                      {marcada ? posicao : ""}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[#1d1d1b]">
                        {o.name}
                      </span>
                      {linhaPessoa(o) && (
                        <span className="block text-[11px] text-[#737373]">
                          {linhaPessoa(o)}
                        </span>
                      )}
                    </span>
                  </button>
                  <RotationBadgeLine rotation={o.rotation} />
                </li>
              );
            })}
          </ul>
          {cheia && opcoes.length > selecao.length && (
            <p className="text-[#737373]">{`Máximo de ${view.max}. Desmarque uma para trocar.`}</p>
          )}
          {selecao.length > 0 && <ReserveAutoSwapNotice approvalActive={comChave} />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={guardarReservas}
              disabled={ocupado || !mudou}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[#1d1d1b] px-3 py-2 font-semibold sm:min-h-9 text-white transition-colors hover:bg-[#333] disabled:opacity-60"
            >
              {trocar.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
              {selecao.length === 0
                ? "Tirar todos os suplentes"
                : `Guardar ${selecao.length} ${selecao.length === 1 ? "suplente" : "suplentes"}`}
            </button>
            <button
              type="button"
              onClick={() => setEscolhendo(false)}
              disabled={ocupado}
              className="min-h-11 rounded-md border border-[#e5e5e5] bg-white px-3 py-2 font-medium sm:min-h-9 text-[#1d1d1b] hover:bg-[#f0f0f0]"
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      {podeChamar && !formAberto && !escolhendo && (
        <button
          type="button"
          onClick={() => setFormAberto(true)}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-[#1d1d1b] px-3 py-2 text-xs font-semibold sm:min-h-9 text-white transition-colors hover:bg-[#333]"
        >
          <BellRing className="h-3.5 w-3.5" />
          Chamar suplente
        </button>
      )}

      {podeChamar && formAberto && proxima && (
        <div
          className="space-y-2 rounded-md border border-[#e5e5e5] bg-[#f7f7f7] p-2.5 text-xs"
          role="group"
          aria-label="Chamar suplente"
        >
          <p className="font-semibold text-[#1d1d1b]">{`Chamar ${primeiroNome(proxima.name)} (suplente ${proxima.position}) no lugar da empresa?`}</p>
          <ul className="list-disc space-y-0.5 pl-4 text-[#737373]">
            <li>Mesmo valor, sem nova cobrança.</li>
            <li>
              {`${primeiroNome(proxima.name)} tem até 15 minutos para aceitar. Se não aceitar, chamamos o próximo.`}
            </li>
            {view.principal && (
              <li>{`${nomeEscolhido} continua na vaga até um suplente aceitar.`}</li>
            )}
            <li>Fica registrado que foi o suporte.</li>
          </ul>
          <fieldset className="space-y-1">
            <legend className="font-medium text-[#1d1d1b]">Motivo</legend>
            {MOTIVOS_DO_SUPORTE.map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`motivo-reserva-${vacancyId}`}
                  value={m}
                  checked={motivo === m}
                  onChange={() => setMotivo(m)}
                />
                {MOTIVO[m]}
              </label>
            ))}
          </fieldset>
          <label className="block">
            <span className="font-medium text-[#1d1d1b]">
              {motivo === "CONTRACTOR_CHOICE"
                ? "Conte o motivo (obrigatório)"
                : "Observação (opcional, fica no histórico)"}
            </span>
            <textarea
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={500}
              rows={2}
              className="mt-1 w-full rounded-md border border-[#e5e5e5] bg-white p-2"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={confirmarChamada}
              disabled={ocupado || faltaNota}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[#1d1d1b] px-3 py-2 font-semibold sm:min-h-9 text-white transition-colors hover:bg-[#333] disabled:opacity-60"
            >
              {chamar.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
              {`Chamar ${primeiroNome(proxima.name)}`}
            </button>
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              disabled={ocupado}
              className="min-h-11 rounded-md border border-[#e5e5e5] bg-white px-3 py-2 font-medium sm:min-h-9 text-[#1d1d1b] hover:bg-[#f0f0f0]"
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      {temHistorico && !semHistorico && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[#737373]">
            <History className="h-3 w-3" />
            Histórico
          </p>
          <ListaDoHistorico historico={historico} holdUntil={view.holdUntil} nome={nome} />
        </div>
      )}
      {aprovando && (
        <ApproveOnBehalfDialog
          vacancyId={vacancyId}
          requestId={aprovando}
          onClose={() => setAprovando(null)}
        />
      )}
      {autorizando?.tipo === "lista" && (
        <SupportAuthorizationDialog
          vacancyId={vacancyId}
          title="Guardar esta lista em nome da empresa?"
          facts={[
            autorizando.ids.length > 0
              ? `Suplentes: ${autorizando.nomes.map((n, i) => `${i + 1} ${n}`).join(" · ")}. A ordem é a ordem de chamada.`
              : "Todos os suplentes saem da lista.",
            "Ninguém é avisado agora: o suplente só recebe mensagem se for chamado.",
          ]}
          done="lista guardada"
          confirmLabel={
            autorizando.ids.length === 0
              ? "Tirar todos os suplentes"
              : `Guardar ${autorizando.ids.length} ${autorizando.ids.length === 1 ? "suplente" : "suplentes"}`
          }
          onConfirm={async (authorization) => {
            await trocar.mutateAsync({ candidacyIds: autorizando.ids, authorization });
            reservasGuardadas(autorizando.ids);
          }}
          onClose={() => setAutorizando(null)}
        />
      )}
      {autorizando?.tipo === "recolocar" && (
        <SupportAuthorizationDialog
          vacancyId={vacancyId}
          title={`Recolocar ${autorizando.nome} como suplente em nome da empresa?`}
          facts={[
            `${autorizando.nome} entra no fim da lista de suplentes.`,
            autorizando.comChamada
              ? `Há uma chamada em andamento: ${autorizando.nome} só recebe a oferta se ninguém antes aceitar.`
              : autorizando.semTitular
                ? `A vaga está sem titular: ${autorizando.nome} só fica sabendo quando for chamada. Toque em "Chamar suplente" em seguida.`
                : `${autorizando.nome} recebe o aviso de suplente quando a vaga estiver paga.`,
          ]}
          done="recolocação feita"
          confirmLabel={`Recolocar ${autorizando.nome}`}
          onConfirm={async (authorization) => {
            const depois = await recolocar.mutateAsync({
              reserveId: autorizando.reserveId,
              authorization,
            });
            recolocado(depois, autorizando);
          }}
          onClose={() => setAutorizando(null)}
        />
      )}
      {autorizando?.tipo === "chamada" && (
        <SupportAuthorizationDialog
          vacancyId={vacancyId}
          title={`Chamar ${autorizando.nome} em nome da empresa?`}
          facts={[
            `${autorizando.nome} entrou na lista pelo suporte, por isso a chamada precisa de quem da empresa autorizou.`,
            `${autorizando.nome} tem até 15 minutos para aceitar. Se não aceitar, chamamos o próximo.`,
          ]}
          done="chamada feita"
          confirmLabel={`Chamar ${autorizando.nome}`}
          onConfirm={async (authorization) => {
            await chamar.mutateAsync({
              reason: autorizando.motivo,
              note: autorizando.nota || undefined,
              idempotencyKey: chave.current,
              authorization,
            });
            chamadaFeita(autorizando.nome, autorizando.posicao);
          }}
          onClose={() => setAutorizando(null)}
        />
      )}
    </section>
  );
}

/**
 * Suplentes F3: diz no cartão se a pessoa já aceitou ser suplente (verde, assume sozinho com a vaga paga) ou
 * ainda não (cinza, precisa ser chamada), e quando disse "Estou pronto". Nada sem o campo da API.
 */
function AceiteLine({ r }: { r: VacancyReserveItem }) {
  const aceite = aceiteDaLinha(r);
  if (!aceite) return null;
  return (
    <>
      <p
        className={`text-[11px] ${aceite.aceitou ? "font-medium text-[#15803d]" : "text-[#737373]"}`}
        data-testid="aceite-suplente"
      >
        {aceite.aceitou ? "✓ " : ""}
        {aceite.texto}
      </p>
      {aceite.pronto && <p className="text-[11px] text-[#737373]">{aceite.pronto}</p>}
    </>
  );
}
