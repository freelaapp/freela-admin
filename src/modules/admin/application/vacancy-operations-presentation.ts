import type { SupportCaseReason } from "../infrastructure/support-cases-api";
import type {
  UndoAutoStartResult,
  VacancyOperations,
  VacancyOps,
  VacancyOpsSupportCase,
} from "../infrastructure/vacancy-ops-api";
import { reasonLabel } from "./support-queue-presentation";
import { toWall, wallNowMs, type VacancyShift } from "@/lib/vacancy-clock";

/**
 * Textos do modo operacional do detalhe da vaga (lote da reunião de 30/11; telas.md a.6 e a.7):
 * o bloco "Agora" (uma frase) e os passos do Titular (confirmou, chegou, iniciou, compareceu?).
 * Puro (sem React): cada frase sai dos FATOS que a API manda (`ops` e `/operations`), nunca do
 * relógio sozinho.
 *
 * Onde o contrato da API não tem o fato, a parte da frase sai (ver o ledger da frente):
 * - a hora em que a empresa disse NÃO no "Compareceu?" e o prazo do freelancer (o fluxo só tem a
 *   abertura);
 * - "pelo site" × "pelo app" sem localização (sem localização não dá para saber de onde veio);
 * - o prazo do suplente chamado.
 */

export type OpsIcon = "✓" | "○" | "▶" | "✕" | "⚠" | "—";
export type OpsTone = "ok" | "wait" | "progress" | "bad" | "alert" | "none";

export interface OpsLine {
  icon: OpsIcon;
  text: string;
  tone: OpsTone;
  /** Atalho que a linha oferece (ex.: decidir a presença na Verificação de serviços). */
  link?: { href: string; label: string };
}

const SP_TZ = "America/Sao_Paulo";
const MIN = 60_000;

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

/**
 * "18h02" / "18h". `startTime`/`endTime` já são a hora da parede da cidade da vaga e saem como estão;
 * um INSTANTE (chegou, iniciou, prazo) leva o desloc. da vaga e sai no relógio dela.
 */
export function horaBr(iso: string, shift?: VacancyShift): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SP_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(toWall(iso, shift)));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return minute === "00" ? `${hour}h` : `${hour}h${minute}`;
}

function diaBr(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SP_TZ,
    day: "2-digit",
    month: "2-digit",
  }).format(d);
}

/**
 * "às 18h02" no mesmo dia de `now`; "em 29/11, às 18h02" em outro dia. `iso` e `now` são instantes;
 * o dia e a hora saem no relógio da vaga.
 */
export function aHora(iso: string, now: Date, shift?: VacancyShift): string {
  const d = new Date(toWall(iso, shift));
  return diaBr(d) === diaBr(new Date(wallNowMs(shift, now.getTime()))) ? `às ${horaBr(iso, shift)}` : `em ${diaBr(d)}, às ${horaBr(iso, shift)}`;
}

/** Duração como se fala: "12 min", "2h10", "3h", "2 dias". */
export function tempoFalado(duracaoMs: number): string {
  const totalMin = Math.max(1, Math.round(Math.abs(duracaoMs) / MIN));
  if (totalMin < 60) return `${totalMin} min`;
  if (totalMin < 48 * 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  }
  return `${Math.floor(totalMin / (24 * 60))} dias`;
}

/** "80 m" / "2,3 km". */
export function distanciaFalada(metros: number): string {
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${(Math.round(metros / 100) / 10).toFixed(1).replace(".", ",")} km`;
}

/** Primeiro nome para as frases ("Ana"); sem nome, "o freelancer". */
export function primeiroNome(nome: string | null | undefined): string {
  const n = nome?.trim().split(/\s+/)[0];
  return n || "o freelancer";
}

export interface OpsContext {
  /** O agora de verdade (instante). Para comparar com `shift` (parede), use `agoraNaVaga`. */
  now: Date;
  /** `startTime`/`endTime` em hora de parede; `tzShiftMinutes` ausente = Brasília (0). */
  shift: { startTime: string; endTime: string; tzShiftMinutes?: number };
  tzShiftMinutes?: number;
  /** Nome do titular (o cartão usa o inteiro; as frases, o primeiro nome). */
  nome: string | null;
  /** O bloco da lista ou o detalhe (que estende o bloco). */
  ops: VacancyOps;
  /** Detalhe `/operations`; ausente = ainda não chegou ou falhou (as linhas caem no "enquanto isso"). */
  operations?: VacancyOperations | null;
  /** Quando o titular confirmou (candidatura, detalhe ou bloco). */
  confirmedAt: string | null;
  /** Situação do pagamento da empresa (lista de vagas). */
  paymentStatus?: "PAID" | "PENDING" | "NONE";
  /** Link da Verificação de serviços (com `?job=` quando há serviço). */
  reviewHref: string;
  /**
   * A vaga não tem titular agora: voltou a aberta com o serviço marcado (o titular foi
   * desvinculado depois do pagamento). O "Agora" e o cartão não falam de um freelancer que não
   * existe (revisão ADM-2).
   */
  semTitular?: boolean;
}

/** Caso de contestação de presença aberto na Fila (o mais antigo). */
export function disputeCase(ops: VacancyOps): VacancyOpsSupportCase | null {
  return ops.openSupportCases.find((c) => c.reason === "ATTENDANCE_DISPUTE") ?? null;
}

/** Presença em disputa: o fluxo está com o freelancer/suporte ou há caso de contestação aberto. */
export function presencaEmDisputa(ops: VacancyOps): boolean {
  const s = ops.attendance?.status;
  return (
    s === "PENDING_PROVIDER_CONFIRMATION" ||
    s === "SUPPORT_TICKET_REQUESTED" ||
    disputeCase(ops) !== null
  );
}

/** O agora no relógio da vaga, em ms: o que se compara com `shift.startTime`/`endTime` (parede). */
export const agoraNaVaga = (ctx: OpsContext): number => wallNowMs(ctx.tzShiftMinutes, ctx.now.getTime());

function fimDoTurno(ctx: OpsContext): number {
  const end = ms(ctx.shift.endTime) ?? 0;
  const start = ms(ctx.shift.startTime) ?? end;
  // Turno que vira o dia (fim ≤ início no relógio): o fim é no dia seguinte.
  return end > start ? end : end + 24 * 60 * MIN;
}

const DECIDIR = (href: string) => ({ href, label: "Decidir em Verificação de serviços" });

// ─── Passo 1: confirmou ─────────────────────────────────────────────────────

export function passoConfirmou(confirmedAt: string | null, now: Date, shift?: VacancyShift): OpsLine {
  return confirmedAt
    ? { icon: "✓", text: `Confirmou ${aHora(confirmedAt, now, shift)}`, tone: "ok" }
    : { icon: "○", text: "Ainda não confirmou", tone: "wait" };
}

// ─── Passo 3: chegou ────────────────────────────────────────────────────────

export function passoChegada(ctx: OpsContext): OpsLine {
  const check = ctx.ops.arrivalCheck;
  const signal = ctx.operations?.arrivalSignal ?? null;
  if (check?.answer === "NOT_ARRIVED") {
    const at = check.answeredAt ? `, ${aHora(check.answeredAt, ctx.now, ctx.tzShiftMinutes)}` : "";
    // Residual API-6: o desfazer do início automático grava o "Não chegou" também quando é o
    // suporte quem desfaz, e o `ops` não diz quem foi: frase sem autor.
    if (check.autoStartUndoneAt) {
      return { icon: "✕", text: `Avisaram que não chegou${at} (início automático desfeito)`, tone: "bad" };
    }
    return { icon: "✕", text: `A empresa disse que não chegou${at}`, tone: "bad" };
  }
  if (signal?.text?.trim() && signal.status === "INSIDE") {
    return { icon: "✓", text: signal.text.trim(), tone: "ok" };
  }
  if (check?.answer === "ARRIVED") {
    const at = check.answeredAt ? `, ${aHora(check.answeredAt, ctx.now, ctx.tzShiftMinutes)}` : "";
    return { icon: "✓", text: `A empresa marcou que chegou${at}`, tone: "ok" };
  }
  if (signal?.text?.trim()) return { icon: "○", text: signal.text.trim(), tone: "wait" };
  return { icon: "○", text: "Sem sinal de chegada", tone: "wait" };
}

// ─── Passo 4: iniciou ───────────────────────────────────────────────────────

export function passoInicio(ctx: OpsContext): OpsLine {
  const nome = primeiroNome(ctx.nome);
  const start = ctx.operations?.start ?? null;
  const startedAt = start?.startedAt ?? ctx.ops.presence?.startedAt ?? null;
  const startedBy = start?.startedBy ?? ctx.ops.presence?.startedBy ?? null;
  const auto = start?.autoStart ?? null;

  if (!startedAt) {
    const undoneAt = auto?.undoneAt ?? ctx.ops.arrivalCheck?.autoStartUndoneAt ?? null;
    if (undoneAt) {
      // Quem desfez pode ser a empresa ("Não está aqui") ou o suporte (residual API-6): sem autor.
      return {
        icon: "✕",
        text: `Início automático desfeito ${aHora(undoneAt, ctx.now, ctx.tzShiftMinutes)}: avisaram que ${nome} não estava lá`,
        tone: "bad",
      };
    }
    const inicio = ms(ctx.shift.startTime);
    if (inicio !== null && agoraNaVaga(ctx) < inicio) {
      return {
        icon: "○",
        text: `Começa em ${tempoFalado(inicio - agoraNaVaga(ctx))} (${horaBr(ctx.shift.startTime)})`,
        tone: "none",
      };
    }
    const desde = inicio === null ? "" : ` · o turno começou há ${tempoFalado(agoraNaVaga(ctx) - inicio)}`;
    return { icon: "○", text: `Ainda não iniciou${desde}`, tone: "wait" };
  }

  const hora = horaBr(startedAt, ctx.tzShiftMinutes);
  if (startedBy === "SYSTEM_GEO") {
    const signal = ctx.operations?.arrivalSignal;
    const chegada =
      signal?.status === "INSIDE" && signal.capturedAt
        ? ` (o app marcou a chegada às ${horaBr(signal.capturedAt, ctx.tzShiftMinutes)})`
        : "";
    return {
      icon: "▶",
      text: `Iniciado automaticamente pela localização às ${hora}${chegada}`,
      tone: "progress",
    };
  }
  if (startedBy === "CONTRACTOR") {
    return { icon: "▶", text: `Iniciado pela empresa às ${hora}`, tone: "progress" };
  }
  if (startedBy === "PROVIDER" && start) {
    const d = start.distanceMeters;
    if (start.locationStatus === "OUTSIDE" && d !== null) {
      return { icon: "⚠", text: `Iniciou às ${hora}, pelo app, a ${distanciaFalada(d)} do local`, tone: "alert" };
    }
    if (start.locationStatus === "INSIDE" && d !== null) {
      return { icon: "▶", text: `Iniciou às ${hora}, pelo app, a ${distanciaFalada(d)} do local`, tone: "progress" };
    }
    return { icon: "▶", text: `Iniciou às ${hora}, sem localização`, tone: "progress" };
  }
  // Sem o detalhe (ou origem desconhecida): o horário, sem dizer como.
  return { icon: "▶", text: `Iniciou às ${hora}`, tone: "progress" };
}

// ─── Desfazer o início automático (residual API-6) ─────────────────────────

/**
 * O suporte pode desfazer o início automático pela localização (`POST .../auto-start/undo`, API
 * `fbd1c873`)? As mesmas condições que a API confere, para o botão não prometer o que ela recusa:
 * - o detalhe `/operations` chegou (ele é da mesma versão da API que a rota; só o bloco da lista
 *   não basta) e o serviço está iniciado pelo sistema (`SYSTEM_GEO`): depois do "Iniciar" do
 *   freelancer (adoção) o início é dele;
 * - o início automático existe e não foi desfeito;
 * - há titular (a API recusa com outra pessoa no lugar) e não há fluxo do "Compareceu?" (409);
 * - o turno não acabou (422).
 * A permissão (JOBS) é da tela: o painel só mostra o botão quando a página manda a vaga.
 */
export function podeDesfazerInicioAutomatico(ctx: OpsContext): boolean {
  const op = ctx.operations;
  const start = op?.start ?? null;
  if (!op || !start || ctx.semTitular || !op.principal) return false;
  if (start.startedBy !== "SYSTEM_GEO" || !start.startedAt) return false;
  if (!start.autoStart || start.autoStart.undoneAt) return false;
  if (ctx.ops.attendance || op.attendance) return false;
  return agoraNaVaga(ctx) < fimDoTurno(ctx);
}

// ─── Desvincular o titular ─────────────────────────────────────────────────

/**
 * Por que o "Desvincular da vaga" do titular não vale agora; `null` = vale. As mesmas recusas da
 * API (`admin-remove-candidacy.handler`), para o botão à vista não prometer o que ela recusa:
 * - serviço COMPLETED: inclusive o concluído sem ninguém tocar em "Iniciar" ("Compareceu" da
 *   empresa, "Finalizar e pagar", liberação automática), que não grava o início;
 * - repasse da vaga (`ops.payout`; ausente na API antiga = não se sabe, a API decide);
 * - serviço IN_PROGRESS ou com início gravado (a frase aponta o "Desfazer início automático"
 *   quando ele aparece no cartão).
 * `jobStatus` é o do serviço na lista de vagas (`raw.job?.status`); sem `ctx` (modal fora do modo
 * operacional), só ele decide. Limite conhecido: o check-in por código do fluxo antigo a tela não
 * sabe; ali a API responde com a frase dela ("O profissional já fez check-in…").
 */
export function motivoSemDesvincular(
  jobStatus: string | null | undefined,
  ctx?: OpsContext | null,
  opcoes: { podeDesfazerInicio?: boolean } = {},
): string | null {
  if (jobStatus === "COMPLETED") return "O serviço já terminou. Não dá para desvincular.";
  if (ctx?.ops.payout) return "Já há pagamento ao freelancer nesta vaga. Não dá para desvincular.";
  const comecou =
    jobStatus === "IN_PROGRESS" || !!(ctx?.operations?.start?.startedAt ?? ctx?.ops.presence?.startedAt);
  if (!comecou) return null;
  return opcoes.podeDesfazerInicio
    ? 'O serviço já começou. Não dá para desvincular. Se ele não está lá, use "Desfazer início automático" logo acima.'
    : "O serviço já começou. Não dá para desvincular.";
}

/** Textos da confirmação do desfazer (título, a prova do início e o que acontece). */
export function desfazerConfirmacao(ctx: OpsContext): {
  titulo: string;
  prova: string;
  consequencias: string[];
} {
  const nome = primeiroNome(ctx.nome);
  const start = ctx.operations?.start ?? null;
  const inicio = start?.autoStart?.at ?? start?.startedAt ?? null;
  const hora = inicio ? horaBr(inicio, ctx.tzShiftMinutes) : null;
  const signal = ctx.operations?.arrivalSignal ?? null;
  const chegada =
    signal?.status === "INSIDE" && signal.capturedAt ? ` (o app marcou a chegada às ${horaBr(signal.capturedAt, ctx.tzShiftMinutes)})` : "";
  const quando = hora ? ` às ${hora}` : "";
  return {
    titulo: `Desfazer o início automático de ${nome}?`,
    prova: `O sistema iniciou o serviço${quando} pela localização do app de ${nome}${chegada}. Use só quando a empresa avisar que ${nome} não está lá: confira com a empresa antes.`,
    consequencias: [
      hora ? `o serviço volta a agendado (o início das ${hora} é desfeito);` : "o serviço volta a agendado (o início é desfeito);",
      `segue o caminho do "Não chegou": registramos uma falta para ${nome}, que pode contestar;`,
      'se a vaga tiver suplente, ele é chamado como no "Não chegou" de hoje; sem suplente, a vaga entra na Fila do suporte;',
      `se ${nome} tocar em Iniciar depois, o serviço volta a andar e a falta sai sozinha.`,
    ],
  };
}

type Chamado = { name: string | null; expiresAt: string | null };

/**
 * Dois suplentes chamados juntos (fluxo da vaga): "João e Carla" e o prazo que vai mais longe, até
 * quando alguém ainda pode aceitar. `null` = só um chamado, ou API de antes (as frases de sempre).
 */
export function chamadosJuntos(
  primeiro: Chamado | null | undefined,
  outros: Chamado[] | undefined,
): { nomes: string; ate: string | null } | null {
  if (!primeiro || !outros?.length) return null;
  const todos = [primeiro, ...outros];
  const nomes = todos.map((o) => o.name?.trim().split(/\s+/)[0]).filter(Boolean);
  const prazos = todos.map((o) => o.expiresAt).filter((iso): iso is string => Boolean(iso));
  return {
    nomes: nomes.length === todos.length ? nomes.join(" e ") : `${todos.length} suplentes`,
    ate: prazos.sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null,
  };
}

/** O fim da frase dos dois chamados. Sem prazo na resposta, sai sem hora (nunca uma hora inventada). */
export function quemAceitarPrimeiro(ate: string | null, hora: (iso: string) => string, quem: "Quem" | "quem" = "Quem"): string {
  return `${quem} aceitar primeiro${ate ? ` até ${hora(ate)}` : ""} entra no lugar.`;
}

/** O aviso depois do desfazer, pelo que a API respondeu. */
export function desfazerResultado(nomeCompleto: string | null, r: UndoAutoStartResult, now: Date, shift?: VacancyShift): string {
  const nome = primeiroNome(nomeCompleto);
  if (r.outcome === "ALREADY_REPORTED") {
    const quando = r.reportedAt ? ` ${aHora(r.reportedAt, now, shift)}` : "";
    return `Alguém já tinha avisado${quando} que ${nome} não chegou. Nada mudou agora.`;
  }
  if (r.outcome === "JOB_STARTED") {
    return `${nome} tocou em Iniciar enquanto você desfazia: o serviço segue, iniciado pelo freelancer.`;
  }
  const base = `Início desfeito. Registramos que ${nome} não chegou`;
  const c = r.consequence;
  if (!c) return `${base}. O suplente ou o caso na Fila saem no próximo minuto.`;
  if (c.kind === "CALLED") {
    if (c.approvalRequestId) return `${base}. A chamada do suplente espera o OK da empresa.`;
    const juntos = chamadosJuntos({ name: c.reserveFirstName, expiresAt: c.expiresAt }, c.alsoOfferedTo);
    if (juntos) {
      return `${base} e chamamos ${juntos.nomes}. ${quemAceitarPrimeiro(juntos.ate, (iso) => horaBr(iso, shift))}`;
    }
    if (c.reserveFirstName) {
      const posicao = c.position ? ` (suplente ${c.position})` : "";
      const prazo = c.expiresAt ? `, que tem até ${horaBr(c.expiresAt, shift)} para aceitar` : "";
      return `${base} e chamamos ${c.reserveFirstName}${posicao}${prazo}.`;
    }
    return `${base} e abrimos a chamada do suplente.`;
  }
  const noticia = c.supportNewsBy
    ? `: o caso está na Fila do suporte (a empresa espera notícia até ${horaBr(c.supportNewsBy, shift)})`
    : "";
  return `${base}. A vaga não tem suplente agora${noticia}.`;
}

const MUDOU: Record<string, string> = {
  NOT_HERE_CANCELLED: "ela foi cancelada",
  NOT_HERE_REPLACED: "outra pessoa é a titular agora",
  NOT_HERE_NOT_AUTO_START: "o serviço não está mais iniciado pelo sistema",
  NOT_HERE_ALREADY_DECIDED: "a presença já foi decidida",
};

/**
 * O erro do desfazer, em texto do suporte. `indisponivel` = a rota não serve agora (chave
 * desligada ou API de antes): o botão sai. `tentarDeNovo` = falha de rede ou do servidor: o
 * diálogo continua aberto.
 */
export function desfazerErro(e: { status: number | null; code: string | null; message: string | null }): {
  text: string;
  indisponivel: boolean;
  tentarDeNovo: boolean;
} {
  const fim = (text: string, indisponivel = false) => ({ text, indisponivel, tentarDeNovo: false });
  if (e.status === 404) {
    // Os 404 da própria rota têm código; qualquer outro 404 é a rota que não existe nesta versão da
    // API (o filtro global manda `NOT_FOUND`, o `HttpStatus[404]`).
    if (e.code === "VACANCY_NOT_FOUND") return fim("A vaga não foi encontrada. Ela pode ter sido apagada.");
    if (e.code === "ARRIVAL_CHECK_NOT_FOUND") {
      return fim("Esta vaga não tem o registro do início automático. Veja como ela está.");
    }
    if (e.code === "FEATURE_DISABLED") return fim("O desfazer do início automático está desligado agora.", true);
    return fim("Esta versão da API ainda não tem o desfazer do início automático.", true);
  }
  if (e.status === 409) {
    const detalhe = (e.code && MUDOU[e.code]) || "ela mudou enquanto você confirmava";
    return fim(`A vaga mudou: ${detalhe}. Veja como ela está.`);
  }
  if (e.status === 422 && e.code === "NOT_HERE_SHIFT_ENDED") {
    return fim('O turno já acabou: a presença agora se decide pelo "Compareceu?" e, se houver dúvida, na Verificação de serviços.');
  }
  if (e.status === 403) return fim("Você não tem a permissão de Vagas para desfazer o início.");
  if (e.status !== null && e.status >= 400 && e.status < 500) {
    return fim(e.message?.trim() || "A API recusou o desfazer. Veja como a vaga está.");
  }
  return { text: "Não foi possível desfazer agora. Verifique a conexão e tente de novo.", indisponivel: false, tentarDeNovo: true };
}

// ─── Passo 5: compareceu? ───────────────────────────────────────────────────

export function passoCompareceu(ctx: OpsContext): OpsLine {
  const nome = primeiroNome(ctx.nome);
  const att = ctx.ops.attendance;
  const caso = disputeCase(ctx.ops);
  const status = att?.status ?? null;
  const fim = fimDoTurno(ctx);

  if (status === "REFUND_REQUESTED") {
    if (att?.adminOutcome === "NO_SHOW") return { icon: "✕", text: "Falta confirmada pelo suporte", tone: "bad" };
    if (att?.providerDecision === false) {
      return { icon: "✕", text: `Falta confirmada: ${nome} disse que não foi`, tone: "bad" };
    }
    return { icon: "✕", text: "Falta confirmada", tone: "bad" };
  }
  if (status === "REPASSE_RELEASED" || status === "EVALUATED_AWAITING_END") {
    if (att?.adminOutcome === "ATTENDED") return { icon: "✓", text: "O suporte confirmou a presença", tone: "ok" };
    if (att?.contractorDecision === true) {
      return { icon: "✓", text: "A empresa confirmou a presença", tone: "ok" };
    }
    return { icon: "✓", text: "Presença confirmada", tone: "ok" };
  }
  if (status === "PENDING_PROVIDER_CONFIRMATION") {
    return {
      icon: "✕",
      text: `A empresa disse que não foi · esperando ${nome} responder`,
      tone: "bad",
      link: DECIDIR(ctx.reviewHref),
    };
  }
  if (status === "SUPPORT_TICKET_REQUESTED") {
    return { icon: "⚠", text: "Com o suporte: decidir a presença", tone: "alert", link: DECIDIR(ctx.reviewHref) };
  }
  if (caso) {
    // Contestação aberta no meio do turno ("Não está aqui" depois de o freelancer iniciar).
    const abertoNaParede = ms(toWall(caso.openedAt, ctx.tzShiftMinutes));
    const duranteTurno = abertoNaParede !== null && abertoNaParede < fim;
    const text = duranteTurno
      ? `Com o suporte: a empresa disse ${aHora(caso.openedAt, ctx.now, ctx.tzShiftMinutes)} que ${nome} não está lá`
      : "Com o suporte: decidir a presença";
    return { icon: "⚠", text, tone: "alert", link: DECIDIR(ctx.reviewHref) };
  }
  // Vaga congelada: a pergunta à empresa continua aberta, mas o dinheiro está parado.
  if (ctx.ops.presence?.paymentUnderReview) {
    return {
      icon: "⚠",
      text: `Congelada: ninguém disse se ${nome} foi. O pagamento está parado.`,
      tone: "alert",
      link: DECIDIR(ctx.reviewHref),
    };
  }
  if (status === "PENDING_CONTRACTOR_CONFIRMATION") {
    return {
      icon: "○",
      text: `A empresa ainda não respondeu (perguntada ${aHora(att!.openedAt, ctx.now, ctx.tzShiftMinutes)})`,
      tone: "wait",
    };
  }
  if (ctx.ops.presence?.stage === "ATTENDED") return { icon: "✓", text: "Serviço concluído", tone: "ok" };
  if (agoraNaVaga(ctx) < fim) {
    return {
      icon: "○",
      text: `Compareceu? Pergunta à empresa depois do fim do turno (${horaBr(ctx.shift.endTime)})`,
      tone: "none",
    };
  }
  return { icon: "○", text: "Compareceu? Ainda não perguntado à empresa", tone: "wait" };
}

// ─── Bloco "Agora" ──────────────────────────────────────────────────────────

/**
 * A frase do bloco "Agora" (telas.md a.7). Precedência: disputa aberta vence tudo (R5), depois o
 * desfecho, o fim do turno, o andamento, o "não chegou", o atraso e o antes do turno.
 */
export function agoraFrase(ctx: OpsContext): OpsLine {
  const nome = primeiroNome(ctx.nome);
  const ops = ctx.ops;
  const now = agoraNaVaga(ctx);
  const inicio = ms(ctx.shift.startTime);
  const fim = fimDoTurno(ctx);
  const termina = now < fim ? ` Termina em ${tempoFalado(fim - now)} (${horaBr(ctx.shift.endTime)}).` : "";
  const stage = ops.presence?.stage ?? null;
  const status = ops.attendance?.status ?? null;
  const caso = disputeCase(ops);

  if (status === "PENDING_PROVIDER_CONFIRMATION") {
    return {
      icon: "⚠",
      text: `A empresa disse que ${nome} não foi. Esperando ${nome} responder.`,
      tone: "alert",
    };
  }
  if (status === "SUPPORT_TICKET_REQUESTED") {
    return {
      icon: "⚠",
      text: `Com o suporte. ${nome} diz que foi; a empresa diz que não.`,
      tone: "alert",
    };
  }
  if (caso) {
    const aberto = ms(toWall(caso.openedAt, ctx.tzShiftMinutes));
    if (aberto !== null && aberto < fim) {
      return {
        icon: "⚠",
        text: `Com o suporte. A empresa disse ${aHora(caso.openedAt, ctx.now, ctx.tzShiftMinutes)} que ${nome} não está lá. O pagamento de ${nome} fica retido até a decisão.`,
        tone: "alert",
      };
    }
    return { icon: "⚠", text: `Com o suporte: decidir a presença de ${nome}.`, tone: "alert" };
  }
  if (stage === "NO_SHOW_CONFIRMED") return { icon: "✕", text: "Falta confirmada.", tone: "bad" };
  if (ctx.semTitular && stage !== "ATTENDED") {
    // Sem titular: nada de "ainda não confirmou/iniciou" nem "falta o contratante confirmar".
    if (inicio !== null && now < inicio) {
      return {
        icon: "⚠",
        text: `Começa em ${tempoFalado(inicio - now)} (${horaBr(ctx.shift.startTime)}). A vaga está sem titular.`,
        tone: "alert",
      };
    }
    if (inicio !== null && now < fim) {
      return {
        icon: "⚠",
        text: `O turno começou há ${tempoFalado(now - inicio)} (${horaBr(ctx.shift.startTime)}). A vaga está sem titular.`,
        tone: "alert",
      };
    }
    return {
      icon: "⚠",
      text: `O turno acabou há ${tempoFalado(now - fim)} (${horaBr(ctx.shift.endTime)}). A vaga ficou sem titular.`,
      tone: "alert",
    };
  }
  if (stage === "ATTENDED") {
    const confirmou = ops.attendance?.contractorDecision === true;
    if (ops.openContestation) {
      // A empresa contestou o serviço (até 48 h depois do fim): não some atrás do "Concluída"
      // (revisão ADM-5). A contestação não muda o pagamento; quem confere é o suporte.
      return {
        icon: "⚠",
        text: confirmou
          ? "Concluída. A empresa confirmou a presença, mas há uma contestação dela aberta."
          : "Concluída, mas há uma contestação da empresa aberta.",
        tone: "alert",
      };
    }
    return {
      icon: "✓",
      text: confirmou ? "Concluída. A empresa confirmou a presença." : "Concluída.",
      tone: "ok",
    };
  }
  if (stage === "SHIFT_ENDED_AWAITING_CONTRACTOR") {
    if (ops.presence?.paymentUnderReview) {
      return {
        icon: "⚠",
        text: `O turno acabou há ${tempoFalado(now - fim)} (${horaBr(ctx.shift.endTime)}). Ninguém disse se ${nome} foi: o pagamento está parado até alguém responder.`,
        tone: "alert",
      };
    }
    return {
      icon: "⚠",
      text: `O turno acabou há ${tempoFalado(now - fim)} (${horaBr(ctx.shift.endTime)}). Falta a empresa confirmar se ${nome} foi.`,
      tone: "alert",
    };
  }
  if (stage === "STARTED") {
    const passo = passoInicio(ctx);
    const by = ctx.operations?.start?.startedBy ?? ops.presence?.startedBy ?? null;
    const startedAt = ctx.operations?.start?.startedAt ?? ops.presence?.startedAt ?? null;
    let como: string;
    if (by === "SYSTEM_GEO" && startedAt) {
      como = `Iniciado automaticamente pela localização às ${horaBr(startedAt, ctx.tzShiftMinutes)}.`;
    } else if (by === "CONTRACTOR" && startedAt) {
      como = `A empresa marcou que ${nome} chegou, às ${horaBr(startedAt, ctx.tzShiftMinutes)}.`;
    } else {
      // "Iniciou às 18h02, pelo app, a 80 m do local" → "Ana iniciou às 18h02, pelo app, a 80 m do local."
      como = `${nome} ${passo.text.charAt(0).toLowerCase()}${passo.text.slice(1)}.`;
    }
    return { icon: "▶", text: `Em andamento. ${como}${termina}`, tone: "progress" };
  }
  if (stage === "NOT_ARRIVED_REPORTED") {
    const check = ops.arrivalCheck;
    const quando = check?.answeredAt ? `, ${horaBr(check.answeredAt, ctx.tzShiftMinutes)}` : "";
    const chamado = ctx.operations?.reserves.find((r) => r.status === "OFFERED");
    const suplente =
      check?.outcome === "CALLED"
        ? chamado
          ? ` ${primeiroNome(chamado.name)}, suplente ${chamado.position}, foi chamado.`
          : " O suplente foi chamado."
        : "";
    // Residual API-6: depois do desfazer do início automático, o aviso pode ter sido do suporte.
    const quem = check?.autoStartUndoneAt ? "início automático desfeito" : "empresa";
    return { icon: "⚠", text: `${nome} não chegou (${quem}${quando}).${suplente}`, tone: "alert" };
  }
  if (stage === "AWAITING_START" && inicio !== null) {
    const check = ops.arrivalCheck;
    if (check?.askedAt && !check.answer) {
      return {
        icon: "⚠",
        text: `O turno começou há ${tempoFalado(now - inicio)}. A empresa foi perguntada às ${horaBr(check.askedAt, ctx.tzShiftMinutes)} se ${nome} chegou.`,
        tone: "alert",
      };
    }
    return {
      icon: "⚠",
      text: `O turno começou há ${tempoFalado(now - inicio)} (${horaBr(ctx.shift.startTime)}). ${nome} ainda não iniciou.`,
      tone: "alert",
    };
  }
  if (inicio !== null && now < inicio) {
    const comeca = `Começa em ${tempoFalado(inicio - now)} (${horaBr(ctx.shift.startTime)}).`;
    if (!ops.presence && ctx.paymentStatus && ctx.paymentStatus !== "PAID") {
      return { icon: "⚠", text: `${comeca} Falta o pagamento da empresa.`, tone: "alert" };
    }
    if (ctx.confirmedAt) {
      return { icon: "○", text: `${comeca} ${nome} confirmou ${aHora(ctx.confirmedAt, ctx.now, ctx.tzShiftMinutes)}.`, tone: "none" };
    }
    return { icon: "⚠", text: `${comeca} ${nome} ainda não confirmou.`, tone: "alert" };
  }
  return { icon: "○", text: `${nome} é o titular desta vaga.`, tone: "none" };
}

// ─── Cartão do Titular: avisos do suporte (telas.md a.5) ────────────────────

/** "desde 18h20" no mesmo dia de `now`; "desde 28/11, 16h30" em outro dia. */
function desde(iso: string, now: Date, shift?: VacancyShift): string {
  const d = new Date(toWall(iso, shift));
  return diaBr(d) === diaBr(new Date(wallNowMs(shift, now.getTime()))) ? `desde ${horaBr(iso, shift)}` : `desde ${diaBr(d)}, ${horaBr(iso, shift)}`;
}

/**
 * As linhas "Caso no suporte" e "Contestação da empresa" do cartão do Titular (telas.md a.5;
 * revisão ADM-5), com os dados que o bloco `ops` já traz:
 * - um caso aberto na Fila por linha, menos a contestação de presença (`ATTENDANCE_DISPUTE`), que
 *   já aparece no passo 5 com o link para decidir;
 * - a contestação da empresa (até 48 h depois do fim). O bloco só diz que há uma aberta: a hora
 *   e o motivo ficam na página Contestações.
 * Sem caso e sem contestação: nenhuma linha.
 */
export function avisosDoSuporte(ctx: OpsContext): OpsLine[] {
  const linhas: OpsLine[] = ctx.ops.openSupportCases
    .filter((c) => c.reason !== "ATTENDANCE_DISPUTE")
    .map((c): OpsLine => ({
      icon: "⚠",
      text: `Caso no suporte: ${reasonLabel({ reason: c.reason as SupportCaseReason, risk: null }, "")} ${desde(c.openedAt, ctx.now, ctx.tzShiftMinutes)}`,
      tone: "alert",
      link: { href: "/fila-do-suporte", label: "Abrir o caso" },
    }));
  if (ctx.ops.openContestation) {
    linhas.push({
      icon: "⚠",
      text: "A empresa contestou este serviço",
      tone: "alert",
      link: { href: "/contestacoes", label: "Abrir a contestação" },
    });
  }
  return linhas;
}

// ─── Linha "Pagamento:" (só Financeiro): o pagamento que falhou ────────────

/** Onde o Financeiro reenvia o saque que falhou ("Saques que falharam"). */
const REENVIAR_SAQUE = { href: "/financeiro?aba=pagamentos-aos-freelancers", label: "Reenviar no Financeiro" };

/**
 * "Pagamento falhou" (residual ADM-3; API `6c88f199`): o crédito do repasse falhou (`status`) ou o
 * saque do crédito para a conta do freelancer falhou (`withdrawalStatus`, repasse `COMPLETED`, caso
 * de 17/10). O bloco do repasse (`by-vacancy`) não tem o saque: sem esta linha ele dizia
 * "Concluído". A hora é a do PEDIDO do saque (a API não tem a da falha), e o texto diz isso. O pago
 * à mão com a marca antiga (`PAID_MANUALLY`) não é falha. `null` = nada a avisar.
 */
export function pagamentoFalhou(ctx: OpsContext): OpsLine | null {
  const payout = ctx.ops.payout;
  if (!payout) return null;
  const de = ctx.nome?.trim() ? `de ${primeiroNome(ctx.nome)}` : "do freelancer";
  if (payout.withdrawalStatus === "FAILED") {
    const pedido = payout.withdrawalFailure?.requestedAt ?? null;
    const quando = pedido && ms(pedido) !== null ? ` (saque pedido ${aHora(pedido, ctx.now, ctx.tzShiftMinutes)})` : "";
    return {
      icon: "⚠",
      text: `Pagamento falhou: o Pix para a conta ${de} não saiu${quando}`,
      tone: "alert",
      link: REENVIAR_SAQUE,
    };
  }
  if (payout.status === "FAILED") {
    return { icon: "⚠", text: `Pagamento falhou: o Pix ${de} não saiu`, tone: "alert" };
  }
  return null;
}

// ─── Cartão do Titular e dos suplentes: números e distância ────────────────

const decimal = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");

/** "★ 4,8 (23) · Score 92 · Ouro"; sem avaliação: "Sem avaliações ainda · Score 92 · Ouro". */
export function numerosDoFreelancer(p: {
  averageRating: number | null;
  totalRatings: number;
  reputationScore?: number | null;
  tierLabel?: string | null;
}): string {
  const nota =
    p.averageRating !== null && p.totalRatings > 0
      ? `★ ${decimal(p.averageRating)} (${p.totalRatings})`
      : "Sem avaliações ainda";
  const score = typeof p.reputationScore === "number" ? `Score ${Math.round(p.reputationScore)}` : null;
  return [nota, score, p.tierLabel?.trim() || null].filter(Boolean).join(" · ");
}

/** "Casa a 4,2 km da vaga" · aproximada: "Casa a ~4,2 km da vaga (aprox.)" · sem dado. */
export function casaDaVaga(p: {
  distanceInKm: number | null;
  distanceApprox: boolean;
  distance?: { km: number; approx: boolean } | null;
}): string {
  const km = p.distance ? p.distance.km : p.distanceInKm;
  const approx = p.distance ? p.distance.approx : p.distanceApprox;
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) {
    return "Distância de casa indisponível";
  }
  return approx ? `Casa a ~${decimal(km)} km da vaga (aprox.)` : `Casa a ${decimal(km)} km da vaga`;
}

/** Situação do suplente: "Em espera" (`HELD`) · "Chamado: esperando o aceite" (`OFFERED`). */
export function situacaoDoSuplente(status: string): string {
  if (status === "OFFERED") return "Chamado: esperando o aceite";
  if (status === "HELD") return "Em espera";
  return status;
}
