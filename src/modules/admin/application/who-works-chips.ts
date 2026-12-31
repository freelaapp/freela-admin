import type {
  VacancyCandidacyItem,
  VacancyPrestartCheck,
  VacancyReserveCallView,
  VacancyReserveItem,
  VacancyReservesView,
} from "../infrastructure/admin-api";
import { MOTIVO, POR_QUEM } from "./reserve-history-labels";
import type { VacancyShift } from "@/lib/vacancy-clock";
import {
  agoraNaVaga,
  aHora,
  chamadosJuntos,
  quemAceitarPrimeiro,
  horaBr,
  passoCompareceu,
  passoInicio,
  presencaEmDisputa,
  primeiroNome,
  tempoFalado,
  type OpsContext,
  type OpsIcon,
  type OpsTone,
} from "./vacancy-operations-presentation";

/**
 * Selos de "Quem vai trabalhar" (desenho de 07/12, 01-tela-vaga-reservas.md §2.3 a §2.5). Puro,
 * sem React e sem relógio próprio: tudo usa `ctx.now` / `now`. Cada pessoa tem UM selo (ícone +
 * texto + cor) e uma linha de detalhe; o `kind` é estável para a tela escolher o botão sem
 * reler as regras.
 *
 * TODO(api): selo "A caminho" (regra 8 da tabela). Precisa do campo novo
 * `operations.approach: 'EN_ROUTE' | null` (+ `approachAt`), que a API ainda não manda, da chave
 * PRESENCE_APPROACH_ENABLED, do app 1.0.56 e da leitura do jurídico. Quando existir, entra na
 * cadeia de `seloDoTitular` entre "Disse que não vai" e "Ainda não iniciou", só nos estágios
 * SCHEDULED e AWAITING_START. Sem o campo, este selo nunca aparece e nenhum outro cai no lugar
 * dele: quem avisou que está a caminho continua em "Confirmou" ou "Ainda não iniciou".
 */

export type TitularChipKind =
  | "COM_O_SUPORTE"
  | "NAO_FOI"
  | "FOI"
  | "A_CONFIRMAR"
  | "EM_ANDAMENTO"
  | "CHEGOU"
  | "DISSE_QUE_NAO_VAI"
  | "AINDA_NAO_INICIOU"
  | "NAO_RESPONDEU"
  | "CONFIRMOU"
  | "SEM_DADO";

export type PersonChipKind = TitularChipKind | "SUPLENTE_AGUARDANDO" | "SUPLENTE_CHAMADO" | "SAIU_DA_VAGA";

export interface PersonChip {
  kind: PersonChipKind;
  texto: string;
  icone: OpsIcon;
  tone: OpsTone;
  /** Uma linha embaixo do selo. */
  detalhe: string;
  /** Atalho que o selo oferece (ex.: decidir a presença na Verificação de serviços). */
  link?: { href: string; label: string };
}

const msOf = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

const CANAL: Record<string, string> = {
  in_app: "app",
  magic_link: "link",
  whatsapp_button: "WhatsApp",
  admin: "painel (telefone)",
};

/** Estágios do titular em que o selo do "antes do início" vale (ou sem presença). */
const ANTES_DO_INICIO = new Set(["SCHEDULED", "AWAITING_START"]);

function comecouHa(ctx: OpsContext): number | null {
  const inicio = msOf(ctx.shift.startTime);
  if (inicio === null || agoraNaVaga(ctx) < inicio) return null;
  return agoraNaVaga(ctx) - inicio;
}

function confirmouDetalhe(ctx: OpsContext, check?: VacancyPrestartCheck | null): string {
  const partes: string[] = [];
  if (ctx.confirmedAt) partes.push(`Confirmou ${aHora(ctx.confirmedAt, ctx.now, ctx.tzShiftMinutes)}`);
  if (check?.status === "CONFIRMED" && check.answeredAt) {
    const canal = check.answerChannel ? CANAL[check.answerChannel] : null;
    partes.push(`Confirmação do dia: vai (${horaBr(check.answeredAt, ctx.tzShiftMinutes)}${canal ? `, ${canal}` : ""})`);
  }
  return partes.join(" · ");
}

/**
 * O selo do titular. A primeira regra que valer ganha; é a mesma precedência do "Agora"
 * (`agoraFrase`) e do passo "Compareceu?" (`passoCompareceu`).
 */
export function seloDoTitular(ctx: OpsContext, prestartCheck?: VacancyPrestartCheck | null): PersonChip {
  const nome = primeiroNome(ctx.nome);
  const ops = ctx.ops;
  const stage = ops.presence?.stage ?? null;
  const attStatus = ops.attendance?.status ?? null;
  const sinal = ctx.operations?.arrivalSignal ?? null;
  const check = ops.arrivalCheck;
  const prestart = prestartCheck?.status ?? null;

  // 1. Com o suporte (vale em qualquer estágio).
  if (presencaEmDisputa(ops) || stage === "IN_SUPPORT_REVIEW") {
    const jaDecidido =
      attStatus === "REFUND_REQUESTED" || attStatus === "REPASSE_RELEASED" || attStatus === "EVALUATED_AWAITING_END";
    // `passoCompareceu` olha o desfecho antes do caso aberto: com os dois, o texto dele diria
    // "Falta confirmada" sob um selo "Com o suporte". Aqui o detalhe diz o que está aberto.
    const linha = jaDecidido ? null : passoCompareceu(ctx);
    return {
      kind: "COM_O_SUPORTE",
      texto: "Com o suporte",
      icone: "⚠",
      tone: "alert",
      detalhe: linha ? linha.text : `Há um caso aberto no suporte sobre a presença de ${nome}.`,
      link: linha?.link ?? { href: ctx.reviewHref, label: "Decidir em Verificação de serviços" },
    };
  }

  // 2. Não foi.
  if (stage === "NO_SHOW_CONFIRMED" || attStatus === "REFUND_REQUESTED" || stage === "NOT_ARRIVED_REPORTED") {
    let detalhe: string;
    if (attStatus === "REFUND_REQUESTED") detalhe = passoCompareceu(ctx).text;
    else if (stage === "NOT_ARRIVED_REPORTED") {
      const quando = check?.answeredAt ? ` ${aHora(check.answeredAt, ctx.now, ctx.tzShiftMinutes)}` : "";
      detalhe = `A empresa avisou${quando} que ${nome} não chegou. Fica registrada uma falta; ${nome} pode contestar.`;
    } else detalhe = "Falta confirmada pelo suporte.";
    return { kind: "NAO_FOI", texto: "Não foi", icone: "✕", tone: "bad", detalhe };
  }

  // 3. Foi.
  if (stage === "ATTENDED" || attStatus === "REPASSE_RELEASED" || attStatus === "EVALUATED_AWAITING_END") {
    return { kind: "FOI", texto: "Foi", icone: "✓", tone: "ok", detalhe: passoCompareceu(ctx).text };
  }

  // 4. A confirmar (o turno acabou e a empresa ainda não disse). Congelada: mesma espécie, outro texto.
  if (ops.presence?.paymentUnderReview) {
    return {
      kind: "A_CONFIRMAR",
      texto: "Congelada",
      icone: "⚠",
      tone: "alert",
      detalhe: `O turno acabou às ${horaBr(ctx.shift.endTime)} e ninguém disse se ${nome} foi. O pagamento está parado até alguém dizer. ${passoInicio(ctx).text}.`,
      link: { href: ctx.reviewHref, label: "Decidir em Verificação de serviços" },
    };
  }
  if (stage === "SHIFT_ENDED_AWAITING_CONTRACTOR" || attStatus === "PENDING_CONTRACTOR_CONFIRMATION") {
    return {
      kind: "A_CONFIRMAR",
      texto: "A confirmar",
      icone: "○",
      tone: "wait",
      detalhe: `O turno acabou às ${horaBr(ctx.shift.endTime)}. Falta a empresa dizer se ${nome} foi. ${passoInicio(ctx).text}.`,
    };
  }

  // 5. Em andamento (mesma palavra do "Agora" e do selo da lista).
  if (stage === "STARTED") {
    const inicio = passoInicio(ctx);
    return {
      kind: "EM_ANDAMENTO",
      texto: "Em andamento",
      icone: "▶",
      tone: "progress",
      detalhe: `${inicio.icon === "⚠" ? "⚠ " : ""}${inicio.text}`,
    };
  }

  const antes = stage !== null && ANTES_DO_INICIO.has(stage);

  if (antes) {
    // 6. Chegou (sinal de chegada ou a empresa marcou que chegou).
    if (sinal?.status === "INSIDE" || check?.answer === "ARRIVED") return chegou(ctx);
    // 7. Disse que não vai.
    if (prestart === "DECLINED") return disseQueNaoVai(ctx, prestartCheck);
    // 8. A caminho: ver o TODO(api) no topo do arquivo. Sem o campo, nunca aparece.
    // 9. Ainda não iniciou: vem do estágio, não do relógio do navegador. Diz "não iniciou", não
    // "não chegou": o iPhone falha na leitura e a pessoa pode estar no local.
    if (stage === "AWAITING_START") return aindaNaoIniciou(ctx, prestartCheck);
  }

  if (stage === null) {
    // `presence` nulo: antes do início vale Confirmou/Não respondeu; depois dele, sem dado.
    const jaComecou = comecouHa(ctx) !== null;
    if (jaComecou) return semDado();
    if (sinal?.status === "INSIDE" || check?.answer === "ARRIVED") return chegou(ctx);
    if (prestart === "DECLINED") return disseQueNaoVai(ctx, prestartCheck);
  }

  // 10 e 11 (SCHEDULED, ou sem presença antes do início).
  if (stage === "SCHEDULED" || stage === null) {
    if (!ctx.confirmedAt || prestart === "SENT" || prestart === "NO_RESPONSE") {
      let detalhe: string;
      if (!ctx.confirmedAt) detalhe = "Ainda não confirmou o aceite.";
      else if (prestart === "SENT") {
        detalhe = `Confirmação do dia enviada ${prestartCheck?.sentAt ? aHora(prestartCheck.sentAt, ctx.now, ctx.tzShiftMinutes) : "agora há pouco"}, sem resposta.`;
      } else {
        detalhe = `Não respondeu à confirmação do dia${prestartCheck?.deadlineAt ? ` (prazo ${horaBr(prestartCheck.deadlineAt, ctx.tzShiftMinutes)})` : ""}.`;
      }
      return { kind: "NAO_RESPONDEU", texto: "Não respondeu", icone: "○", tone: "wait", detalhe };
    }
    return {
      kind: "CONFIRMOU",
      texto: "Confirmou",
      icone: "✓",
      tone: "ok",
      detalhe: confirmouDetalhe(ctx, prestartCheck),
    };
  }

  // 12. Qualquer outro caso.
  return semDado();
}

function semDado(): PersonChip {
  return {
    kind: "SEM_DADO",
    texto: "Sem dado de presença",
    icone: "—",
    tone: "none",
    detalhe: "Veja os passos abaixo.",
  };
}

function chegou(ctx: OpsContext): PersonChip {
  const sinal = ctx.operations?.arrivalSignal ?? null;
  const check = ctx.ops.arrivalCheck;
  const base =
    sinal?.status === "INSIDE" && sinal.text?.trim()
      ? sinal.text.trim()
      : `A empresa marcou que chegou${check?.answeredAt ? `, ${aHora(check.answeredAt, ctx.now, ctx.tzShiftMinutes)}` : ""}`;
  return {
    kind: "CHEGOU",
    texto: "Chegou",
    icone: "✓",
    tone: "ok",
    detalhe: `${base}. Ainda não tocou em Iniciar.`,
  };
}

function disseQueNaoVai(ctx: OpsContext, check?: VacancyPrestartCheck | null): PersonChip {
  const quando = check?.answeredAt ? `Avisou ${aHora(check.answeredAt, ctx.now, ctx.tzShiftMinutes)}, na confirmação do dia.` : "Avisou na confirmação do dia.";
  const empresa =
    check?.contractorDecision === "KEEP" ? "A empresa decidiu manter." : "A empresa ainda não decidiu.";
  return {
    kind: "DISSE_QUE_NAO_VAI",
    texto: "Disse que não vai",
    icone: "✕",
    tone: "bad",
    detalhe: `${quando} ${empresa}`,
  };
}

function aindaNaoIniciou(ctx: OpsContext, check?: VacancyPrestartCheck | null): PersonChip {
  const ha = comecouHa(ctx);
  const partes: string[] = [];
  partes.push(
    ha === null
      ? "Sem sinal de chegada."
      : `O turno começou há ${tempoFalado(ha)} (${horaBr(ctx.shift.startTime)}). Sem sinal de chegada.`,
  );
  const perguntado = ctx.ops.arrivalCheck;
  if (perguntado?.askedAt && !perguntado.answer) {
    partes.push(`A empresa foi perguntada às ${horaBr(perguntado.askedAt, ctx.tzShiftMinutes)} e ainda não respondeu.`);
  }
  const antes = confirmouDetalhe(ctx, check);
  if (antes) partes.push(`${antes}.`);
  return {
    kind: "AINDA_NAO_INICIOU",
    texto: "Ainda não iniciou",
    icone: "⚠",
    tone: "bad",
    detalhe: partes.join(" "),
  };
}

/** Quais botões de "confirmar por telefone" valem para o titular agora (só antes do início). */
export function confirmacoesPorTelefone(
  ctx: OpsContext,
  prestartCheck?: VacancyPrestartCheck | null,
): { aceite: boolean; confirmacaoDoDia: boolean } {
  const stage = ctx.ops.presence?.stage ?? null;
  const antes = stage === null ? comecouHa(ctx) === null : ANTES_DO_INICIO.has(stage);
  if (!antes || ctx.semTitular) return { aceite: false, confirmacaoDoDia: false };
  const status = prestartCheck?.status ?? null;
  return {
    aceite: !ctx.confirmedAt,
    confirmacaoDoDia: status === "SENT" || status === "NO_RESPONSE",
  };
}

/** Selo do suplente: `HELD` (aguardando) ou `OFFERED` (chamado, com a hora do prazo). */
export function seloDoSuplente(
  r: Pick<VacancyReserveItem, "position" | "status" | "candidacyId" | "approval">,
  opts: { openCall?: VacancyReserveCallView | null; holdUntil?: string | null; shift?: VacancyShift } = {},
): PersonChip {
  if (r.status === "OFFERED") {
    const oferta = opts.openCall?.offeredTo;
    const outros = opts.openCall?.alsoOfferedTo;
    // O segundo chamado vem sem a candidatura: casa pela posição.
    const expira =
      oferta && oferta.candidacyId === r.candidacyId
        ? oferta.expiresAt
        : (outros?.find((o) => o.position === r.position)?.expiresAt ?? null);
    const juntos = chamadosJuntos(oferta, outros);
    return {
      kind: "SUPLENTE_CHAMADO",
      texto: expira ? `Chamado · até ${horaBr(expira, opts.shift)}` : "Chamado agora",
      icone: "⚠",
      tone: "wait",
      detalhe: juntos
        ? `Chamados juntos: ${quemAceitarPrimeiro(juntos.ate, (iso) => horaBr(iso, opts.shift), "quem")}`
        : expira
        ? `Se não aceitar até ${horaBr(expira, opts.shift)}, chamamos o próximo.`
        : "Se não aceitar, chamamos o próximo.",
    };
  }
  const vale = opts.holdUntil && msOf(opts.holdUntil) !== null ? `Vale até ${horaBr(opts.holdUntil, opts.shift)}. ` : "";
  const sugestao = r.approval?.status === "PROPOSED" ? " Sugestão do sistema, sem OK da empresa." : "";
  return {
    kind: "SUPLENTE_AGUARDANDO",
    texto: `Suplente ${r.position} · aguardando`,
    icone: "○",
    tone: "none",
    detalhe: `${vale}Só recebe mensagem se houver chamada.${sugestao}`,
  };
}

export interface QuemSaiuDaVaga {
  candidacyId: string;
  nome: string;
  chip: PersonChip;
}

/**
 * Ex-titulares, da troca mais nova para a mais antiga. Sem o nome na lista de candidaturas, vale
 * "Freelancer que saiu" (a troca só guarda o id). O titular de agora e repetidos não entram.
 */
export function quemSaiuDaVaga(
  view: Pick<VacancyReservesView, "history"> | undefined,
  candidacies: Pick<VacancyCandidacyItem, "id" | "providerName">[] | undefined,
  titularId: string | null | undefined,
  now: Date,
  shift?: VacancyShift,
): QuemSaiuDaVaga[] {
  const trocas = [...(view?.history?.principalChanges ?? [])].sort(
    (a, b) => (msOf(b.occurredAt) ?? 0) - (msOf(a.occurredAt) ?? 0),
  );
  const nomes = new Map((candidacies ?? []).map((c) => [c.id, c.providerName]));
  const vistos = new Set<string>();
  const saidas: QuemSaiuDaVaga[] = [];
  for (const t of trocas) {
    const id = t.fromCandidacyId;
    if (!id || id === titularId || vistos.has(id)) continue;
    vistos.add(id);
    const motivo = MOTIVO[t.reason] ?? "Saiu da vaga";
    const quem = POR_QUEM[t.actorKind];
    saidas.push({
      candidacyId: id,
      nome: nomes.get(id) || "Freelancer que saiu",
      chip: {
        kind: "SAIU_DA_VAGA",
        texto: "Saiu da vaga",
        icone: "✕",
        tone: "none",
        detalhe: `${aHora(t.occurredAt, now, shift)}: ${motivo}${quem ? ` · ${quem}` : ""}`,
      },
    });
  }
  return saidas;
}

/** "1 titular e 2 suplentes" · "1 titular e 0 suplentes agora" · "Sem titular e 2 suplentes". */
export function contagemDaVaga(temTitular: boolean, suplentes: number): string {
  const s = suplentes === 1 ? "1 suplente" : `${suplentes} suplentes`;
  if (!temTitular) return `Sem titular e ${s}`;
  return suplentes === 0 ? "1 titular e 0 suplentes agora" : `1 titular e ${s}`;
}

/**
 * Quantas pessoas saíram da lista de suplentes e não estão nela agora: a linha mais recente de
 * cada pessoa, sem quem está na lista de agora (um "Recolocar" ou a troca de ordem deixam a linha
 * antiga com a saída gravada) e sem o "desfazer a escolha".
 */
export function saidasDaLista(
  view: Pick<VacancyReservesView, "history" | "chosen" | "reserves"> | undefined,
): number {
  const naListaAgora = new Set((view?.chosen ?? view?.reserves ?? []).map((r) => r.candidacyId));
  const linhas = [...(view?.history?.reserveChanges ?? [])].sort(
    (x, y) => (msOf(y.designatedAt) ?? 0) - (msOf(x.designatedAt) ?? 0),
  );
  const vistos = new Set<string>();
  let n = 0;
  for (const l of linhas) {
    if (vistos.has(l.candidacyId)) continue;
    vistos.add(l.candidacyId);
    if (!l.releasedAt || l.releaseReason === "CHOICE_UNDONE") continue;
    if (naListaAgora.has(l.candidacyId)) continue;
    n += 1;
  }
  return n;
}

export function frasePessoasSairam(n: number): string {
  return n === 1
    ? "1 pessoa saiu da lista de suplentes"
    : `${n} pessoas saíram da lista de suplentes`;
}

export type AcaoSemSuplente = "MAPA" | "WHATSAPP_EMPRESA" | "VER_SECAO" | "RECOLOCAR" | "ESCOLHER";

export interface SemSuplente {
  kind:
    | "DESLIGADO"
    | "ACABOU_QUANDO_COMECOU"
    | "PRAZO_ACABOU_URGENTE"
    | "PRAZO_ACABOU"
    | "NINGUEM_ATIVO"
    | "SEM_SUPLENTE_COM_CANDIDATOS"
    | "SEM_SUPLENTE_SEM_CANDIDATOS"
    | "PADRAO";
  texto: string;
  icone: OpsIcon | "";
  tone: OpsTone;
  acoes: AcaoSemSuplente[];
}

/** Selos do titular com os quais a falta de suplente vira aviso vermelho (2, 7, 9, 10 e 12). */
const TITULAR_EM_RISCO = new Set<PersonChipKind>([
  "NAO_FOI",
  "DISSE_QUE_NAO_VAI",
  "AINDA_NAO_INICIOU",
  "NAO_RESPONDEU",
  "SEM_DADO",
]);

/**
 * Por que não há suplente para chamar, decidido nesta ordem (§2.5). Só vale com a lista de
 * suplentes já carregada e sem nenhum suplente ativo: quem chama garante isso.
 */
export function motivoSemSuplente(input: {
  view: VacancyReservesView | undefined;
  /** Selo do titular; `null` = vaga sem titular. */
  seloTitular: PersonChip | null;
  nomeTitular: string | null | undefined;
  now: Date;
  shift?: VacancyShift;
}): SemSuplente {
  const { view, seloTitular, now } = input;
  const nome = input.seloTitular ? primeiroNome(input.nomeTitular) : "o titular";
  const padrao: SemSuplente = {
    kind: "PADRAO",
    texto: "Sem suplente agora.",
    icone: "",
    tone: "none",
    acoes: ["VER_SECAO"],
  };
  if (!view) return padrao;

  if (view.enabled === false) {
    return { kind: "DESLIGADO", texto: "Suplentes desligados agora.", icone: "", tone: "none", acoes: [] };
  }

  const mudancas = view.history?.reserveChanges;
  const saidas = (mudancas ?? [])
    .filter((l) => l.releasedAt)
    .sort((a, b) => (msOf(b.releasedAt) ?? 0) - (msOf(a.releasedAt) ?? 0));
  const ultima = saidas[0] ?? null;

  if (ultima?.releaseReason === "PRINCIPAL_STARTED") {
    return {
      kind: "ACABOU_QUANDO_COMECOU",
      texto: `A lista de suplentes acabou quando ${nome} começou, às ${horaBr(ultima.releasedAt as string, input.shift)}.`,
      icone: "",
      tone: "none",
      acoes: [],
    };
  }

  const holdMs = msOf(view.holdUntil);
  const prazoAcabou = ultima?.releaseReason === "HOLD_ENDED" || (holdMs !== null && now.getTime() > holdMs);
  if (prazoAcabou) {
    const quando = holdMs !== null ? ` às ${horaBr(view.holdUntil, input.shift)}` : "";
    if (seloTitular && TITULAR_EM_RISCO.has(seloTitular.kind)) {
      return {
        kind: "PRAZO_ACABOU_URGENTE",
        texto: `Sem suplente para chamar. O prazo dos suplentes acabou${quando}. Se ${nome} não for, é preciso achar outra pessoa.`,
        icone: "⚠",
        tone: "bad",
        acoes: ["MAPA", "WHATSAPP_EMPRESA"],
      };
    }
    return {
      kind: "PRAZO_ACABOU",
      texto: `O prazo dos suplentes acabou${quando}.`,
      icone: "",
      tone: "none",
      acoes: ["MAPA"],
    };
  }

  const candidatos = view.candidates?.length ?? 0;
  const podeEscolher = view.canChoose === true && candidatos > 0;

  const n = saidasDaLista(view);
  if (n > 0) {
    const acoes: AcaoSemSuplente[] = [];
    if (view.canReinstate === true) acoes.push("RECOLOCAR");
    if (podeEscolher) acoes.push("ESCOLHER");
    if (acoes.length === 0) acoes.push("VER_SECAO");
    return {
      kind: "NINGUEM_ATIVO",
      texto: `Nenhum suplente ativo agora. ${n === 1 ? "1 pessoa saiu da lista" : `${n} pessoas saíram da lista`}.`,
      icone: "⚠",
      tone: "wait",
      acoes,
    };
  }

  if (podeEscolher) {
    return {
      kind: "SEM_SUPLENTE_COM_CANDIDATOS",
      texto: `Esta vaga não tem suplente. Se ${nome} faltar, não há quem chamar. ${candidatos === 1 ? "1 candidato pode entrar" : `${candidatos} candidatos podem entrar`} na lista.`,
      icone: "⚠",
      tone: "wait",
      acoes: ["ESCOLHER", "WHATSAPP_EMPRESA"],
    };
  }

  if (view.canChoose === true && candidatos === 0) {
    return {
      kind: "SEM_SUPLENTE_SEM_CANDIDATOS",
      texto: "Esta vaga não tem suplente e ninguém mais se candidatou.",
      icone: "⚠",
      tone: "wait",
      acoes: ["MAPA"],
    };
  }

  return padrao;
}

/**
 * O que o sistema está fazendo por um lugar vazio ("Titular" ou "Suplente N — vazio"), numa
 * frase, só com o que a API de suplentes já manda. Não promete nada que o sistema não faz: quando
 * a lista acaba, o sistema NÃO convida gente de fora sozinho; só o suporte recebe o alerta de
 * lista curta (regra do sistema; a API não manda um campo dizendo que o alerta desta vaga saiu).
 */
export function statusDoLugarVazio(input: {
  view: VacancyReservesView | undefined;
  now: Date;
  shift?: VacancyShift;
}): string {
  const { view, now } = input;
  if (!view) return "Sem informação dos suplentes agora.";
  if (view.enabled === false) return "Suplentes desligados agora: o sistema não preenche este lugar.";

  const oferta = view.openCall?.offeredTo ?? null;
  const juntos = chamadosJuntos(oferta, view.openCall?.alsoOfferedTo);
  if (juntos) {
    return `Há uma chamada aberta: chamamos ${juntos.nomes}. ${quemAceitarPrimeiro(juntos.ate, (iso) => horaBr(iso, input.shift))}`;
  }
  if (oferta) {
    return `Há uma chamada aberta: ${primeiroNome(oferta.name)} (suplente ${oferta.position}) tem até ${horaBr(oferta.expiresAt, input.shift)} para aceitar.`;
  }
  const aguardando = view.openCall?.awaitingApproval ?? null;
  if (aguardando) return `Chamada aberta, esperando o OK da empresa até ${horaBr(aguardando.deadlineAt, input.shift)}.`;

  const holdMs = msOf(view.holdUntil);
  if (holdMs !== null && now.getTime() > holdMs) {
    return `O prazo dos suplentes acabou às ${horaBr(view.holdUntil, input.shift)}: o sistema não preenche mais este lugar.`;
  }

  const candidatos = view.candidates?.length ?? 0;
  if (candidatos > 0) {
    const quantos = candidatos === 1 ? "1 candidato na fila" : `${candidatos} candidatos na fila`;
    if (view.autoFill) return `${quantos}. Depois do pagamento o sistema completa a lista sozinho.`;
    return view.canChoose === true
      ? `${quantos}, mas ninguém foi escolhido para este lugar. Use "Mudar suplentes no lugar da empresa" (abaixo) ou espere a empresa escolher.`
      : `${quantos}, mas ninguém foi escolhido para este lugar. A empresa escolhe quem entra.`;
  }
  return "Ninguém na fila: não há candidato para entrar. O sistema não convida gente de fora sozinho; o suporte recebe o alerta de lista curta.";
}

/**
 * O que acontece com a vaga SEM titular (cartão "Vaga sem titular"). Só o que o sistema faz de
 * verdade: com chamada aberta, o suplente chamado tem até HH:MM; sem chamada, ninguém chama
 * sozinho (o suporte chama pelo "Chamar suplente").
 */
export function statusSemTitular(input: { view: VacancyReservesView | undefined; shift?: VacancyShift }): string {
  const { view } = input;
  if (!view) return "Sem informação dos suplentes agora.";
  if (view.enabled === false) return "Suplentes desligados agora: não há quem chamar para o lugar do titular.";
  const oferta = view.openCall?.offeredTo ?? null;
  const juntos = chamadosJuntos(oferta, view.openCall?.alsoOfferedTo);
  if (juntos) {
    return `Chamamos ${juntos.nomes} para ser o titular. ${quemAceitarPrimeiro(juntos.ate, (iso) => horaBr(iso, input.shift))}`;
  }
  if (oferta) {
    return `Chamando ${primeiroNome(oferta.name)} (suplente ${oferta.position}) para ser o titular, até ${horaBr(oferta.expiresAt, input.shift)}.`;
  }
  const aguardando = view.openCall?.awaitingApproval ?? null;
  if (aguardando) return `Chamada aberta, esperando o OK da empresa até ${horaBr(aguardando.deadlineAt, input.shift)}.`;
  const suplentes = (view.chosen ?? view.reserves ?? []).filter((r) => r.status === "HELD");
  if (suplentes.length > 0) {
    return 'Ninguém chama o suplente sozinho: toque em "Chamar suplente" (abaixo) para oferecer a vaga.';
  }
  return "Sem suplente para chamar. O sistema não convida gente de fora sozinho; é preciso achar outra pessoa.";
}
