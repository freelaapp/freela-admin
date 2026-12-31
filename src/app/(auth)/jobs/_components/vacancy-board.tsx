"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ClipboardCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";
import { CHECKLIST_FAILED, ReadFailure } from "./read-failure";
import { useSupportChecklist } from "@/modules/admin/application/use-support-checklist";
import type { OutreachStage } from "@/modules/admin/infrastructure/vacancy-outreach-api";
import {
  sendSupportAction,
  untickSupportAction,
  type SupportRecipient,
  type VacancyModule,
} from "@/modules/admin/infrastructure/support-checklist-api";
import { PRESENCA_SEM_DECISAO, textoSemPendente, type VacancyBucket } from "./vacancy-bucket";
import {
  calcularJanela,
  compararUrgencia,
  resolverPendencias,
  tempoDeReferencia,
  type JanelaDaVaga,
  type PendenciasDaVaga,
} from "./support-actions";
import {
  resolverPendenciasRevistas,
  temAcaoComNivel,
  turnoDaVaga,
  vagaRevistaDe,
  type PendenciasRevistas,
} from "./support-actions-revistas";
import { shiftOf, wallNowMs } from "@/lib/vacancy-clock";
import { agoraFrase } from "@/modules/admin/application/vacancy-operations-presentation";
import { SupportAlertBanner, type AlertaDeVaga } from "./support-alert-banner";
import { SupportWorkspace } from "./support-workspace";
import { GrandesRedesBadge } from "@/components/shared/grandes-redes-badge";
import { PresenceStageBadge } from "@/components/admin/vacancy/presence-stage-badge";

/**
 * Modo Painel: as vagas em colunas por etapa do funil.
 *
 * Cada coluna é uma etapa, na ordem em que a vaga anda (esquerda → direita), e
 * a cor sinaliza a temperatura: vermelho no que está parado sem candidato,
 * verde no que fechou. Quem olha de passagem entende a direção sem legenda.
 *
 * O componente é BURRO de propósito quanto à CLASSIFICAÇÃO: recebe as vagas já
 * com o `bucket` resolvido e só desenha (`resolveVacancyBucket` vive em
 * `vacancy-bucket.ts`, uma fonte só para a tabela e para o painel). O recorte
 * de ATIVIDADE, esse sim, mora aqui — é regra de exibição do painel, não de
 * classificação, e a tabela continua mostrando o histórico inteiro.
 */

export type BoardBucket = VacancyBucket;

export interface BoardVacancy {
  id: string;
  bucket: BoardBucket;
  empresa: string;
  /** Empresa no plano Premium (selo informativo). */
  grandesRedes?: boolean;
  cargo: string;
  cidade: string;
  candidatos: number;
  /** Já formatado ("R$ 180,00"). O painel não faz conta. */
  valor: string;
  /**
   * O mesmo valor em centavos, para o somatório por etapa.
   *
   * Vem cru justamente porque o painel NÃO deve reconverter o texto formatado:
   * "R$ 1.234,56" parseado de volta é onde nasce erro de milhar.
   */
  valorCents: number;
  /**
   * Nosso resíduo (margem) na vaga, em centavos: taxa de serviço (já líquida do
   * desconto do plano) + taxa Pix — a mesma conta do lucro do financeiro. O
   * seguro não entra (vai à seguradora) e o INSS é à parte (fora da plataforma).
   *
   * Separado do valor porque respondem perguntas diferentes: o valor diz quanto
   * dinheiro passa pela etapa, o resíduo diz quanto fica para nós (não é "lucro":
   * não abate custos). Zero quando a vaga não tem snapshot de taxa (vagas antigas).
   */
  residuoCents: number;
  /** Dia do SERVIÇO, já formatado ("12/08"). */
  data: string;
  /** Faixa do turno, já formatada ("18:00 - 00:00"). */
  turno: string;
  /** Freelancer aceito, quando já houver. */
  freelancer: string | null;
  /**
   * Contatos para os atalhos da área de trabalho. Opcionais: o Freela em Casa
   * não expõe telefone na listagem, e a gaveta prefere dizer "sem telefone" a
   * exigir três `null` de quem não tem o dado.
   */
  freelancerTelefone?: string | null;
  contratanteContato?: string | null;
  contratanteTelefone?: string | null;
  /** Por que o telefone da empresa está vazio, quando não é por ela não ter. */
  contratanteTelefoneEstado?: "buscando" | "indisponivel" | null;
  raw: VacancyItem;
}

/**
 * Colunas na ordem do fluxo.
 *
 * `lost` e `cancelled` ficam fora: não pedem ação e comeriam a largura das que
 * pedem. `lost` na prática nunca chega até aqui — expirou sem contratação é,
 * por definição, serviço no passado, e o recorte de atividade já o removeu.
 */
const COLUNAS: Array<{
  bucket: BoardBucket;
  titulo: string;
  /** O que a coluna cobra de quem está olhando. */
  chamada: string;
  cor: string;
  corFundo: string;
  /** Só aparece quando as vagas vêm com o bloco operacional (chave da API ligada). */
  soComBlocoOperacional?: boolean;
}> = [
  {
    bucket: "open",
    titulo: "Aberta · sem candidato",
    chamada: "publicada, ninguém se candidatou ainda",
    cor: "#DC2626",
    corFundo: "#FEF2F2",
  },
  {
    bucket: "awaitingSelection",
    titulo: "Aguardando seleção",
    chamada: "tem candidato — o contratante precisa escolher",
    cor: "#D97706",
    corFundo: "#FFFBEB",
  },
  {
    bucket: "awaitingPayment",
    titulo: "Aguardando pagamento",
    chamada: "freelancer escolhido, falta pagar",
    cor: "#7C3AED",
    corFundo: "#F5F3FF",
  },
  {
    bucket: "confirmed",
    titulo: "Freela confirmado",
    chamada: "pago e agendado para o turno",
    cor: "#2563EB",
    corFundo: "#EFF6FF",
  },
  {
    bucket: "inProgress",
    titulo: "Em andamento",
    chamada: "freelancer no local agora",
    cor: "#0D9488",
    corFundo: "#F0FDFA",
  },
  {
    // Lote de 01/12, item 1: o serviço iniciado com o turno já acabado sai de "Em andamento".
    bucket: "awaitingAttendance",
    titulo: "Turno acabou · falta confirmar",
    chamada: "a empresa (ou o suporte) diz se o freelancer foi",
    cor: "#B45309",
    corFundo: "#FFFBEB",
    soComBlocoOperacional: true,
  },
  {
    // Concluída: a avaliação é só informação, não decide a conclusão (pedido do Diego, 14/12/2026).
    bucket: "completedAwaitingReview",
    titulo: "Concluída · falta avaliação",
    chamada: "presença confirmada; falta a avaliação de um dos lados",
    cor: "#65A30D",
    corFundo: "#F7FEE7",
  },
  {
    bucket: "completedReviewed",
    titulo: "Concluída",
    chamada: "ciclo fechado",
    cor: "#16A34A",
    corFundo: "#F0FDF4",
  },
];

/**
 * Etapas em que a vaga está parada esperando o CONTRATANTE — as únicas que
 * ganham botão de aviso. Nas demais quem deve a ação é o freelancer ou o
 * sistema, e cobrar o contratante ali seria ruído.
 */
export type AvisoStage = "awaitingSelection" | "awaitingPayment";

const AVISO_POR_BUCKET: Partial<Record<BoardBucket, { stage: AvisoStage; rotulo: string }>> = {
  awaitingSelection: { stage: "awaitingSelection", rotulo: "Cobrar escolha" },
  awaitingPayment: { stage: "awaitingPayment", rotulo: "Cobrar pagamento" },
};

/** Verde do "já avisado". Fica no card inteiro, não só no botão: o painel é
 *  lido de longe, e uma tarja fina não se vê da mesa. */
const COR_AVISADO = "#16A34A";

/** Quantos cards por coluna antes de virar um "+N". */
const MAX_CARDS = 8;

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

/**
 * Soma em centavos → reais arredondados.
 *
 * Sem centavos de propósito: o número existe para dar a ordem de grandeza da
 * etapa de relance, na TV, e "R$ 4.180" se lê mais rápido que "R$ 4.180,00".
 * O valor exato de cada vaga continua no card.
 */
export function somaFormatada(cents: number): string {
  return BRL.format(Math.round(cents / 100));
}

const SP_TZ = "America/Sao_Paulo";

const PARTES_DIA_BR = new Intl.DateTimeFormat("en-US", {
  timeZone: SP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * O "hoje" DA VAGA ("AAAA-MM-DD"): o dia do relógio da cidade dela, que é o que se compara com o dia
 * do serviço (`date`) e com o dia do fim do turno (parede). Em Manaus, entre 23h e 0h de lá, já é
 * "amanhã" em Brasília.
 */
function diaDeHoje(v: { tzShiftMinutes?: number }, agora: number): string {
  return diaEmBrasilia(new Date(wallNowMs(v, agora)));
}

/**
 * Dia-calendário de um instante em Brasília, como "YYYY-MM-DD".
 *
 * Montado por `formatToParts` e não por `toLocaleDateString`: a ordem dos
 * campos muda com o locale da máquina, e aqui o formato precisa ser sempre o
 * ISO para a comparação de dias funcionar.
 */
function diaEmBrasilia(d: Date): string {
  const partes = PARTES_DIA_BR.formatToParts(d);
  const campo = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${campo("year")}-${campo("month")}-${campo("day")}`;
}

/** Dia do SERVIÇO como "YYYY-MM-DD", ou null se não der para ler. */
function diaDoServico(v: VacancyItem): string | null {
  // `date` chega como "YYYY-MM-DD" (gravado meia-noite UTC): o dia já está no
  // prefixo, e lê-lo direto evita o desvio para o dia anterior em UTC-3.
  const puro = v.date?.slice(0, 10);
  if (puro && /^\d{4}-\d{2}-\d{2}$/.test(puro)) return puro;

  // Sem `date` legível: cai no instante do turno, convertido para o dia em SP.
  const iso = v.startTime || v.endTime;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : diaEmBrasilia(new Date(ms));
}

function referenciaDeTempo(v: VacancyItem): number | null {
  const iso = v.startTime || v.date || v.createdAt;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Quando a vaga foi PUBLICADA — é por aqui que as colunas ordenam.
 *
 * Não confundir com `diaDoServico`, que é o dia do turno e decide o recorte.
 * Vaga aberta hoje para daqui a duas semanas é notícia nova mesmo com serviço
 * distante; é ela que precisa aparecer no topo.
 */
function aberturaEm(v: VacancyItem): number {
  const iso = v.createdAt || v.date || v.startTime;
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Serviço iniciado e ainda não encerrado (com o turno correndo ou já acabado). */
function servicoAberto(bucket: BoardBucket): boolean {
  return bucket === "inProgress" || bucket === "awaitingAttendance";
}

/**
 * Mantém no painel só o que ainda diz respeito a hoje.
 *
 * Em 03/08/2026 o painel mostrava ~350 vagas, das quais 251 tinham mais de 30
 * dias — havia vaga em "aguardando pagamento" há 67 dias, e eram 140 vagas
 * `CLOSED` de datas já passadas empilhadas nessa coluna. Um quadro de
 * acompanhamento cheio de vaga morta não é acompanhamento, é arquivo — e o que
 * precisa de gente hoje some no meio.
 *
 * A régua é o DIA do serviço, não o horário de término: a vaga de hoje fica no
 * painel o dia inteiro (inclusive depois do turno acabar, que é quando alguém
 * ainda vai conferir se deu certo) e sai sozinha na virada.
 *
 * Duas exceções, ambas para não esconder justamente o caso que precisa de
 * gente: vaga EM ANDAMENTO nunca sai — freelancer com check-in aberto e sem
 * check-out passou do dia é anomalia, não histórico (vale também para "Turno
 * acabou · falta confirmar", que é o mesmo serviço aberto); e vaga sem data legível
 * também fica, porque sumir com um registro por não conseguir ler a data dele
 * seria esconder o mais estranho de todos.
 *
 * Com o bloco operacional, as que ficam e são de dias anteriores não vão para as colunas: vão para
 * o bloco "Pendentes de dias anteriores" (`separarPendentesAntigas`, 02/12/2026).
 *
 * Comparação por string: datas em ISO ordenam lexicograficamente, então
 * `"2026-08-03" >= "2026-08-03"` resolve o dia sem nenhuma conta de fuso.
 */
export function filtrarAtivas(
  vagas: BoardVacancy[],
  agora: number = Date.now(),
): BoardVacancy[] {
  return vagas.filter((v) => {
    if (servicoAberto(v.bucket)) return true;
    const dia = diaDoServico(v.raw);
    if (dia === null) return true;
    return dia >= diaDeHoje(v.raw, agora);
  });
}

/**
 * Etapas que viram coluna (inclusive "Concluída"). Cancelada e perdida não viram coluna nem vão
 * para o bloco: lá o cartão mostraria a etapa sem nome.
 */
const ETAPAS_COM_COLUNA = new Set<BoardBucket>(COLUNAS.map((c) => c.bucket));

/**
 * O dia em que o turno ACABA, em Brasília ("AAAA-MM-DD"), ou null sem início/fim legível.
 *
 * Lido 1 ms antes do fim: o turno das 18h à 00h acaba no dia em que começou, e não no seguinte.
 */
function diaDoFimDoTurno(v: VacancyItem): string | null {
  const { fim } = turnoDaVaga({ startTime: v.startTime, endTime: v.endTime });
  return fim === null ? null : diaEmBrasilia(new Date(fim - 1));
}

/**
 * Separa as pendências de DIAS ANTERIORES das vagas de hoje (pedido do dono, 02/12/2026).
 *
 * Com a chave `ADMIN_VACANCY_OPS_ENABLED` ligada, apareceram no meio das vagas de hoje, em "Turno
 * acabou · falta confirmar", ~17 vagas de 02/11 a 27/11 (serviço aberto ou trazido pela regra 4 das
 * ações revistas). O gerente achou que eram lixo e cancelou uma — e cancelar devolve o dinheiro à
 * empresa: se o freelancer foi, fica sem receber. Elas saem das colunas e vão para um bloco próprio,
 * fechado por padrão.
 *
 * Vai para o bloco a vaga que:
 *  - está numa etapa que vira coluna (todas, inclusive "Concluída": a vaga concluída de dia anterior
 *    só chega ao painel trazida pela regra 4, com ação pendente, como "Pagamento falhou");
 *  - e cujo turno ACABOU antes de hoje, em Brasília. A régua é o dia do FIM do turno (o maior entre
 *    o dia do serviço e o dia em que o turno acaba): o turno das 22h às 4h é do dia anterior pela
 *    data, mas acaba hoje, e de manhã é ele que espera a empresa dizer se o freelancer foi — fica na
 *    coluna de hoje o dia inteiro e vai para o bloco na virada seguinte. O turno que ainda está
 *    correndo acaba hoje ou depois, então também fica na coluna. O das 18h às 23h (ou à 00h) de
 *    ontem vai para o bloco à meia-noite.
 *
 * Esta régua só decide entre coluna e bloco para o que JÁ está no painel. Quem entra no painel é o
 * `filtrarAtivas` (mais as trazidas pela regra 4), que ainda corta pelo dia do SERVIÇO. Então o turno
 * das 22h às 4h de ontem só fica na coluna de hoje quando o serviço está aberto ("Em andamento",
 * "Turno acabou") ou quando é trazido pela regra 4. Concluído e sem ação pendente, ele sai do
 * painel assim que o serviço fecha (o dia do serviço já passou), como antes do bloco. Levar a régua
 * do fim para o `filtrarAtivas` mudaria o painel também com a chave desligada.
 *
 * Vaga sem data legível fica na coluna (mesma regra do `filtrarAtivas`: não esconder o caso estranho).
 *
 * Só com o bloco operacional: sem ele o "Em andamento" de dias atrás já ficava na coluna (é a régua
 * de hoje), e o painel com a chave desligada tem de ficar como era.
 *
 * As antigas saem na ordem do bloco: o dia do serviço mais antigo primeiro, e no mesmo dia pelo
 * início do turno.
 */
export function separarPendentesAntigas(
  vagas: BoardVacancy[],
  agora: number,
  comBlocoOperacional: boolean,
): { deHoje: BoardVacancy[]; antigas: BoardVacancy[] } {
  if (!comBlocoOperacional) return { deHoje: vagas, antigas: [] };
  const deHoje: BoardVacancy[] = [];
  const antigas: Array<{ vaga: BoardVacancy; dia: string; inicio: number }> = [];
  for (const v of vagas) {
    const dia = ETAPAS_COM_COLUNA.has(v.bucket) ? diaDoServico(v.raw) : null;
    if (dia === null) {
      deHoje.push(v);
      continue;
    }
    const diaDoFim = diaDoFimDoTurno(v.raw);
    const acabouEm = diaDoFim !== null && diaDoFim > dia ? diaDoFim : dia;
    if (acabouEm >= diaDeHoje(v.raw, agora)) {
      deHoje.push(v);
      continue;
    }
    const { inicio } = turnoDaVaga({ startTime: v.raw.startTime, endTime: v.raw.endTime });
    antigas.push({ vaga: v, dia, inicio: inicio ?? 0 });
  }
  antigas.sort((a, b) => (a.dia === b.dia ? a.inicio - b.inicio : a.dia < b.dia ? -1 : 1));
  return { deHoje, antigas: antigas.map((a) => a.vaga) };
}

/**
 * Tira do painel a vaga de fora da janela do bloco operacional (decisão do dono, 02/12/2026: "vagas
 * antigonas pode fazer sumir").
 *
 * Com a chave ligada, a API manda `ops: null` EXPLÍCITO na vaga que começou há mais de 30 dias
 * (`ADMIN_OPS_WINDOW_DAYS`). As que ainda chegavam ao painel eram serviço aberto esquecido ("Em
 * andamento" de outubro) e iam para o bloco "Pendentes de dias anteriores". Agora somem: nem coluna
 * nem bloco, e fora de todos os números. A tabela continua mostrando.
 *
 * Só com o bloco operacional: com a chave desligada o campo vem AUSENTE (não `null`) e o painel fica
 * como era.
 */
export function tirarForaDaJanela(vagas: BoardVacancy[], comBlocoOperacional: boolean): BoardVacancy[] {
  if (!comBlocoOperacional) return vagas;
  return vagas.filter((v) => v.raw.ops !== null);
}

/**
 * A vaga espera a decisão da presença: o turno acabou e ninguém disse se o freelancer foi (a mesma
 * regra da coluna "Turno acabou · falta confirmar"). É só para estas que o bloco aponta a
 * Verificação de serviços; a vaga trazida por avaliação ou pagamento não está lá.
 */
export function presencaSemDecisao(v: BoardVacancy): boolean {
  if (v.bucket === "awaitingAttendance") return true;
  const stage = v.raw.ops?.presence?.stage;
  return !!stage && PRESENCA_SEM_DECISAO.has(stage);
}

/** A vaga casa com o texto da busca do painel (cargo, empresa, cidade, id ou freelancer). Vazio casa com tudo. */
function casaComTexto(v: BoardVacancy, texto: string): boolean {
  // Sem acento dos dois lados: "garcom" acha "Garçom/Garçonete".
  const semAcento = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const q = semAcento(texto.trim());
  if (!q) return true;
  return [v.cargo, v.empresa, v.cidade, v.id, v.freelancer ?? ""].some((campo) => semAcento(campo).includes(q));
}

/**
 * As pendências antigas agrupadas por dia do serviço, na ordem em que chegam (a de
 * `separarPendentesAntigas`: o dia mais antigo primeiro).
 */
export function agruparPorDia(antigas: BoardVacancy[]): Array<{ dia: string; vagas: BoardVacancy[] }> {
  const grupos: Array<{ dia: string; vagas: BoardVacancy[] }> = [];
  for (const v of antigas) {
    const dia = diaDoServico(v.raw) ?? "";
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.vagas.push(v);
    else grupos.push({ dia, vagas: [v] });
  }
  return grupos;
}

/** "27/11" a partir de "2026-11-27". */
function diaMes(dia: string): string {
  const [, mes, diaDoMes] = dia.split("-");
  return mes && diaDoMes ? `${diaDoMes}/${mes}` : dia;
}

/** "de 02/11 a 27/11" (ou "de 27/11", quando é um dia só) — o bloco fechado já diz de quando são. */
export function faixaDeDias(grupos: Array<{ dia: string }>): string {
  if (grupos.length === 0) return "";
  const primeiro = diaMes(grupos[0].dia);
  const ultimo = diaMes(grupos[grupos.length - 1].dia);
  return primeiro === ultimo ? `de ${primeiro}` : `de ${primeiro} a ${ultimo}`;
}

const DIA_DA_SEMANA = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

/**
 * "27/11 · sexta-feira · há 5 dias". O dia é a data pura "AAAA-MM-DD" (já em Brasília): montada em
 * UTC e lida em UTC, sem nenhum desvio de fuso.
 */
export function rotuloDoDia(dia: string, agora: number): string {
  const [ano, mes, diaDoMes] = dia.split("-").map(Number);
  if (!ano || !mes || !diaDoMes) return dia;
  const data = Date.UTC(ano, mes - 1, diaDoMes);
  const [anoH, mesH, diaH] = diaEmBrasilia(new Date(agora)).split("-").map(Number);
  const dias = Math.round((Date.UTC(anoH, mesH - 1, diaH) - data) / (24 * 60 * 60 * 1000));
  const ha = dias === 1 ? "ontem" : `há ${dias} dias`;
  const dd = String(diaDoMes).padStart(2, "0");
  const mm = String(mes).padStart(2, "0");
  return `${dd}/${mm} · ${DIA_DA_SEMANA.format(new Date(data))} · ${ha}`;
}

/**
 * Vaga que precisa de gente AGORA: o serviço já começou (ou começa em menos de
 * duas horas) e o pagamento ainda não saiu. É o caso em que o sistema cancela a
 * vaga sozinho ao bater o horário de início — melhor alguém ver antes.
 */
function precisaDeAtencao(item: BoardVacancy, agora: number): boolean {
  if (item.bucket !== "awaitingPayment") return false;
  const ref = referenciaDeTempo(item.raw);
  if (ref === null) return false;
  // `ref` é hora de parede (startTime); + desloc. da vaga dá o instante que se compara com o relógio.
  return ref + shiftOf(item.raw) * 60_000 - agora < 2 * 60 * 60 * 1000;
}

function CardVaga({
  item,
  cor,
  agora,
  onSelect,
  aviso,
  avisadoEm,
  onAvisar,
  avisando,
  pendencias,
  onAbrirAcoes,
}: {
  item: BoardVacancy;
  cor: string;
  agora: number;
  onSelect: (vacancyId: string) => void;
  aviso?: { stage: AvisoStage; rotulo: string };
  avisadoEm?: string;
  onAvisar?: (vacancyId: string, stage: AvisoStage) => void;
  avisando?: boolean;
  /** Checklist do suporte para esta vaga. Ausente = painel sem área de trabalho. */
  pendencias?: PendenciasDaVaga;
  onAbrirAcoes?: (vacancyId: string) => void;
}) {
  const atencao = precisaDeAtencao(item, agora);
  const jaAvisado = Boolean(avisadoEm);
  const temCritica = (pendencias?.criticasPendentes.length ?? 0) > 0;
  // Ações revistas (lote de 30/11): "2/5 feitas · 1 urgente".
  const revista = !!pendencias && "revista" in pendencias;
  const urgentes = pendencias?.criticasPendentes.length ?? 0;
  // Ordem da cor da borda: ação crítica pendente vence tudo — é o estado que
  // custa dinheiro. Depois "já avisado" (alguém tratou), depois a urgência de
  // horário, e por fim a cor da própria etapa.
  const corBorda = temCritica
    ? "#DC2626"
    : jaAvisado
      ? COR_AVISADO
      : atencao
        ? "#F97316"
        : cor;

  return (
    <div
      style={{
        borderLeftColor: corBorda,
        background: temCritica ? "#FEF2F2" : jaAvisado ? "#F0FDF4" : undefined,
      }}
      className={`rounded-[10px] border border-[#E2E8F0] border-l-[3px] bg-white shadow-[0_1px_2px_rgba(15,23,42,.04)] transition-all hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(15,23,42,.08)] ${
        atencao ? "ring-1 ring-[#F97316]/30" : ""
      }`}
    >
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      // O card abre o MESMO modal de detalhes da tabela — não existe uma
      // segunda tela de vaga. `text-left` porque button centraliza por padrão.
      className="w-full cursor-pointer rounded-t-[10px] px-3 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#94A3B8]"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        {/* Id encurtado: o suficiente para casar com o suporte sem ocupar a
            linha inteira com um uuid que ninguém lê de relance. */}
        <span className="font-mono text-[10.5px] font-semibold tracking-wide text-[#94A3B8]">
          {item.id.slice(0, 8)}
        </span>
        <span className="shrink-0 text-[12.5px] font-bold text-[#0F172A]">{item.valor}</span>
      </div>

      <div className="truncate text-[13.5px] font-semibold leading-tight text-[#0F172A]">
        {item.cargo}
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#475569]">
        <span className="truncate">{item.empresa}</span>
        <GrandesRedesBadge isGrandesRedes={item.grandesRedes} />
      </div>

      <div className="mt-1.5 flex flex-col gap-px text-[11px] text-[#94A3B8]">
        {item.cidade && item.cidade !== "N/A" ? (
          <span className="truncate">{item.cidade}</span>
        ) : null}
        <span className={atencao ? "font-semibold text-[#C2410C]" : ""}>
          {item.data} · {item.turno}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-1.5 border-t border-[#F1F5F9] pt-2 text-[12px]">
        {item.freelancer ? (
          <>
            <span
              style={{ background: cor }}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
              aria-hidden
            >
              {item.freelancer.charAt(0).toUpperCase()}
            </span>
            <span className="truncate font-medium text-[#334155]">{item.freelancer}</span>
          </>
        ) : (
          <span className="italic text-[#94A3B8]">
            {textoSemPendente(item.raw) ??
              (item.candidatos > 0
                ? `${item.candidatos} candidato${item.candidatos > 1 ? "s" : ""}`
                : "Nenhum candidato ainda")}
          </span>
        )}
      </div>

      {/* Sub-estado da presença (R7, lote de 30/11): só com o bloco operacional da API
          e vaga com serviço; sem ele o cartão é o de antes. */}
      {item.raw.ops?.presence ? (
        <div className="mt-1.5">
          <PresenceStageBadge ops={item.raw.ops} />
        </div>
      ) : null}

      {aviso && onAvisar ? (
        <div className="mt-2 border-t border-[#F1F5F9] pt-2">
          {jaAvisado ? (
            <span className="text-[11px] font-semibold text-[#16A34A]">
              ✓ Avisado {formatarQuando(avisadoEm!)}
            </span>
          ) : (
            <span className="text-[11px] text-[#94A3B8]">Ainda não avisado</span>
          )}
        </div>
      ) : null}
    </button>

      {/* Rodapé FORA do <button> do card: botão dentro de botão é HTML inválido
          e o clique de um dispararia o outro. É aqui que mora a operação —
          quantas ações do checklist já saíram e a cobrança da etapa. */}
      {(pendencias && onAbrirAcoes) || (aviso && onAvisar) ? (
        <div className="flex items-center gap-1.5 border-t border-[#F1F5F9] px-2.5 py-1.5">
          {pendencias && onAbrirAcoes ? (
            <button
              type="button"
              onClick={() => onAbrirAcoes(item.id)}
              title={
                temCritica
                  ? revista
                    ? `${urgentes} ação(ões) urgente(s) pendente(s)`
                    : `${pendencias.criticasPendentes.length} ação(ões) crítica(s) pendente(s)`
                  : "Abrir a área de trabalho do suporte"
              }
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                temCritica
                  ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                  : pendencias.concluida
                    ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]"
                    : "bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]"
              }`}
            >
              <ClipboardCheck className="h-3 w-3" aria-hidden />
              {pendencias.feitas}/{pendencias.total}
              {revista
                ? ` feitas${urgentes > 0 ? ` · ${urgentes} ${urgentes === 1 ? "urgente" : "urgentes"}` : ""}`
                : temCritica
                  ? ` · ${pendencias.criticasPendentes.length} crítica(s)`
                  : ""}
            </button>
          ) : null}

          {aviso && onAvisar ? (
            <button
              type="button"
              disabled={avisando}
              onClick={() => onAvisar(item.id, aviso.stage)}
              className={`ml-auto cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 ${
                jaAvisado
                  ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]"
                  : "bg-[#1d1d1b] text-white hover:bg-[#333]"
              }`}
              title={
                jaAvisado
                  ? "Já avisado — clique para mandar de novo"
                  : `Mandar no WhatsApp: ${aviso.rotulo.toLowerCase()}`
              }
            >
              {avisando ? "Enviando…" : jaAvisado ? "Reenviar" : aviso.rotulo}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** "hoje 14:32" / "ontem" / "09/08" — o suficiente para saber se a cobrança é
 *  recente sem ocupar a linha inteira. */
function formatarQuando(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms);
  const hoje = diaEmBrasilia(new Date());
  const dia = diaEmBrasilia(d);
  if (dia === hoje) {
    return `hoje ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: SP_TZ })}`;
  }
  const [, mes, diaDoMes] = dia.split("-");
  return `${diaDoMes}/${mes}`;
}

/**
 * A situação da vaga numa frase (o mesmo "Agora" do detalhe), para a gaveta. Só com o bloco
 * operacional e com titular; sem ele, a gaveta fica como era.
 */
export function situacaoDaVaga(v: BoardVacancy, agora: number): string | null {
  const ops = v.raw.ops;
  if (!ops || !v.raw.startTime || !v.raw.endTime || (!v.raw.job && v.raw.status !== "CLOSED")) return null;
  const frase = agoraFrase({
    now: new Date(agora),
    shift: { startTime: v.raw.startTime, endTime: v.raw.endTime, tzShiftMinutes: v.raw.tzShiftMinutes },
    tzShiftMinutes: v.raw.tzShiftMinutes,
    nome: v.raw.providerName ?? null,
    ops,
    operations: null,
    confirmedAt: ops.providerConfirmedAt,
    paymentStatus: v.raw.paymentStatus,
    reviewHref: "/verificacao-servicos",
    // Aberta com serviço = o titular saiu depois do pagamento (revisão ADM-2). Só OPEN: a vaga
    // cancelada que teve titular não é "sem titular".
    semTitular: v.raw.status === "OPEN",
  });
  return `${frase.icon} ${frase.text}`;
}

const NENHUMA_VAGA: BoardVacancy[] = [];

export function VacancyBoard({
  vacancies: recebidas,
  isFetching,
  onSelect,
  avisados,
  onAvisar,
  avisando,
  areaDeTrabalho = false,
  quemTicou,
  onReenviarGrupo,
  module = "bars-restaurants",
  financeiro = false,
  diaEscolhido = null,
  foraDaLista,
  carregando = false,
}: {
  vacancies: BoardVacancy[];
  isFetching: boolean;
  /** Abre os detalhes da vaga. O quadro só emite o id — quem resolve a linha
   *  e abre o modal é a página, a mesma da tabela. */
  onSelect: (vacancyId: string) => void;
  /** Chave "vagaId::etapa" → quando o aviso saiu. Ausente = ainda não avisado. */
  avisados?: Map<string, string>;
  /** Dispara o aviso da etapa. Ausente = o painel não mostra o botão (é o caso
   *  de quem abre o quadro sem permissão de disparo). */
  onAvisar?: (vacancyId: string, stage: AvisoStage) => void;
  /** Vaga com envio em curso, para travar o botão sem travar o painel. */
  avisando?: string | null;
  /**
   * Liga a área de trabalho do suporte: banner vermelho, checklist por vaga e
   * a gaveta de ações. Desligada por padrão — quem quiser o painel como quadro
   * de acompanhamento puro (a TV da sala) continua com o quadro de antes.
   */
  areaDeTrabalho?: boolean;
  /** Nome de quem está no painel — vai gravado em cada tique do checklist. */
  quemTicou?: string | null;
  /** Reenvia o anúncio no grupo da cidade (atalho da primeira ação da etapa
   *  "aberta sem candidato"). Ausente = a ação continua lá, só sem o botão. */
  onReenviarGrupo?: (vacancyId: string) => Promise<void>;
  /** Módulo das vagas do quadro — grava no tique e resolve o telefone no envio.
   *  Hoje só Empresa liga a área de trabalho, daí o default. */
  module?: VacancyModule;
  /** Quem tem Financeiro vê a ação "Pagamento falhou" (ações revistas, B33). */
  financeiro?: boolean;
  /**
   * Dia do serviço escolhido no filtro ("AAAA-MM-DD"); a página já manda só as vagas dele. O painel
   * mostra todas nas colunas, inclusive as de dia passado, sem o recorte "de hoje em diante" nem o
   * bloco de dias anteriores. `null` = o painel de sempre.
   */
  diaEscolhido?: string | null;
  /**
   * Vagas antigas que a página nem baixou (a conta vem da API). Entram no rodapé das que ficaram fora
   * do painel, para o número continuar o do histórico inteiro. Ausente = a página baixa tudo (Casa).
   */
  foraDaLista?: number;
  /**
   * As vagas recebidas ainda são as do recorte anterior (outro dia, ou a tabela): o quadro não mostra
   * nenhuma nem afirma número. Não é a atualização de cada minuto, que segue com as vagas na tela.
   */
  carregando?: boolean;
}) {
  const vacancies = carregando ? NENHUMA_VAGA : recebidas;
  const queryClient = useQueryClient();
  const [busca, setBusca] = useState("");
  /** Vaga com a área de trabalho aberta. */
  const [acoesDe, setAcoesDe] = useState<string | null>(null);
  // Colunas abertas por inteiro (o "+ N nesta etapa" vira botão): sem isso a
  // coluna mostrava só as primeiras MAX_CARDS vagas e o resto ficava invisível.
  const [abertas, setAbertas] = useState<Set<VacancyBucket>>(() => new Set());
  const checklist = useSupportChecklist(quemTicou, module, recebidas.map((v) => v.id));

  /**
   * Envia a mensagem da ação pela plataforma (o backend resolve o telefone e
   * TICA a ação) e recarrega o checklist para o tique aparecer na hora.
   *
   * `substituirTique` (ações revistas, P8): a ação tem o tique de um titular anterior. Ele sai
   * ANTES do envio, para o registro do envio criar um tique novo com a hora de agora (o upsert
   * da API não troca a hora de um tique que já existe — revisão ADM-1). Apagar depois do envio
   * perderia o "enviado para".
   */
  const enviarWhatsapp = async (
    vacancyId: string,
    actionId: string,
    recipient: SupportRecipient,
    text: string,
    opts?: { substituirTique?: boolean },
  ) => {
    if (opts?.substituirTique) {
      // Falhar aqui não impede a mensagem: o pior caso é o tique antigo continuar, como antes.
      await untickSupportAction(vacancyId, actionId).catch(() => undefined);
    }
    try {
      const { phone } = await sendSupportAction(vacancyId, {
        actionId,
        recipient,
        text,
        module,
        by: quemTicou,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "support-checklist"] });
      toast.success(`Mensagem enviada${phone ? ` para ${phone}` : ""}.`);
    } catch (e) {
      const msg =
        (e as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message ?? "Não foi possível enviar pela plataforma.";
      // O tique antigo pode já ter saído: relê o checklist para a gaveta não mostrar o que não há.
      if (opts?.substituirTique) {
        void queryClient.invalidateQueries({ queryKey: ["admin", "support-checklist"] });
      }
      // O erro aparece dentro do diálogo (onde está o foco), que mantém o wa.me
      // como saída — sem toast duplicado.
      throw new Error(msg);
    }
  };

  // Um relógio só para o painel inteiro: recalcular por card a cada render
  // custaria caro com centenas de vagas. Um minuto basta.
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  /** Pendências de UMA vaga: as revistas quando ela traz o bloco `ops`; senão a régua de hoje. */
  const pendenciasDe = useMemo(
    () =>
      (v: BoardVacancy, janela: JanelaDaVaga): PendenciasDaVaga | PendenciasRevistas => {
        const revista = vagaRevistaDe(v.raw);
        return revista
          ? resolverPendenciasRevistas(
              revista,
              v.bucket,
              janela,
              (actionId) => checklist.tique(v.id, actionId),
              agora,
              { financeiro, dia: diaDoServico(v.raw) },
            )
          : resolverPendencias(v.bucket, janela, checklist.feitasDaVaga(v.id));
      },
    [checklist, agora, financeiro],
  );

  /**
   * Regra 4 das ações revistas (lote de 30/11, P6/P7): a vaga de um dia que já passou continua no
   * painel enquanto tiver ação de Atenção ou Urgente pendente, até 7 dias depois do turno. Fica
   * FORA do potencial e do resíduo "do dia" (não é dinheiro de hoje).
   */
  const trazidas = useMemo(() => {
    const ids = new Set<string>();
    if (!areaDeTrabalho || diaEscolhido) return ids;
    for (const v of vacancies) {
      if (servicoAberto(v.bucket) || !vagaRevistaDe(v.raw)) continue;
      const dia = diaDoServico(v.raw);
      if (dia === null || dia >= diaDeHoje(v.raw, agora)) continue;
      const p = pendenciasDe(v, calcularJanela(v.raw, agora));
      if ("revista" in p && temAcaoComNivel(p)) ids.add(v.id);
    }
    return ids;
  }, [areaDeTrabalho, diaEscolhido, vacancies, agora, pendenciasDe]);

  /** Alguma vaga do painel veio com o bloco operacional (a chave da API está ligada). */
  const comBlocoOperacional = useMemo(() => vacancies.some((v) => !!v.raw.ops), [vacancies]);
  /**
   * A chave da API está ligada: o campo `ops` veio (mesmo `null`). Com ela desligada o campo vem
   * AUSENTE. Separado de `comBlocoOperacional` porque uma lista só com vagas antigas (todas `ops:
   * null`, ex.: filtro de consultor) também tem a chave ligada e as antigas têm que sumir.
   */
  const chaveLigada = useMemo(() => vacancies.some((v) => v.raw.ops !== undefined), [vacancies]);
  /** Sem as de mais de 30 dias (`ops: null`, decisão do dono de 02/12): somem do painel. */
  const doPainel = useMemo(
    () => (diaEscolhido ? vacancies : tirarForaDaJanela(vacancies, chaveLigada)),
    [diaEscolhido, vacancies, chaveLigada],
  );

  const ativas = useMemo(
    () =>
      diaEscolhido
        ? doPainel
        : [...filtrarAtivas(doPainel, agora), ...doPainel.filter((v) => trazidas.has(v.id))],
    [diaEscolhido, doPainel, agora, trazidas],
  );

  /**
   * Pendências de dias anteriores (02/12): saem das colunas e vão para o bloco próprio. Separadas
   * ANTES da busca, para o aviso das "trazidas" no rodapé não depender do que está digitado.
   */
  const antigas = useMemo(
    () => (diaEscolhido ? [] : separarPendentesAntigas(ativas, agora, comBlocoOperacional).antigas),
    [diaEscolhido, ativas, agora, comBlocoOperacional],
  );
  const idsAntigas = useMemo(() => new Set(antigas.map((v) => v.id)), [antigas]);

  const casaComBusca = useMemo(() => (v: BoardVacancy) => casaComTexto(v, busca), [busca]);

  /** Tudo o que está no painel (colunas + bloco de dias anteriores), já com a busca. */
  const visiveis = useMemo(() => ativas.filter(casaComBusca), [ativas, casaComBusca]);
  /** Só o que vai para as colunas: as contagens, o potencial e o resíduo saem daqui. */
  const nasColunas = useMemo(() => visiveis.filter((v) => !idsAntigas.has(v.id)), [visiveis, idsAntigas]);
  /** O bloco "Pendentes de dias anteriores", na ordem dele (o dia mais antigo primeiro). */
  const antigasVisiveis = useMemo(() => antigas.filter(casaComBusca), [antigas, casaComBusca]);
  const gruposAntigos = useMemo(() => agruparPorDia(antigasVisiveis), [antigasVisiveis]);
  /** Das do bloco, as que esperam a decisão da presença (só estas estão em Verificação de serviços). */
  const antigasSemDecisao = useMemo(() => antigasVisiveis.filter(presencaSemDecisao).length, [antigasVisiveis]);
  /** Aberto ou fechado pelo clique (fechado por padrão). */
  const [pendentesAbertos, setPendentesAbertos] = useState(false);
  /** O "Fechar" clicado durante a busca: vale até a busca ser limpa. */
  const [fechadoNestaBusca, setFechadoNestaBusca] = useState(false);
  const buscando = busca.trim() !== "";

  /**
   * A busca que acha uma vaga do bloco ABRE o bloco: com ele fechado, as colunas vazias e o
   * "0 vaga(s) ativa(s)" fariam quem procura a vaga pelo nome ou pelo id concluir que ela sumiu.
   *
   * A abertura pela busca é derivada e não vai para o estado do clique: o bloco fica aberto só
   * enquanto a busca ATUAL casa com uma vaga antiga e volta a fechar sozinho quando a busca é limpa
   * (revisão de 02/12: gravada no estado, a primeira letra de quase qualquer busca abria o bloco e
   * ele ficava aberto, com todas as antigas à mostra, pelo resto do dia). O "Fechar" clicado
   * durante a busca vale até ela ser limpa, e não só até a próxima tecla.
   */
  const pendentesAbertosAgora =
    pendentesAbertos || (buscando && antigasVisiveis.length > 0 && !fechadoNestaBusca);

  const mudarBusca = (texto: string) => {
    setBusca(texto);
    if (texto.trim() === "") setFechadoNestaBusca(false);
  };

  const alternarPendentes = () => {
    if (pendentesAbertosAgora) {
      setPendentesAbertos(false);
      if (buscando) setFechadoNestaBusca(true);
    } else {
      setPendentesAbertos(true);
      setFechadoNestaBusca(false);
    }
  };

  /**
   * Checklist do suporte resolvido por vaga: a janela de tempo, a prioridade e
   * o que ainda falta fazer.
   *
   * Uma passada só para o painel inteiro — o banner, a ordem das colunas e o
   * rodapé de cada card leem daqui, e recalcular em cada um faria três verdades
   * diferentes do mesmo checklist.
   */
  const contexto = useMemo(() => {
    const mapa = new Map<string, { janela: JanelaDaVaga; pendencias: PendenciasDaVaga }>();
    if (!areaDeTrabalho) return mapa;
    for (const v of visiveis) {
      const janela = calcularJanela(v.raw, agora);
      mapa.set(v.id, { janela, pendencias: pendenciasDe(v, janela) });
    }
    return mapa;
    // `pendenciasDe` muda com o checklist a cada tique — é ele que faz o banner apagar a linha
    // no mesmo clique.
  }, [areaDeTrabalho, visiveis, agora, pendenciasDe]);

  const porBucket = useMemo(() => {
    const mapa = new Map<BoardBucket, BoardVacancy[]>();
    for (const v of nasColunas) {
      const lista = mapa.get(v.bucket) ?? [];
      lista.push(v);
      mapa.set(v.bucket, lista);
    }
    /**
     * Ordem da coluna: a régua de prioridade primeiro, abertura só no empate.
     *
     * Era "mais recente primeiro", usando a novidade como proxy de "ninguém
     * viu ainda". Com o checklist não é mais preciso adivinhar: o topo da
     * coluna passa a ser o que tem menos tempo até o turno e ação pendente —
     * exatamente a fila em que o suporte atende.
     */
    for (const lista of mapa.values()) {
      lista.sort((a, b) => {
        const ca = contexto.get(a.id);
        const cb = contexto.get(b.id);
        if (ca && cb) {
          const urgencia = compararUrgencia(
            { prioridade: ca.pendencias.prioridade, janela: ca.janela },
            { prioridade: cb.pendencias.prioridade, janela: cb.janela },
          );
          if (urgencia !== 0) return urgencia;
        }
        return aberturaEm(b.raw) - aberturaEm(a.raw);
      });
    }
    return mapa;
  }, [nasColunas, contexto]);

  /**
   * As vagas com ação crítica em aberto, na ordem de atendimento.
   *
   * Só as etapas do fluxo entram: cobrar uma ação de vaga cancelada seria pedir
   * trabalho que não muda nada.
   *
   * Só as das colunas de hoje (decisão do dono, 02/12: "pode tirar, deixa só as de hoje"): as do
   * bloco de dias anteriores não entram no banner. Sem a chave não há bloco, e fica como antes.
   */
  const alertas = useMemo<AlertaDeVaga[]>(() => {
    // Dia que já passou não entra no banner: a mesma decisão de 02/12, "deixa só as de hoje".
    if (diaEscolhido && diaEscolhido < diaEmBrasilia(new Date(agora))) return [];
    const itens = nasColunas
      .filter((v) => v.bucket !== "cancelled" && v.bucket !== "lost")
      .map((v) => ({ vaga: v, ctx: contexto.get(v.id) }))
      .filter(
        (i): i is { vaga: BoardVacancy; ctx: { janela: JanelaDaVaga; pendencias: PendenciasDaVaga } } =>
          Boolean(i.ctx) && (i.ctx?.pendencias.criticasPendentes.length ?? 0) > 0,
      );
    itens.sort((a, b) =>
      compararUrgencia(
        { prioridade: a.ctx.pendencias.prioridade, janela: a.ctx.janela },
        { prioridade: b.ctx.pendencias.prioridade, janela: b.ctx.janela },
      ),
    );
    return itens.map(({ vaga, ctx }) => ({
      id: vaga.id,
      cargo: vaga.cargo,
      empresa: vaga.empresa,
      prioridade: ctx.pendencias.prioridade,
      horasReferencia: tempoDeReferencia(vaga.bucket, ctx.janela),
      criticas: ctx.pendencias.criticasPendentes.map((a) => a.label),
    }));
  }, [diaEscolhido, agora, nasColunas, contexto]);

  const vagaEmFoco = acoesDe ? (vacancies.find((v) => v.id === acoesDe) ?? null) : null;

  const canceladas = porBucket.get("cancelled")?.length ?? 0;
  // Só as das colunas: as de dias anteriores têm a contagem delas no bloco.
  // Perdida (passou do dia sem ninguém) não tem coluna: com um dia escolhido, vai para o rodapé.
  const perdidas = diaEscolhido ? (porBucket.get("lost")?.length ?? 0) : 0;
  const emAcompanhamento = nasColunas.length - canceladas - perdidas;
  // Encerradas fora do painel, como antes. Só não contam as de mais de 30 dias que estariam no painel
  // (serviço aberto esquecido) e sumiram por `tirarForaDaJanela`: essas não são "encerradas". As
  // concluídas e canceladas de mais de 30 dias continuam contando, com a chave ligada ou não.
  const sumidasAbertas = chaveLigada && !diaEscolhido
    ? filtrarAtivas(vacancies, agora).filter((v) => v.raw.ops === null).length
    : 0;
  const ocultadas = carregando
    ? 0
    : vacancies.length - ativas.length - sumidasAbertas + (foraDaLista ?? 0);
  // As trazidas (regra 4) que foram para o bloco já aparecem lá: o aviso do rodapé conta só as que
  // ficaram nas colunas — com o bloco operacional, as de turno que começou num dia anterior e acaba
  // hoje ou depois (o das 22h às 4h); sem ele, todas.
  const trazidasNasColunas = [...trazidas].filter((id) => !idsAntigas.has(id)).length;

  /**
   * Potencial por etapa e total.
   *
   * Só as colunas do fluxo entram — cancelada não é potencial, é perda, e somá-la
   * inflaria o número que a mesa usa para decidir onde correr atrás.
   */
  const potencialPorBucket = useMemo(() => {
    const mapa = new Map<BoardBucket, number>();
    for (const coluna of COLUNAS) {
      const itens = (porBucket.get(coluna.bucket) ?? []).filter((item) => !trazidas.has(item.id));
      mapa.set(
        coluna.bucket,
        itens.reduce((soma, item) => soma + (item.valorCents || 0), 0),
      );
    }
    return mapa;
  }, [porBucket, trazidas]);

  const potencialTotal = useMemo(
    () => [...potencialPorBucket.values()].reduce((soma, valor) => soma + valor, 0),
    [potencialPorBucket],
  );

  /** Resíduo (margem) por etapa e total — o que sobra para nós, não o que transaciona. */
  const residuoPorBucket = useMemo(() => {
    const mapa = new Map<BoardBucket, number>();
    for (const coluna of COLUNAS) {
      const itens = (porBucket.get(coluna.bucket) ?? []).filter((item) => !trazidas.has(item.id));
      mapa.set(
        coluna.bucket,
        itens.reduce((soma, item) => soma + (item.residuoCents || 0), 0),
      );
    }
    return mapa;
  }, [porBucket, trazidas]);

  const residuoTotal = useMemo(
    () => [...residuoPorBucket.values()].reduce((soma, valor) => soma + valor, 0),
    [residuoPorBucket],
  );

  const horaAtualizacao = new Date(agora).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: SP_TZ,
  });

  return (
    <div className="rounded-xl bg-[#F8FAFC] p-4 text-[#0F172A]">
      {areaDeTrabalho && checklist.falhou && (
        <div className="mb-3">
          <ReadFailure text={CHECKLIST_FAILED} onRetry={checklist.tentarDeNovo} />
        </div>
      )}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-bold leading-none tracking-tight">
            Vagas em andamento
          </h2>
          <p className="mt-1 text-[13px] text-[#64748B]">
            {carregando ? "…" : emAcompanhamento} {diaEscolhido ? "vaga(s) no dia" : "vaga(s) ativa(s)"} ·{" "}
            <span className="capitalize">
              {new Date(diaEscolhido ? `${diaEscolhido}T12:00:00-03:00` : agora).toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: SP_TZ,
              })}
            </span>
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-3">
          {/* Potencial total: o que está em jogo no painel inteiro, somando as
              etapas. Fica no topo porque é o número que a mesa olha primeiro. */}
          <div className="rounded-[10px] border border-[#E2E8F0] bg-white px-4 py-2 text-right">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              Potencial do dia
            </div>
            <div className="text-[20px] font-bold leading-tight tabular-nums text-[#0F172A]">
              {carregando ? "…" : somaFormatada(potencialTotal)}
            </div>
          </div>
          {/* Resíduo à parte, e não somado ao potencial: o potencial é o dinheiro
              que PASSA, o resíduo é o que FICA para nós (margem, não lucro —
              não abate custos). Juntar os dois num número só inflaria a mesa. */}
          <div className="rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2 text-right">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#16A34A]">
              Resíduo do dia (nossa margem)
            </div>
            <div className="text-[20px] font-bold leading-tight tabular-nums text-[#166534]">
              {carregando ? "…" : somaFormatada(residuoTotal)}
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[12px] text-[#64748B]">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                isFetching ? "animate-pulse bg-[#22C55E]" : "bg-[#CBD5E1]"
              }`}
              aria-hidden
            />
            Atualizado às {horaAtualizacao}
          </span>
          <input
            type="search"
            value={busca}
            onChange={(e) => mudarBusca(e.target.value)}
            placeholder="Buscar vaga, estabelecimento, freela…"
            aria-label="Buscar no painel"
            className="w-[300px] max-w-full rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-[13px] outline-none transition-colors focus:border-[#94A3B8]"
          />
        </div>
      </div>

      {/* Banner vermelho acima de tudo: a vaga que vai ser cancelada por falta
          de pagamento não pode depender de alguém rolar até a coluna certa. */}
      <SupportAlertBanner alertas={alertas} onAbrir={setAcoesDe} textoRevisto={comBlocoOperacional} />

      {carregando ? (
        <p role="status" className="rounded-xl bg-[#F1F5F9] px-4 py-10 text-center text-[13px] text-[#64748B]">
          Carregando as vagas…
        </p>
      ) : null}

      {foraDaLista !== undefined && !carregando && buscando && visiveis.length === 0 ? (
        <p role="status" className="mb-3 rounded-xl bg-[#F1F5F9] px-4 py-2.5 text-[12.5px] text-[#334155]">
          Nenhuma vaga do painel com esse texto. A busca da tabela procura em todo o histórico.
        </p>
      ) : null}

      {/* Pendências de dias anteriores (02/12): bloco próprio, FECHADO por padrão, acima das
          colunas e em largura cheia — não entra na rolagem horizontal delas. */}
      {antigasVisiveis.length > 0 ? (
        <section
          data-testid="pendentes-antigos"
          aria-label={`Pendentes de dias anteriores: ${antigasVisiveis.length}`}
          className="mb-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB]"
        >
          <button
            type="button"
            onClick={alternarPendentes}
            aria-expanded={pendentesAbertosAgora}
            aria-controls="pendentes-antigos-lista"
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-bold leading-tight text-[#92400E]">
                Pendentes de dias anteriores ({antigasVisiveis.length})
              </span>
              <span className="mt-0.5 block text-[12px] text-[#B45309]">
                {antigasVisiveis.length} vaga(s) {faixaDeDias(gruposAntigos)}
                {antigasSemDecisao > 0
                  ? ` · ${antigasSemDecisao} com a presença sem decisão`
                  : ""}{" "}
                · fora das colunas e do potencial do dia
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[#92400E]">
              {pendentesAbertosAgora ? "Fechar" : "Abrir"}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${pendentesAbertosAgora ? "rotate-180" : ""}`}
                aria-hidden
              />
            </span>
          </button>

          {pendentesAbertosAgora ? (
            <div id="pendentes-antigos-lista" className="border-t border-[#FDE68A] px-4 pb-4 pt-3">
              {/* O texto vale para tudo o que entra no bloco: além da presença sem decisão, entram
                  as trazidas pela regra 4 (falta a avaliação, o pagamento falhou…), que não estão
                  na Verificação de serviços. O link só aparece quando há presença a decidir. */}
              <p className="text-[12.5px] leading-relaxed text-[#78350F]">
                Vagas de dias anteriores que ainda têm algo pendente. A etapa de cada uma está em
                cima do cartão.{" "}
                {antigasSemDecisao > 0 ? (
                  <>
                    Presença sem decisão: {antigasSemDecisao} vaga(s) — decida em{" "}
                    <Link
                      href="/verificacao-servicos"
                      className="font-semibold text-[#92400E] underline underline-offset-2 hover:text-[#78350F]"
                    >
                      Verificação de serviços
                    </Link>
                    .{" "}
                  </>
                ) : null}
                <strong className="font-semibold">
                  Não cancele: cancelar devolve o dinheiro à empresa, e o freelancer que foi fica
                  sem receber.
                </strong>
              </p>

              {gruposAntigos.map((grupo) => (
                <div key={grupo.dia} className="mt-3">
                  <h3 className="mb-1.5 text-[12px] font-bold text-[#92400E]">
                    {rotuloDoDia(grupo.dia, agora)} · {grupo.vagas.length} vaga(s)
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {grupo.vagas.map((item) => {
                      const coluna = COLUNAS.find((c) => c.bucket === item.bucket);
                      const cor = coluna?.cor ?? "#B45309";
                      const aviso = AVISO_POR_BUCKET[item.bucket];
                      return (
                        <div key={item.id} className="min-w-0">
                          {/* Fora da coluna o cartão perde a etapa: ela vem escrita em cima. */}
                          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                            <span
                              style={{ background: cor }}
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              aria-hidden
                            />
                            <span className="truncate">Etapa: {coluna?.titulo ?? item.bucket}</span>
                          </div>
                          <CardVaga
                            item={item}
                            cor={cor}
                            agora={agora}
                            onSelect={onSelect}
                            aviso={aviso}
                            avisadoEm={aviso ? avisados?.get(`${item.id}::${aviso.stage}`) : undefined}
                            onAvisar={onAvisar}
                            avisando={avisando === item.id}
                            pendencias={contexto.get(item.id)?.pendencias}
                            onAbrirAcoes={setAcoesDe}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Colunas: rolagem horizontal só quando a tela for estreita demais. */}
      <div className="flex items-start gap-3 overflow-x-auto pb-2">
        {COLUNAS.filter(
          (c) => !carregando && (!c.soComBlocoOperacional || comBlocoOperacional),
        ).map((colunaDeHoje) => {
          // Com o bloco operacional (lote de 30/11, P5): "Em andamento" é serviço iniciado, não
          // "freelancer no local agora".
          const coluna =
            comBlocoOperacional && colunaDeHoje.bucket === "inProgress"
              ? { ...colunaDeHoje, chamada: "serviço iniciado" }
              : colunaDeHoje;
          const itens = porBucket.get(coluna.bucket) ?? [];
          const aberta = abertas.has(coluna.bucket);
          const mostrados = aberta ? itens : itens.slice(0, MAX_CARDS);
          const restantes = itens.length - mostrados.length;

          return (
            <section
              key={coluna.bucket}
              className="flex min-w-[220px] flex-1 flex-col rounded-xl bg-[#F1F5F9]"
              aria-label={`${coluna.titulo}: ${itens.length}`}
            >
              <div
                style={{ background: coluna.corFundo }}
                className="rounded-t-xl px-3 py-2.5"
                title={coluna.chamada}
              >
                <div className="flex items-center gap-2">
                  <span
                    style={{ background: coluna.cor }}
                    className="h-2 w-2 shrink-0 rounded-full"
                    aria-hidden
                  />
                  <span className="flex-1 text-[12.5px] font-semibold leading-tight">
                    {coluna.titulo}
                  </span>
                  <span
                    style={{ color: coluna.cor }}
                    className="rounded-full bg-white px-2 py-0.5 text-[12px] font-bold tabular-nums"
                  >
                    {itens.length}
                  </span>
                </div>
                {/* Quanto dinheiro está parado NESTA etapa. É o que diz onde
                    correr atrás primeiro: 8 vagas de R$ 90 pesam menos que 2
                    de R$ 900. */}
                <div className="mt-1 flex items-baseline gap-2 pl-4">
                  <span
                    style={{ color: coluna.cor }}
                    className="text-[12px] font-bold tabular-nums"
                  >
                    {somaFormatada(potencialPorBucket.get(coluna.bucket) ?? 0)}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-[#16A34A]">
                    resíduo {somaFormatada(residuoPorBucket.get(coluna.bucket) ?? 0)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 p-2.5">
                {mostrados.map((item) => {
                  const aviso = AVISO_POR_BUCKET[coluna.bucket];
                  return (
                    <CardVaga
                      key={item.id}
                      item={item}
                      cor={coluna.cor}
                      agora={agora}
                      onSelect={onSelect}
                      aviso={aviso}
                      avisadoEm={
                        aviso ? avisados?.get(`${item.id}::${aviso.stage}`) : undefined
                      }
                      onAvisar={onAvisar}
                      avisando={avisando === item.id}
                      pendencias={contexto.get(item.id)?.pendencias}
                      onAbrirAcoes={setAcoesDe}
                    />
                  );
                })}

                {itens.length === 0 ? (
                  <p className="rounded-[10px] border-[1.5px] border-dashed border-[#CBD5E1] py-6 text-center text-[12px] text-[#94A3B8]">
                    Nenhuma vaga
                  </p>
                ) : null}

                {restantes > 0 || (aberta && itens.length > MAX_CARDS) ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAbertas((atual) => {
                        const nova = new Set(atual);
                        if (nova.has(coluna.bucket)) nova.delete(coluna.bucket);
                        else nova.add(coluna.bucket);
                        return nova;
                      })
                    }
                    aria-expanded={aberta}
                    className="rounded-md pt-0.5 text-center text-[12px] font-semibold text-[#2563EB] underline-offset-2 hover:underline"
                  >
                    {aberta ? "Mostrar menos" : `Ver mais ${restantes} nesta etapa`}
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>

      {/* Legenda: sem ela as cores viram enfeite. Só as três que MUDAM o card
          entram — a cor de cada coluna já está no cabeçalho dela. */}
      <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl bg-white px-4 py-2.5 text-[11.5px] text-[#64748B]">
        <span className="font-semibold text-[#334155]">Legenda:</span>
        {areaDeTrabalho ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#DC2626]" aria-hidden />
            ação crítica do suporte ainda não feita
          </span>
        ) : null}
        <span className="flex items-center gap-1.5">
          <span
            style={{ background: COR_AVISADO }}
            className="inline-block h-2.5 w-2.5 rounded-sm"
            aria-hidden
          />
          contratante já avisado nesta etapa
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F97316]" aria-hidden />
          começa em menos de 2h e ainda não foi pago
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#CBD5E1]" aria-hidden />
          cor da própria etapa
        </span>
      </div>

      {/* Cancelada não pede ação, mas cancelamento de vaga de hoje/amanhã ainda
          rende conversa — contagem no rodapé basta. */}
      {canceladas > 0 ? (
        <div className="mt-3 rounded-xl bg-[#F1F5F9] px-4 py-2.5 text-[12px] text-[#64748B]">
          <strong className="font-bold text-[#334155]">{canceladas}</strong> cancelada(s) no
          período
        </div>
      ) : null}

      {perdidas > 0 ? (
        <div className="mt-3 rounded-xl bg-[#F1F5F9] px-4 py-2.5 text-[12px] text-[#64748B]">
          <strong className="font-bold text-[#334155]">{perdidas}</strong> perdida(s) no dia — use a
          tabela para ver
        </div>
      ) : null}

      {/* Dizer o que foi escondido, e não só esconder: sem esta linha o painel
          mentiria por omissão, e quem procurasse uma vaga antiga aqui concluiria
          que ela sumiu do sistema. */}
      {trazidasNasColunas > 0 ? (
        <p data-testid="trazidas" className="mt-2 text-[11.5px] text-[#B45309]">
          {trazidasNasColunas} vaga(s) de dias anteriores com ação pendente — ficam no painel até 7 dias
          depois do turno e fora do potencial e do resíduo do dia.
        </p>
      ) : null}

      {ocultadas > 0 ? (
        <p className="mt-2 text-[11.5px] text-[#94A3B8]">
          {ocultadas} vaga(s) já encerrada(s) fora do painel —{" "}
          {foraDaLista === undefined
            ? "use a tabela para ver o histórico completo."
            : 'para ver, use a tabela com o período "Todo o histórico".'}
        </p>
      ) : null}

      {/* Agora os tiques são compartilhados: o que uma pessoa marca aparece para
          todo o time (o painel recarrega sozinho a cada minuto). */}
      {areaDeTrabalho ? (
        <p className="mt-2 text-[11.5px] text-[#94A3B8]">
          As ações ticadas são compartilhadas com todo o time.
        </p>
      ) : null}

      {vagaEmFoco ? (
        <SupportWorkspace
          vaga={{
            ...vagaEmFoco,
            titularDesde: vagaEmFoco.raw.timeline?.hiredAt ?? null,
            situacao: situacaoDaVaga(vagaEmFoco, agora),
            semPendente: textoSemPendente(vagaEmFoco.raw),
          }}
          janela={contexto.get(vagaEmFoco.id)?.janela ?? calcularJanela(vagaEmFoco.raw, agora)}
          pendencias={(() => {
            const p = contexto.get(vagaEmFoco.id)?.pendencias;
            return p && "revista" in p ? p : undefined;
          })()}
          checklist={checklist}
          ocupado={avisando === vagaEmFoco.id}
          handlers={{
            onReenviarGrupo,
            onEnviarWhatsapp: enviarWhatsapp,
            onCobrar: onAvisar
              ? async (vacancyId: string, stage: OutreachStage) => {
                  onAvisar(vacancyId, stage as AvisoStage);
                }
              : undefined,
            // Fecha a gaveta ao abrir o modal: os dois empilhados brigariam
            // pelo Esc, e quem foi ver os candidatos já saiu do checklist.
            onAbrirDetalhes: (vacancyId: string) => {
              setAcoesDe(null);
              onSelect(vacancyId);
            },
          }}
          onClose={() => setAcoesDe(null)}
        />
      ) : null}
    </div>
  );
}
