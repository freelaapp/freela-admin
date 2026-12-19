import type { VacancyOps } from "@/modules/admin/infrastructure/vacancy-ops-api";
import type { VacancyNfseInvoice } from "@/modules/admin/infrastructure/vacancy-documents-api";
import { isInvoicedVacancy } from "@/modules/admin/application/vacancy-documents-open";
import {
  disputeCase,
  presencaEmDisputa,
  primeiroNome,
} from "@/modules/admin/application/vacancy-operations-presentation";

import {
  ACOES_POR_ETAPA,
  ACOES_SEMPRE,
  resolverPrioridade,
  type JanelaDaVaga,
  type PendenciasDaVaga,
  type SupportAction,
  type SupportPriority,
} from "./support-actions";
import type { VacancyBucket } from "./vacancy-bucket";

/**
 * Ações críticas revistas (lote da reunião de 30/11; telas.md §b, problemas P1–P13 da leitura
 * `admin-detalhe-vaga.md` §6.4). Valem só para a vaga que veio com o bloco operacional da API
 * (`ops`, chave `ADMIN_VACANCY_OPS_ENABLED`); sem ele, `support-actions.ts` continua sendo a regra.
 *
 * O que muda em relação à régua de hoje:
 * - cada ação aparece por um FATO da vaga e some quando o fato muda (não pelo relógio sozinho);
 * - dois níveis: `urgente` (banner) e `atencao` (cartão e gaveta); as de boa prática não contam;
 * - ações de dado não têm caixa de marcar ("Some sozinha quando…"); só as de conversa têm tique;
 * - o tique das ações ligadas à pessoa vale só para o titular de agora (P8);
 * - disputa de presença aberta vence: nada de "não iniciou", "repor" ou "lembrar de confirmar" (R5).
 *
 * Os ids de hoje (saudação, cobrar_confirmacao…) são reaproveitados: tiques, envio automático e
 * mensagens prontas são todos por id. As ações novas ganham id novo (a API aceita qualquer id).
 */

const HORA = 3_600_000;
const MIN = 60_000;
const DIA = 24 * HORA;

/** Janela em que a vaga ainda pede ação depois do turno (a mesma das rotinas de presença). */
export const DIAS_NO_PAINEL_DEPOIS_DO_TURNO = 7;

/** Casos de resgate na Fila do suporte que pedem repor o freelancer (B22 b). */
const CASOS_DE_RESGATE = new Set(["ALL_FAILED", "QUEUE_EMPTY", "NO_ONE_AVAILABLE", "NO_SHOW"]);

export interface VagaRevista {
  id: string;
  status: string;
  startTime: string;
  endTime: string;
  /** Minutos que somados à parede de `startTime`/`endTime` dão o instante (Manaus 60). */
  tzShiftMinutes?: number;
  createdAt?: string | null;
  job?: { id: string; status: string } | null;
  paymentStatus?: "PAID" | "PENDING" | "NONE";
  /** Entra na fatura da empresa (não há cobrança pré-paga). */
  faturada?: boolean;
  providerName?: string | null;
  /** Quando o titular de agora foi escolhido (`timeline.hiredAt`). */
  titularDesde?: string | null;
  /** Último sinal de chegada do titular (lista de fechadas). */
  arrivalSignal?: { status?: string | null } | null;
  ops: VacancyOps;
}

export interface OpcoesRevistas {
  /** Quem tem a permissão Financeiro vê "Pagamento de Ana falhou" (B33). */
  financeiro: boolean;
  /** Dia da vaga em "AAAA-MM-DD" (Brasília), para o link do mapa em modo reposição. */
  dia?: string | null;
}

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

/** Início e fim efetivos do turno (o turno que vira o dia acaba no dia seguinte). */
export function turnoDaVaga(
  v: Pick<VagaRevista, "startTime" | "endTime"> & { tzShiftMinutes?: number },
): { inicio: number | null; fim: number | null } {
  // Com `tzShiftMinutes` o turno sai em INSTANTES (parede + desloc.), para comparar com o relógio;
  // sem ele, em parede, que é o que o dia do turno pede.
  const shift = (v.tzShiftMinutes ?? 0) * MIN;
  const parede = (iso: string | null | undefined) => {
    const t = ms(iso);
    return t === null ? null : t + shift;
  };
  const inicio = parede(v.startTime);
  const fimBruto = parede(v.endTime);
  if (inicio === null || fimBruto === null) return { inicio, fim: fimBruto };
  return { inicio, fim: fimBruto > inicio ? fimBruto : fimBruto + DIA };
}

/** A ação de hoje, pelo id, com os campos revistos por cima. */
function base(id: string): SupportAction {
  const todas = [...ACOES_SEMPRE, ...Object.values(ACOES_POR_ETAPA).flat()];
  const achada = todas.find((a) => a?.id === id);
  if (!achada) throw new Error(`ação desconhecida: ${id}`);
  return achada;
}

type Nivel = "urgente" | "atencao" | null;

/** A → U quando faltam `horas` ou menos para o início. */
function atencaoAte(horas: number, faltaH: number): Nivel {
  return faltaH <= horas ? "urgente" : "atencao";
}

function conversa(id: string, nivel: Nivel, extra: Partial<SupportAction> = {}): SupportAction {
  return { ...base(id), ...extra, nivel, tique: true };
}

function dado(id: string, nivel: Nivel, someQuando: string, extra: Partial<SupportAction> = {}): SupportAction {
  const conhecida = [...ACOES_SEMPRE, ...Object.values(ACOES_POR_ETAPA).flat()].some((a) => a?.id === id);
  const inicial: SupportAction = conhecida
    ? base(id)
    : { id, label: "", hint: "", criticaAbaixoDeHoras: null };
  return { ...inicial, ...extra, nivel, tique: false, someQuando };
}

/** `/mapa?vaga={id}&dia={dia}&repor=1`: o atalho de repor a vaga (ação B22 e aviso de falta de suplente). */
export function mapaHref(v: { id: string }, dia?: string | null): string {
  const params = new URLSearchParams({ vaga: v.id, ...(dia ? { dia } : {}), repor: "1" });
  return `/mapa?${params.toString()}`;
}

/** As ações que se aplicam à vaga AGORA, pelos fatos (antes de olhar os tiques). */
export function acoesRevistas(v: VagaRevista, agora: number, opts: OpcoesRevistas): SupportAction[] {
  const ops = v.ops;
  const status = v.status?.toUpperCase();
  if (status === "CANCELLED" || status === "CANCELLED_BY_CONTRACTOR") return [];
  const jobStatus = v.job?.status?.toUpperCase() ?? null;
  if (jobStatus === "CANCELLED") return [];

  const { inicio, fim } = turnoDaVaga(v);
  if (inicio === null || fim === null) return [];
  const faltaH = (inicio - agora) / HORA;
  const antes = agora < inicio;
  const durante = agora >= inicio && agora < fim;
  const depois = agora >= fim;
  if (depois && agora - fim > DIAS_NO_PAINEL_DEPOIS_DO_TURNO * DIA) return [];

  const nome = primeiroNome(v.providerName);
  const stage = ops.presence?.stage ?? null;
  const att = ops.attendance?.status ?? null;
  const disputa = presencaEmDisputa(ops);
  const caso = disputeCase(ops);
  const iniciado = !!ops.presence?.startedAt || jobStatus === "IN_PROGRESS";
  const acoes: SupportAction[] = [];

  // ── Antes do turno ───────────────────────────────────────────────────────
  const criada = ms(v.createdAt);
  if (antes && criada !== null && agora - criada >= 10 * MIN && agora - criada < DIA) {
    // B1: atenção, e só nas primeiras 24 h (a janela do envio automático) — P1, P9.
    acoes.push(conversa("saudacao", "atencao"));
  }

  const aberta = status === "OPEN";
  if (aberta && antes && !v.job) {
    const pendentes = ops.pendingCandidacyCount;
    if (pendentes === 0) {
      // B2–B7: sem candidato PENDENTE (P3: o total conta retirados e recusados).
      acoes.push(
        dado("divulgar_grupo", "urgente", "Some sozinha quando a vaga for reenviada no grupo ou chegar candidato."),
        conversa("chamar_base_reputacao", atencaoAte(72, faltaH), {
          atalho: "acharNoMapa",
          rotuloAtalho: "Achar freelancers no mapa",
        }),
        conversa("enquete_grupo", atencaoAte(48, faltaH)),
        conversa("divulgar_externo", atencaoAte(24, faltaH)),
        conversa("ligar_freelas", atencaoAte(12, faltaH), {
          atalho: "acharNoMapa",
          rotuloAtalho: "Achar freelancers no mapa",
        }),
        conversa("alinhar_contratante_alcance", atencaoAte(6, faltaH)),
      );
    } else {
      // B8–B11: com candidato pendente.
      acoes.push(
        dado("cobrar_escolha", "urgente", "Some sozinha quando o contratante escolher."),
        conversa("conferir_disponibilidade", atencaoAte(48, faltaH)),
        conversa("sugerir_candidatos", atencaoAte(24, faltaH)),
        conversa("ligar_contratante_escolha", atencaoAte(6, faltaH), { atalho: "ligarContratante" }),
      );
    }
  }

  const escolhido = status === "CLOSED";
  if (escolhido && !v.job && antes) {
    const pago = v.paymentStatus === "PAID" || v.faturada === true;
    if (!pago) {
      // B12–B15: titular aceito e pagamento não feito (P4: olha o pagamento, não só o serviço).
      acoes.push(
        dado("cobrar_pagamento", "urgente", "Some sozinha quando o pagamento entrar."),
        conversa("realinhar_horario", atencaoAte(12, faltaH)),
        conversa("alinhar_deslocamento", atencaoAte(4, faltaH), { pessoal: true }),
        conversa("ligar_contratante_pagamento", atencaoAte(2, faltaH), { atalho: "ligarContratante" }),
      );
    } else {
      const desde = ms(v.titularDesde) ?? criada;
      if (desde === null || agora - desde >= 10 * MIN) {
        // B16: pago e sem serviço criado há 10 min ou mais.
        acoes.push(
          dado("conferir_pago_sem_servico", "urgente", "Some sozinha quando o serviço for criado.", {
            label: "Conferir: pago e sem serviço criado",
            hint: "O contratante pagou, mas o serviço não foi criado. Sem ele, ninguém consegue iniciar. Abra a vaga e avise a equipe técnica.",
            atalho: "abrirVaga",
          }),
        );
      }
    }
  }

  if (jobStatus === "SCHEDULED" && antes && escolhido) {
    if (!ops.providerConfirmedAt) {
      // B17: some quando o titular confirma (P2).
      acoes.push(dado("cobrar_confirmacao", "urgente", `Some sozinha quando ${nome} confirmar.`));
    } else {
      acoes.push(conversa("passar_regras", atencaoAte(24, faltaH), { pessoal: true }));
      if (v.arrivalSignal?.status !== "INSIDE") {
        acoes.push(conversa("confirmar_deslocamento", atencaoAte(4, faltaH), { pessoal: true }));
      }
    }
  }

  // ── Começo e durante o turno ─────────────────────────────────────────────
  if (durante && v.job) {
    if (disputa) {
      // B24: "Não está aqui" depois do início pelo freelancer — decide o suporte. Vale com o caso na
      // Fila ou só com o fluxo em disputa (a chave do caso pode estar desligada).
      acoes.push(
        dado("decidir_presenca_turno", "urgente", "Some sozinha quando o suporte decidir.", {
          label: `Decidir a presença: o contratante diz que ${nome} não está lá`,
          hint: `Fale com os dois antes de decidir. Até a decisão, o pagamento de ${nome} fica retido.`,
          atalho: "decidirPresenca",
          rotuloAtalho: "Decidir a presença",
        }),
      );
    } else {
      const check = ops.arrivalCheck;
      // B20, B23: só com titular (vaga CLOSED). Vaga reaberta com o serviço marcado (titular
      // desvinculado depois do pagamento) não tem a quem ligar: fica só o B22 (revisão ADM-2).
      if (escolhido && jobStatus === "SCHEDULED" && !iniciado && !check?.answer) {
        // B20: o turno começou e ninguém iniciou.
        acoes.push(
          dado("ligar_nao_iniciou", agora - inicio >= 15 * MIN ? "urgente" : "atencao", "Some sozinha quando o serviço for iniciado.", {
            label: `Ligar para ${nome}: ainda não iniciou`,
            hint: `O turno começou e ${nome} não tocou em Iniciar serviço. Ligue: se já está lá, peça para tocar em Iniciar; se não vai chegar, avise o contratante.`,
            atalho: "ligarFreelancer",
            atalhoExtra: "whatsappFreelancer",
          }),
        );
      }
      if (check?.answer === "NOT_ARRIVED" && !iniciado && check.outcome === "CALLED") {
        // B21: chamada do suplente aberta (o prazo do suplente não vem na lista).
        acoes.push(
          dado("acompanhar_suplente", "atencao", "Some sozinha quando o suplente aceitar ou a chamada terminar.", {
            label: "Acompanhar a chamada do suplente",
            hint: "O suplente foi chamado. Se não aceitar, chamamos o próximo sozinhos.",
            atalho: "abrirVaga",
          }),
        );
      }
      if (escolhido && ops.presence?.startedBy === "SYSTEM_GEO" && iniciado) {
        // B23: início automático pela localização — confirmar com o contratante.
        acoes.push({
          id: "confirmar_inicio_automatico",
          label: `Confirmar com o contratante que ${nome} está lá`,
          hint: `O sistema iniciou o serviço pela localização do app de ${nome}. Confirme com o contratante que ${nome} está lá.`,
          criticaAbaixoDeHoras: null,
          atalho: "whatsappContratante",
          nivel: "atencao",
          tique: true,
          pessoal: true,
        });
      }
    }
  }

  // B22: repor o freelancer (sem disputa, antes do fim do turno).
  if (!disputa && !depois) {
    const check = ops.arrivalCheck;
    const naoChegouSemSuplente = check?.answer === "NOT_ARRIVED" && check.outcome === "NO_RESERVE" && !iniciado;
    const casoDeResgate = ops.openSupportCases.some((c) => CASOS_DE_RESGATE.has(c.reason));
    const saiuDepoisDoPagamento = aberta && jobStatus === "SCHEDULED";
    if (naoChegouSemSuplente || casoDeResgate || saiuDepoisDoPagamento) {
      acoes.push(
        dado("repor_freelancer", "urgente", "Some sozinha quando houver novo titular, a vaga for cancelada ou o turno acabar.", {
          label: "Repor o freelancer",
          hint: "A vaga ficou sem ninguém. Ache alguém do mesmo cargo perto do local e avise o contratante.",
          atalho: "acharNoMapa",
          rotuloAtalho: "Achar substituto no mapa",
        }),
      );
    }
  }

  if (iniciado && durante && !disputa) {
    // B25, B26: boa prática, sem nível.
    acoes.push(conversa("orientar_conduta", null, { pessoal: true }), conversa("checar_contratante_turno", null));
  }

  // ── Depois do turno ──────────────────────────────────────────────────────
  if (depois && v.job) {
    if (att === "PENDING_PROVIDER_CONFIRMATION") {
      // B28: ouvir o freelancer; urgente quando o prazo dele venceu (o caso subiu na Fila).
      acoes.push(
        dado("ouvir_freelancer_falta", caso?.escalatedAt ? "urgente" : "atencao", `Some sozinha quando ${nome} responder ou o suporte decidir.`, {
          label: `Ouvir ${nome} sobre a falta`,
          hint: `O contratante disse que ${nome} não foi. Ouça ${nome} antes do prazo: depois dele, o caso sobe para urgente.`,
          atalho: "whatsappFreelancer",
        }),
      );
    } else if (att === "SUPPORT_TICKET_REQUESTED" || caso) {
      // B29: decidir a presença.
      acoes.push(
        dado("decidir_presenca", "urgente", "Some sozinha quando o suporte decidir.", {
          label: `Decidir a presença de ${nome}`,
          hint: `Fale com os dois antes de decidir. Até a decisão, o pagamento de ${nome} fica retido.`,
          atalho: "decidirPresenca",
          rotuloAtalho: "Decidir a presença",
        }),
      );
    } else if ((escolhido && stage === "SHIFT_ENDED_AWAITING_CONTRACTOR") || att === "PENDING_CONTRACTOR_CONFIRMATION") {
      // (O selo "turno acabou" de um serviço sem titular não pede presença: ninguém foi escolhido.)
      // B27: o contratante ainda não disse se foi. Urgente quando a régua manda ao suporte
      // (serviço não iniciado, ou iniciado pelo sistema, sem resposta, no fim + 1h40).
      const by = ops.presence?.startedBy ?? null;
      const vaiAoSuporte = (!by || by === "SYSTEM_GEO") && agora - fim >= 100 * MIN;
      acoes.push(
        dado("lembrar_confirmar_presenca", vaiAoSuporte ? "urgente" : "atencao", "Some sozinha quando o contratante responder.", {
          label: "Lembrar o contratante de confirmar a presença",
          hint: `O turno acabou e o contratante ainda não disse se ${nome} foi.`,
          atalho: "whatsappContratante",
        }),
      );
    } else if (stage === "ATTENDED") {
      // B30, B31: só com a presença confirmada (P13: falta não pede avaliação).
      if (ops.feedback && !ops.feedback.contractor) {
        acoes.push(
          dado("pedir_avaliacao_contratante", agora - fim >= DIA ? "urgente" : "atencao", "Some sozinha quando o contratante avaliar.", {
            hint: "A avaliação ajuda a escolher os próximos freelancers. Peça logo ao fim do turno.",
          }),
        );
      }
      if (ops.feedback && !ops.feedback.provider) {
        acoes.push(dado("pedir_avaliacao_freela", null, "Some sozinha quando o freelancer avaliar."));
      }
    }
    if ((stage === "ATTENDED" || stage === "NO_SHOW_CONFIRMED") && agora - fim < DIA) {
      acoes.push(conversa("registrar_ocorrencia", null));
    }
  }

  // B33: pagamento ao freelancer falhou (só quem tem Financeiro): o crédito (`status`) ou o saque
  // para a conta dele (`withdrawalStatus`, repasse COMPLETED com o saque FAILED — revisão ADM-3).
  const pagamentoFalhou = ops.payout?.status === "FAILED" || ops.payout?.withdrawalStatus === "FAILED";
  if (opts.financeiro && pagamentoFalhou) {
    acoes.push(
      dado("pagamento_falhou", "urgente", "Some sozinha quando o pagamento sair ou for marcado como pago por fora.", {
        label: `Pagamento de ${nome} falhou`,
        hint: `O pagamento de ${nome} não saiu. Abra o pagamento para repetir ou marcar como pago por fora.`,
        atalho: "abrirPagamento",
      }),
    );
  }

  // Os links vão prontos na ação (a gaveta e o modal só abrem).
  const verificacao = v.job ? `/verificacao-servicos?job=${encodeURIComponent(v.job.id)}` : "/verificacao-servicos";
  return acoes.map((a) =>
    a.atalho === "acharNoMapa"
      ? { ...a, href: mapaHref(v, opts.dia) }
      : a.atalho === "decidirPresenca"
        ? { ...a, href: verificacao }
        : a,
  );
}

/** Prioridade da vaga (regra 8): antes do turno, a régua de tempo de hoje; depois, o maior nível pendente. */
export function prioridadeRevista(
  bucket: VacancyBucket,
  janela: JanelaDaVaga,
  pendentes: SupportAction[],
  agora: number,
  v: Pick<VagaRevista, "startTime" | "endTime" | "tzShiftMinutes">,
): SupportPriority {
  const { inicio } = turnoDaVaga(v);
  if (inicio !== null && agora < inicio) return resolverPrioridade(bucket, janela);
  if (pendentes.some((a) => a.nivel === "urgente")) return "urgente";
  if (pendentes.some((a) => a.nivel === "atencao")) return "atencao";
  return "normal";
}

/** O tique de uma ação, como a gaveta lê (`useSupportChecklist().tique`). */
export type TiqueDe = (actionId: string) => { at: string; by?: string | null } | undefined;

/**
 * Um tique conta? Ação de dado: só o do sistema (o "Reenviar no grupo" tica `divulgar_grupo`).
 * Ação pessoal: só o tique feito depois que o titular de agora foi escolhido (P8).
 */
export function tiqueConta(acao: SupportAction, tique: { at: string } | undefined, titularDesde: string | null | undefined): boolean {
  if (!tique) return false;
  if (acao.tique === false) return acao.id === "divulgar_grupo";
  if (acao.pessoal && titularDesde) {
    const t = ms(tique.at);
    const desde = ms(titularDesde);
    if (t !== null && desde !== null && t < desde) return false;
  }
  return true;
}

/** Tique de um titular anterior (para a gaveta dizer "Feito antes da troca de freelancer"). */
export function tiqueDeOutroTitular(
  acao: SupportAction,
  tique: { at: string } | undefined,
  titularDesde: string | null | undefined,
): boolean {
  return !!tique && acao.tique !== false && !!acao.pessoal && !tiqueConta(acao, tique, titularDesde);
}

export interface PendenciasRevistas extends PendenciasDaVaga {
  revista: true;
  /** Ações de nível Atenção ainda pendentes (cartão e gaveta). */
  atencaoPendentes: SupportAction[];
  /** Ids das ações com caixa de marcar ainda pendentes ("Ticar as N restantes", P11). */
  ticaveisPendentes: string[];
}

export function resolverPendenciasRevistas(
  v: VagaRevista,
  bucket: VacancyBucket,
  janela: JanelaDaVaga,
  tiqueDe: TiqueDe,
  agora: number,
  opts: OpcoesRevistas,
): PendenciasRevistas {
  const acoes = acoesRevistas(v, agora, opts);
  const feita = (a: SupportAction) => tiqueConta(a, tiqueDe(a.id), v.titularDesde);
  const pendentes = acoes.filter((a) => !feita(a));
  return {
    revista: true,
    acoes,
    feitas: acoes.length - pendentes.length,
    total: acoes.length,
    criticasPendentes: pendentes.filter((a) => a.nivel === "urgente"),
    atencaoPendentes: pendentes.filter((a) => a.nivel === "atencao"),
    ticaveisPendentes: pendentes.filter((a) => a.tique !== false).map((a) => a.id),
    prioridade: prioridadeRevista(bucket, janela, pendentes, agora, v),
    concluida: pendentes.length === 0,
  };
}

/** A vaga ainda pede gente (Atenção ou Urgente pendente) — regra 4: fica no painel até 7 dias. */
export function temAcaoComNivel(p: Pick<PendenciasRevistas, "criticasPendentes" | "atencaoPendentes">): boolean {
  return p.criticasPendentes.length > 0 || p.atencaoPendentes.length > 0;
}

/**
 * A vaga do painel no formato das ações revistas. `null` = sem o bloco operacional (chave
 * desligada ou vaga com mais de 30 dias): a vaga segue a régua de hoje.
 */
export function vagaRevistaDe(raw: {
  id: string;
  status: string;
  startTime: string;
  endTime: string;
  tzShiftMinutes?: number;
  createdAt?: string | null;
  job?: { id: string; status: string } | null;
  paymentStatus?: "PAID" | "PENDING" | "NONE";
  paymentMethod?: string | null;
  nfseInvoice?: VacancyNfseInvoice | null;
  providerName?: string | null;
  timeline?: { hiredAt: string | null } | null;
  arrivalSignal?: { status?: string | null } | null;
  ops?: VacancyOps | null;
}): VagaRevista | null {
  if (!raw.ops) return null;
  return {
    id: raw.id,
    status: raw.status,
    startTime: raw.startTime,
    endTime: raw.endTime,
    tzShiftMinutes: raw.tzShiftMinutes,
    createdAt: raw.createdAt ?? null,
    job: raw.job ? { id: raw.job.id, status: raw.job.status } : null,
    paymentStatus: raw.paymentStatus,
    // Vaga faturada não tem cobrança pré-paga: o "Cobrar pagamento" não se aplica.
    faturada: isInvoicedVacancy(raw.paymentMethod, raw.nfseInvoice),
    providerName: raw.providerName ?? null,
    titularDesde: raw.timeline?.hiredAt ?? null,
    arrivalSignal: raw.arrivalSignal ?? null,
    ops: raw.ops,
  };
}
