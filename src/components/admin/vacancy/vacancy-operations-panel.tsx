"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarCheck, Loader2, MapPin, MessageCircle, Phone, PhoneCall, UserMinus, UserRound } from "lucide-react";

import {
  agoraFrase,
  avisosDoSuporte,
  casaDaVaga,
  motivoSemDesvincular,
  numerosDoFreelancer,
  pagamentoFalhou,
  passoChegada,
  passoCompareceu,
  passoConfirmou,
  passoInicio,
  podeDesfazerInicioAutomatico,
  type OpsContext,
  type OpsLine,
  type OpsTone,
} from "@/modules/admin/application/vacancy-operations-presentation";
import {
  confirmacoesPorTelefone,
  contagemDaVaga,
  frasePessoasSairam,
  motivoSemSuplente,
  quemSaiuDaVaga,
  saidasDaLista,
  seloDoSuplente,
  seloDoTitular,
  statusDoLugarVazio,
  statusSemTitular,
  type AcaoSemSuplente,
} from "@/modules/admin/application/who-works-chips";
import { seloDaLinha, trilhaDeAprovacao } from "@/modules/admin/application/reserve-selo";
import type {
  VacancyCandidacyItem,
  VacancyReserveItem,
  VacancyReservesView,
} from "@/modules/admin/infrastructure/admin-api";
import { CandidateAvatar } from "./candidate-summary";
import { CandidateProfileDialog, type CandidateVacancySummary } from "./candidate-profile-dialog";
import { CancelReserveCallButton } from "./cancel-reserve-call-button";
import { PersonStateChip } from "./person-state-chip";
import { PrestartCheckStatus } from "./prestart-check-status";
import { RemoveReserveAction } from "./remove-reserve-action";
import { UndoAutoStartAction } from "./undo-auto-start-action";

/**
 * Modo operacional do detalhe da vaga (lote da reunião de 30/11; telas.md a.2, a.5, a.6 e a.7).
 * Dois blocos: "Agora" (uma frase com a situação, o relógio e quem deve a próxima resposta) e
 * "Quem vai trabalhar" (desenho de 07/12: uma lista na ordem de chamada, com UM selo por pessoa,
 * os botões à vista e os 5 passos do titular fechados; sem suplente, o aviso diz por quê).
 *
 * Só aparece quando a lista de vagas trouxe o bloco `ops` (chave `ADMIN_VACANCY_OPS_ENABLED` na
 * API) e a vaga tem titular aceito ou serviço. Os textos saem de
 * `vacancy-operations-presentation.ts`; aqui só se desenha.
 */

const TONE_CLASS: Record<OpsTone, string> = {
  ok: "text-emerald-800",
  wait: "text-amber-900",
  progress: "text-teal-900",
  bad: "text-red-800",
  alert: "text-red-800",
  none: "text-[#525252]",
};

/** Link de conversa no WhatsApp: só dígitos, com DDI 55 quando faltar. */
export function whatsappHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}`;
}

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-3 text-xs font-semibold text-[#1d1d1b] transition-colors hover:bg-[#f7f7f7] sm:min-h-9";

/**
 * "Desvincular da vaga" à vista no cartão do Titular (02/12: escondido no "⋯", o suporte cancelou
 * a VAGA INTEIRA querendo só tirar o freelancer). Tira só a pessoa; abre o mesmo diálogo de
 * confirmação do modo antigo. Contorno vermelho e ícone de pessoa saindo, diferente do "Cancelar
 * Vaga" do rodapé. Com o serviço começado ou concluído, ou com repasse, a API recusa: o botão fica
 * apagado, com o porquê (`motivoSemDesvincular`).
 */
function DesvincularBotao({
  nome,
  onClick,
  motivoApagado,
}: {
  nome: string;
  onClick: () => void;
  /** Frase de por que não dá agora; com ela o botão fica apagado. */
  motivoApagado?: string | null;
}) {
  const apagado = !!motivoApagado;
  return (
    <div className="flex max-w-full flex-col items-start gap-1 sm:max-w-[16rem]">
      <button
        type="button"
        onClick={onClick}
        disabled={apagado}
        aria-label={`Desvincular da vaga: ${nome}`}
        aria-describedby={apagado ? "desvincular-titular-motivo" : undefined}
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:border-[#e5e5e5] disabled:text-[#a3a3a3] disabled:hover:bg-white sm:min-h-9"
      >
        <UserMinus className="h-3.5 w-3.5" aria-hidden />
        Desvincular da vaga
      </button>
      {apagado ? (
        <p id="desvincular-titular-motivo" className="text-xs text-[#525252]">
          {motivoApagado}
        </p>
      ) : null}
    </div>
  );
}

function Linha({ line, children }: { line: OpsLine; children?: ReactNode }) {
  return (
    <li className={`flex flex-wrap items-start gap-x-1.5 gap-y-1 text-xs ${TONE_CLASS[line.tone]}`}>
      <span aria-hidden className="w-4 shrink-0 text-center font-bold">
        {line.icon}
      </span>
      <span className="min-w-0 flex-1 break-words">
        {line.text}
        {line.link ? (
          <>
            {" · "}
            <Link href={line.link.href} className="font-semibold underline underline-offset-2">
              {line.link.label}
            </Link>
          </>
        ) : null}
      </span>
      {children}
    </li>
  );
}

/** "Caso no suporte" e "Contestação da empresa" (telas.md a.5); sem nenhum, nada aparece. */
function AvisosDoSuporte({ ctx }: { ctx: OpsContext }) {
  const avisos = avisosDoSuporte(ctx);
  if (avisos.length === 0) return null;
  return (
    <ul data-testid="avisos-do-suporte" aria-label="Avisos do suporte" className="mt-2 space-y-1.5">
      {avisos.map((line) => (
        <Linha key={line.text} line={line} />
      ))}
    </ul>
  );
}

/**
 * Linha "Pagamento:" (só Financeiro, telas.md a.5): o aviso "Pagamento falhou" do `ops.payout`
 * (residual ADM-3) antes do bloco do repasse, que não sabe do saque.
 */
function LinhaPagamento({ ctx, payment }: { ctx: OpsContext; payment: ReactNode }) {
  const falhou = pagamentoFalhou(ctx);
  return (
    <div data-testid="linha-pagamento" className="mt-2 text-xs">
      <span className="font-semibold text-[#1d1d1b]">Pagamento:</span> {payment}
      {falhou ? (
        <ul aria-label="Aviso do pagamento" className="mt-1.5">
          <Linha line={falhou} />
        </ul>
      ) : null}
    </div>
  );
}

/** Bloco 4 "Agora": uma frase. Releitura de 60 s anuncia com `aria-live`. */
export function VacancyNowBlock({ ctx }: { ctx: OpsContext }) {
  const frase = agoraFrase(ctx);
  return (
    <section
      data-testid="bloco-agora"
      aria-labelledby="bloco-agora-titulo"
      className="rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      <h3 id="bloco-agora-titulo" className="text-xs font-semibold uppercase tracking-wide text-[#737373]">
        Agora
      </h3>
      <p aria-live="polite" className={`mt-1 text-sm font-medium ${TONE_CLASS[frase.tone]}`}>
        <span aria-hidden className="mr-1.5 font-bold">
          {frase.icon}
        </span>
        {frase.text}
      </p>
    </section>
  );
}

/** Botão grande (44 px no celular) que cabe numa grade de 2 colunas. */
const BTN_GRADE = `${BTN} w-full sm:w-auto`;

function Contatos({
  nome,
  phone,
  onPerfil,
  children,
}: {
  nome: string;
  phone: string | null;
  onPerfil?: () => void;
  /** Botões extras da pessoa, no fim da grade (ex.: "Chamar agora"). */
  children?: ReactNode;
}) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {phone ? (
        <>
          <a href={`tel:${phone}`} aria-label={`Ligar para ${nome}`} className={BTN_GRADE}>
            <Phone className="h-3.5 w-3.5" aria-hidden />
            Ligar
          </a>
          <a
            href={whatsappHref(phone)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Abrir o WhatsApp de ${nome}`}
            className={`${BTN_GRADE} border-green-200 text-green-800 hover:bg-green-50`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            WhatsApp
          </a>
        </>
      ) : (
        <span className="col-span-2 self-center text-xs text-[#525252]">Sem telefone no cadastro</span>
      )}
      {onPerfil ? (
        <button type="button" onClick={onPerfil} className={BTN_GRADE}>
          <UserRound className="h-3.5 w-3.5" aria-hidden />
          Ver perfil
        </button>
      ) : null}
      {children}
    </div>
  );
}

/** Rótulo (TITULAR / SUPLENTE N / SAIU DA VAGA) com o selo: lado a lado no computador, o selo sozinho embaixo no celular. */
function CabecaDaPessoa({ rotulo, chip }: { rotulo: string; chip: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-[#737373]">{rotulo}</p>
      <div className="sm:shrink-0">{chip}</div>
    </div>
  );
}

export interface WhoWorksProps {
  ctx: OpsContext;
  /** `null` enquanto carrega ou sem resposta. */
  titular: VacancyCandidacyItem | null;
  candidacies: VacancyCandidacyItem[] | undefined;
  candidaciesLoading: boolean;
  candidaciesError: boolean;
  onRetryCandidacies: () => void;
  /** Suplentes escolhidos (`/reserves`); `undefined` = carregando. */
  reserves: VacancyReserveItem[] | undefined;
  /**
   * A resposta inteira do `/reserves`: dá a chamada aberta, o prazo da lista, as saídas e o motivo
   * de não haver suplente. Ausente = os suplentes saem sem prazo e o aviso cai em "Sem suplente agora".
   */
  reservesView?: VacancyReservesView;
  reservesError: boolean;
  onRetryReserves: () => void;
  /** Erro no detalhe `/operations`: o selo sai do bloco da lista e aparece "Sem dado de presença agora". */
  operationsError: boolean;
  onRetryOperations: () => void;
  /** Linha "Pagamento:" — só para quem tem Financeiro (ausente = a linha não aparece). */
  payment?: ReactNode;
  onConfirm?: (candidacyId: string, nome: string) => void;
  confirming?: boolean;
  onPrestartConfirm?: (candidacyId: string, nome: string) => void;
  prestartConfirming?: boolean;
  /** "Desvincular da vaga" do Titular (o diálogo de confirmação é da página). */
  onUnlink?: (input: { candidacyId: string; providerName: string }) => void;
  /**
   * Status do serviço na lista de vagas (`raw.job?.status`): com IN_PROGRESS ou COMPLETED a API
   * recusa o desvínculo, mesmo sem início gravado (serviço concluído sem "Iniciar").
   */
  jobStatus?: string | null;
  /**
   * 03/12: a vaga para o "Desvincular suplente" de cada linha (tira da lista de suplentes pela
   * troca da lista, a rota do "Mudar suplentes"). Ausente = sem o botão.
   */
  reservesVacancyId?: string;
  vacancy?: CandidateVacancySummary;
  /**
   * Residual API-6: a vaga para o "Desfazer início automático" perto do selo "Em andamento". A
   * página só manda com a permissão JOBS (a da rota); ausente = o botão não aparece. O painel
   * ainda confere os fatos (`podeDesfazerInicioAutomatico`).
   */
  undoAutoStartVacancyId?: string;
  /** Link do mapa para repor a vaga (`/mapa?vaga=…&dia=…&repor=1`); ausente = sem o botão. */
  mapaHref?: string;
  /**
   * "Chamar agora" do suplente 1: a página abre o formulário "Chamar suplente" da seção Suplentes e
   * rola até ele. Ausente = o botão vira um link para a seção.
   */
  onCallNow?: () => void;
  /** Telefone do contratante, para o "WhatsApp do contratante" do aviso de falta de suplente. */
  contractorPhone?: string | null;
  /**
   * As regras dos suplentes e os botões "Mudar suplentes no lugar da empresa", "Chamar suplente" e
   * "Recolocar" (a seção Suplentes em modo `controls`). Saem logo abaixo dos lugares dos suplentes.
   */
  suplentesControls?: ReactNode;
  /** "Ver no histórico": a página troca para a aba Histórico. Ausente = o link vai à seção. */
  onVerHistorico?: () => void;
}

const LINK_SECAO = "#suplentes-da-vaga";

/** Bloco 5 "Quem vai trabalhar": Titular, Suplente 1, 2… (na ordem de chamada) e quem saiu da vaga. */
export function VacancyWhoWorksBlock(props: WhoWorksProps) {
  const { ctx, titular } = props;
  const [perfil, setPerfil] = useState<VacancyCandidacyItem | null>(null);

  const nomeTitular = titular?.providerName ?? ctx.operations?.principal?.name ?? ctx.nome ?? "Titular";
  const phone = titular?.providerPhone ?? ctx.operations?.principal?.phone ?? null;
  const p = titular?.provider;
  const semDado: OpsLine = { icon: "—", text: "Sem dado de presença agora", tone: "none" };
  const tentar = (
    <button
      type="button"
      onClick={props.onRetryOperations}
      className="inline-flex min-h-11 items-center text-xs font-semibold text-[#2563EB] underline underline-offset-2 sm:min-h-0"
    >
      Tentar de novo
    </button>
  );

  // O "Desfazer início automático" (as mesmas condições de quando ele aparece).
  const podeDesfazer =
    !!props.undoAutoStartVacancyId && !props.operationsError && podeDesfazerInicioAutomatico(ctx);
  // Serviço começado (inclusive pelo início automático), concluído ou com repasse: a API recusa o
  // desvínculo, e o botão fica apagado com o porquê.
  const motivoApagado = motivoSemDesvincular(props.jobStatus, ctx, { podeDesfazerInicio: podeDesfazer });

  const porCandidatura = new Map((props.candidacies ?? []).map((c) => [c.id, c]));
  const suplentes = [...(props.reserves ?? [])].sort((a, b) => a.position - b.position);
  const view = props.reservesView;
  const temTitular = !(ctx.semTitular && !titular);

  // O selo do titular. Com o `/operations` fora do ar o selo sai só do bloco da lista (ctx sem
  // `operations`), e "Chegou" só vale pela resposta do contratante.
  const prestart = titular?.prestartCheck ?? null;
  const selo = temTitular ? seloDoTitular(ctx, prestart) : null;
  const porTelefone = temTitular && titular ? confirmacoesPorTelefone(ctx, prestart) : null;

  const primeiroAguardando = suplentes.find((s) => s.status === "HELD") ?? null;
  const podeChamarAgora = view?.canCall === true && !view.openCall;
  const saidas = quemSaiuDaVaga(view, props.candidacies, titular?.id ?? null, ctx.now, ctx.tzShiftMinutes);
  const saiuDaLista = saidasDaLista(view);
  const listaCarregada = props.reserves !== undefined && !props.reservesError;
  const semSuplente = listaCarregada && suplentes.length === 0;
  // Três lugares fixos: Titular, Suplente 1 e Suplente 2 (mais um por suplente além do 2). O lugar
  // sem ninguém aparece como cartão vazio, dizendo o que o sistema está fazendo (`LugarVazio`).
  const lugares: Array<VacancyReserveItem | null> = Array.from(
    { length: Math.max(2, suplentes.length) },
    (_, i) => suplentes[i] ?? null,
  );
  const trilhaAprovacao = trilhaDeAprovacao(view?.history?.reserveChanges);

  return (
    <section
      data-testid="quem-vai-trabalhar"
      aria-labelledby="quem-vai-trabalhar-titulo"
      className="rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      <h3 id="quem-vai-trabalhar-titulo" className="text-xs font-semibold uppercase tracking-wide text-[#737373]">
        Quem vai trabalhar
      </h3>
      {listaCarregada && !props.candidaciesError && !props.candidaciesLoading ? (
        <p data-testid="contagem-da-vaga" className="mt-0.5 text-xs text-[#525252]">
          {contagemDaVaga(temTitular, suplentes.length)}
        </p>
      ) : null}

      {/* O erro e o esqueleto do titular ficam na linha do titular: os suplentes, o aviso e quem
          saiu da vaga aparecem mesmo assim (cada um tem a sua própria consulta). */}
      <ol className="mt-2 space-y-3" aria-label="Quem vai trabalhar, na ordem de chamada">
          <li>
            {props.candidaciesError ? (
              <div className="mt-2 text-xs text-red-800" role="alert">
          Não foi possível carregar quem vai trabalhar. Verifique a conexão e tente de novo.{" "}
          <button
            type="button"
            onClick={props.onRetryCandidacies}
            className="font-semibold text-[#2563EB] underline underline-offset-2"
          >
            Tentar de novo
          </button>
        </div>
            ) : props.candidaciesLoading && !titular ? (
              <div data-testid="titular-esqueleto" className="mt-2 flex animate-pulse gap-3" aria-busy="true">
          <div className="h-12 w-12 rounded-full bg-[#f0f0f0]" />
          <div className="flex-1 space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-3 rounded bg-[#f0f0f0]" />
            ))}
          </div>
        </div>
            ) : !temTitular ? (
              // Vaga reaberta com o serviço marcado (titular desvinculado depois do pagamento): nada de
              // selo, contato ou "Confirmar presença" de alguém que não existe (revisão ADM-2).
              <article data-testid="cartao-titular">
                <p className="flex items-start gap-1.5 text-sm font-semibold text-red-800">
                  <span aria-hidden className="w-4 shrink-0 text-center font-bold">
                    ⚠
                  </span>
                  Vaga sem titular
                </p>
                <p className="mt-0.5 pl-5 text-xs text-[#525252]">Ninguém está escolhido para este serviço agora.</p>
                {listaCarregada ? (
                  <p data-testid="status-lugar-vazio" className="mt-1 pl-5 text-xs font-medium text-[#404040]">
                    {statusSemTitular({ view, shift: ctx.tzShiftMinutes })}
                  </p>
                ) : null}
                <AvisosDoSuporte ctx={ctx} />
                {/* O pagamento de quem saiu continua visível para o Financeiro. */}
                {props.payment ? <LinhaPagamento ctx={ctx} payment={props.payment} /> : null}
              </article>
            ) : (
              <article data-testid="cartao-titular">
                <CabecaDaPessoa rotulo="Titular" chip={selo ? <PersonStateChip chip={selo} /> : null} />
                <div className="mt-1.5 flex min-w-0 items-start gap-3">
                  <CandidateAvatar name={nomeTitular} src={p?.profileImage ?? null} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-[#1d1d1b]">{nomeTitular}</p>
                    {p ? (
                      <>
                        <p className="text-xs text-[#525252]">{numerosDoFreelancer(p)}</p>
                        <p className="text-xs text-[#525252]">{casaDaVaga(p)}</p>
                      </>
                    ) : null}
                  </div>
                </div>

                {selo ? (
                  <p data-testid="detalhe-do-selo" className="mt-2 break-words text-xs text-[#404040]">
                    {selo.detalhe}
                    {selo.link ? (
                      <>
                        {" · "}
                        <Link href={selo.link.href} className="font-semibold underline underline-offset-2">
                          {selo.link.label}
                        </Link>
                      </>
                    ) : null}
                  </p>
                ) : null}

                {/* A ação do selo: nada que peça um toque fica dentro dos passos fechados. */}
                {porTelefone && (porTelefone.aceite || porTelefone.confirmacaoDoDia) && titular ? (
                  <div className="mt-2 grid gap-2 sm:flex sm:flex-wrap">
                    {porTelefone.aceite && props.onConfirm ? (
                      <button
                        type="button"
                        disabled={props.confirming}
                        onClick={() => props.onConfirm?.(titular.id, nomeTitular)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-9"
                      >
                        {props.confirming ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        ) : (
                          <CalendarCheck className="h-3.5 w-3.5" aria-hidden />
                        )}
                        Confirmar presença por ele
                      </button>
                    ) : null}
                    {porTelefone.confirmacaoDoDia && props.onPrestartConfirm ? (
                      <button
                        type="button"
                        disabled={props.prestartConfirming}
                        onClick={() => props.onPrestartConfirm?.(titular.id, nomeTitular)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-9"
                      >
                        {props.prestartConfirming ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        ) : (
                          <PhoneCall className="h-3.5 w-3.5" aria-hidden />
                        )}
                        Confirmar por telefone
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {podeDesfazer && props.undoAutoStartVacancyId ? (
                  <div className="mt-2">
                    <UndoAutoStartAction vacancyId={props.undoAutoStartVacancyId} ctx={ctx} />
                  </div>
                ) : null}

                {props.operationsError ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#525252]">
                    <span>
                      <span aria-hidden className="mr-1 font-bold">
                        —
                      </span>
                      Sem dado de presença agora
                    </span>
                    {tentar}
                  </p>
                ) : null}

                <AvisosDoSuporte ctx={ctx} />

                {props.payment ? <LinhaPagamento ctx={ctx} payment={props.payment} /> : null}

                <Contatos
                  nome={nomeTitular}
                  phone={phone}
                  onPerfil={titular?.provider ? () => setPerfil(titular) : undefined}
                />
                {titular && props.onUnlink ? (
                  <div className="mt-2">
                    <DesvincularBotao
                      nome={nomeTitular}
                      motivoApagado={motivoApagado}
                      onClick={() => props.onUnlink?.({ candidacyId: titular.id, providerName: nomeTitular })}
                    />
                  </div>
                ) : null}

                {/* Só texto aqui dentro: os botões e os avisos estão acima. */}
                <details data-testid="passos-do-titular" className="group mt-2 rounded-md border border-[#f0f0f0]">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 text-xs font-semibold text-[#1d1d1b] [&::-webkit-details-marker]:hidden">
                    <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
                      ▸
                    </span>
                    <span className="group-open:hidden">Ver os 5 passos de {primeiroNomeDe(nomeTitular)}</span>
                    <span className="hidden group-open:inline">Esconder os passos</span>
                  </summary>
                  <ol className="space-y-1.5 px-2 pb-2" aria-label={`Passos de ${nomeTitular}`}>
                    <Linha line={passoConfirmou(ctx.confirmedAt, ctx.now, ctx.tzShiftMinutes)} />
                    <li className="text-xs">
                      {titular?.prestartCheck ? (
                        <PrestartCheckStatus check={titular.prestartCheck} />
                      ) : (
                        <span className="flex items-start gap-1.5 text-[#525252]">
                          <span aria-hidden className="w-4 shrink-0 text-center font-bold">
                            ○
                          </span>
                          Confirmação do dia: ainda não perguntada
                        </span>
                      )}
                    </li>
                    {props.operationsError ? <Linha line={semDado} /> : <Linha line={passoChegada(ctx)} />}
                    <Linha line={passoInicio(ctx)} />
                    {props.operationsError ? <Linha line={semDado} /> : <Linha line={passoCompareceu(ctx)} />}
                  </ol>
                </details>
              </article>
            )}
          </li>

          {props.reservesError ? (
            <li role="alert" className="text-xs text-red-800">
              Não foi possível carregar os suplentes. Verifique a conexão.{" "}
              <button
                type="button"
                onClick={props.onRetryReserves}
                className="inline-flex min-h-11 items-center font-semibold text-[#2563EB] underline underline-offset-2 sm:min-h-0"
              >
                Tentar de novo
              </button>
            </li>
          ) : props.reserves === undefined ? (
            <li aria-busy="true" className="space-y-2">
              <div className="h-14 animate-pulse rounded bg-[#f0f0f0]" />
              <div className="h-14 animate-pulse rounded bg-[#f0f0f0]" />
            </li>
          ) : (
            lugares.map((s, indice) => {
              if (!s) {
                return (
                  <LugarVazio
                    key={`vazio-${indice}`}
                    indice={indice}
                    status={statusDoLugarVazio({ view, now: ctx.now, shift: ctx.tzShiftMinutes })}
                    aviso={
                      semSuplente && indice === 0 ? (
                        <AvisoSemSuplente
                          aviso={motivoSemSuplente({ view, seloTitular: selo, nomeTitular, now: ctx.now, shift: ctx.tzShiftMinutes })}
                          mapaHref={props.mapaHref}
                          contractorPhone={props.contractorPhone ?? null}
                        />
                      ) : null
                    }
                  />
                );
              }
              const c = porCandidatura.get(s.candidacyId);
              const nome = c?.providerName ?? s.name ?? "Suplente";
              const chip = seloDoSuplente(s, { openCall: view?.openCall ?? null, holdUntil: view?.holdUntil ?? null, shift: ctx.tzShiftMinutes });
              const chamarAgora = primeiroAguardando?.reserveId === s.reserveId && podeChamarAgora;
              return (
                <li key={s.reserveId ?? s.candidacyId}>
                  <article data-testid="linha-suplente" className="border-t border-[#f0f0f0] pt-3 text-xs">
                    <CabecaDaPessoa rotulo={`Suplente ${s.position}`} chip={<PersonStateChip chip={chip} />} />
                    <p className="mt-1.5 break-words text-sm font-semibold text-[#1d1d1b]">{nome}</p>
                    {c?.provider ? (
                      <p className="text-[#525252]">
                        {[numerosDoFreelancer({ ...c.provider, reputationScore: null, tierLabel: null }), casaDaVaga(c.provider)].join(" · ")}
                      </p>
                    ) : null}
                    <p data-testid="detalhe-do-selo" className="mt-1 text-[#404040]">
                      {chip.detalhe}
                    </p>
                    <p data-testid="selo-da-lista" className="mt-0.5 text-[#737373]">
                      {seloDaLinha(s, view?.approvalRequests !== undefined, trilhaAprovacao)}
                    </p>
                    <Contatos
                      nome={nome}
                      phone={c?.providerPhone ?? null}
                      onPerfil={c?.provider ? () => setPerfil(c) : undefined}
                    >
                      {chamarAgora ? (
                        props.onCallNow ? (
                          <button
                            type="button"
                            onClick={props.onCallNow}
                            aria-label={`Chamar ${nome}, suplente ${s.position}, agora`}
                            className={`${BTN_GRADE} border-amber-300 text-amber-900 hover:bg-amber-50`}
                          >
                            <PhoneCall className="h-3.5 w-3.5" aria-hidden />
                            Chamar agora
                          </button>
                        ) : (
                          <a
                            href={LINK_SECAO}
                            aria-label={`Chamar ${nome}, suplente ${s.position}, agora`}
                            className={`${BTN_GRADE} border-amber-300 text-amber-900 hover:bg-amber-50`}
                          >
                            <PhoneCall className="h-3.5 w-3.5" aria-hidden />
                            Chamar agora
                          </a>
                        )
                      ) : null}
                    </Contatos>
                    {chip.kind === "SUPLENTE_CHAMADO" && props.reservesVacancyId && view?.openCall?.callId ? (
                      <div className="mt-2">
                        <CancelReserveCallButton
                          vacancyId={props.reservesVacancyId}
                          callId={view.openCall.callId}
                          titularNome={temTitular ? primeiroNomeDe(nomeTitular) : null}
                        />
                      </div>
                    ) : null}
                    {props.reservesVacancyId ? (
                      <RemoveReserveAction
                        vacancyId={props.reservesVacancyId}
                        candidacyId={s.candidacyId}
                        nome={nome}
                      />
                    ) : null}
                  </article>
                </li>
              );
            })
          )}

          {props.suplentesControls ? <li>{props.suplentesControls}</li> : null}

          {saidas.map((x) => {
            const c = porCandidatura.get(x.candidacyId);
            return (
              <li key={`saiu-${x.candidacyId}`}>
                <article data-testid="linha-saiu" className="border-t border-[#f0f0f0] pt-3 text-xs">
                  <CabecaDaPessoa rotulo="Saiu da vaga" chip={<PersonStateChip chip={x.chip} />} />
                  <p className="mt-1.5 break-words text-sm font-semibold text-[#1d1d1b]">{x.nome}</p>
                  <p className="mt-1 text-[#404040]">{x.chip.detalhe}</p>
                  {c?.providerPhone ? <Contatos nome={x.nome} phone={c.providerPhone} /> : null}
                </article>
              </li>
            );
          })}
      </ol>

      {listaCarregada && saiuDaLista > 0 ? (
        <p data-testid="saidas-da-lista" className="mt-2 text-xs text-[#525252]">
          {frasePessoasSairam(saiuDaLista)} ·{" "}
          {props.onVerHistorico ? (
            <button
              type="button"
              onClick={props.onVerHistorico}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2 sm:min-h-0"
            >
              Ver no histórico
            </button>
          ) : (
            <a href={LINK_SECAO} className="font-semibold underline underline-offset-2">
              Ver no histórico
            </a>
          )}
        </p>
      ) : null}

      <CandidateProfileDialog candidacy={perfil} vacancy={props.vacancy} onClose={() => setPerfil(null)} />
    </section>
  );
}

/**
 * Lugar sem ninguém ("Suplente 2 — vazio"): o cartão diz o que o sistema está fazendo para
 * preencher (ou por que não está), só com o que a API já manda.
 */
function LugarVazio({ indice, status, aviso }: { indice: number; status: string; aviso: ReactNode }) {
  return (
    <li>
      <article data-testid="lugar-vazio" className="border-t border-dashed border-[#d4d4d4] pt-3 text-xs">
        <CabecaDaPessoa
          rotulo={`Suplente ${indice + 1}`}
          chip={
            <span className="inline-flex min-h-6 items-center rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-2 text-[11px] font-semibold text-[#525252]">
              Vazio
            </span>
          }
        />
        <p className="mt-1.5 text-sm font-semibold text-[#737373]">{`Suplente ${indice + 1} — vazio`}</p>
        <p data-testid="status-lugar-vazio" className="mt-1 break-words text-[#404040]">
          {status}
        </p>
        {aviso ? <div className="mt-2">{aviso}</div> : null}
      </article>
    </li>
  );
}

function primeiroNomeDe(nome: string): string {
  return nome.trim().split(/\s+/)[0] || nome;
}

const AVISO_CLASS: Record<string, string> = {
  bad: "border-red-200 bg-red-50 text-red-900",
  wait: "border-amber-200 bg-amber-50 text-amber-900",
  none: "border-[#e5e5e5] bg-[#f7f7f7] text-[#404040]",
};

/** "Sem suplente": o aviso por causa (desenho §2.5), com as ações que cabem em cada caso. */
function AvisoSemSuplente({
  aviso,
  mapaHref,
  contractorPhone,
}: {
  aviso: ReturnType<typeof motivoSemSuplente>;
  mapaHref?: string;
  contractorPhone: string | null;
}) {
  const acao = (a: AcaoSemSuplente): ReactNode => {
    switch (a) {
      case "MAPA":
        return mapaHref ? (
          <a key={a} href={mapaHref} className={BTN_GRADE}>
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {aviso.kind === "SEM_SUPLENTE_SEM_CANDIDATOS" ? "Achar freelancers no mapa" : "Achar substituto no mapa"}
          </a>
        ) : null;
      case "WHATSAPP_EMPRESA":
        return contractorPhone ? (
          <a
            key={a}
            href={whatsappHref(contractorPhone)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${BTN_GRADE} border-green-200 text-green-800 hover:bg-green-50`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            WhatsApp do contratante
          </a>
        ) : null;
      case "RECOLOCAR":
        return (
          <a key={a} href={LINK_SECAO} className={BTN_GRADE}>
            Recolocar como suplente
          </a>
        );
      case "ESCOLHER":
        return (
          <a key={a} href={LINK_SECAO} className={BTN_GRADE}>
            Escolher suplentes no lugar da empresa
          </a>
        );
      case "VER_SECAO":
        return (
          <a key={a} href={LINK_SECAO} className="inline-flex min-h-11 items-center text-xs font-semibold underline underline-offset-2 sm:min-h-0">
            Ver a seção Suplentes
          </a>
        );
    }
  };
  const botoes = aviso.acoes.map(acao).filter(Boolean);
  return (
    <div
      data-testid="aviso-sem-suplente"
      data-kind={aviso.kind}
      className={`rounded-md border p-2.5 text-xs ${AVISO_CLASS[aviso.tone] ?? AVISO_CLASS.none}`}
    >
      <p className="break-words font-medium">
        {aviso.icone ? (
          <span aria-hidden className="mr-1.5 font-bold">
            {aviso.icone}
          </span>
        ) : null}
        {aviso.texto}
      </p>
      {aviso.acoes.includes("ESCOLHER") ? (
        <p className="mt-1 opacity-90">Só a pedido da empresa. Fica registrado que foi o suporte.</p>
      ) : null}
      {botoes.length > 0 ? <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{botoes}</div> : null}
    </div>
  );
}
