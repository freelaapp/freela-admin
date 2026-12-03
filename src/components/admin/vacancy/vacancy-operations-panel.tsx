"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarCheck, ListOrdered, Loader2, MessageCircle, Phone, UserMinus, UserRound } from "lucide-react";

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
  situacaoDoSuplente,
  type OpsContext,
  type OpsLine,
  type OpsTone,
} from "@/modules/admin/application/vacancy-operations-presentation";
import type { VacancyCandidacyItem, VacancyReserveItem } from "@/modules/admin/infrastructure/admin-api";
import { CandidateAvatar } from "./candidate-summary";
import { CandidateProfileDialog, type CandidateVacancySummary } from "./candidate-profile-dialog";
import { PrestartCheckStatus } from "./prestart-check-status";
import { RemoveReserveAction } from "./remove-reserve-action";
import { UndoAutoStartAction } from "./undo-auto-start-action";

/**
 * Modo operacional do detalhe da vaga (lote da reunião de 30/11; telas.md a.2, a.5, a.6 e a.7).
 * Dois blocos: "Agora" (uma frase com a situação, o relógio e quem deve a próxima resposta) e
 * "Quem vai trabalhar" (Titular com os 5 passos e os contatos; Suplente 1 e 2 compactos).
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

function Contatos({
  nome,
  phone,
  onPerfil,
}: {
  nome: string;
  phone: string | null;
  onPerfil?: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {phone ? (
        <>
          <a
            href={whatsappHref(phone)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Abrir o WhatsApp de ${nome}`}
            className={`${BTN} border-green-200 text-green-800 hover:bg-green-50`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            WhatsApp
          </a>
          <a href={`tel:${phone}`} aria-label={`Ligar para ${nome}`} className={BTN}>
            <Phone className="h-3.5 w-3.5" aria-hidden />
            Ligar
          </a>
        </>
      ) : (
        <span className="self-center text-xs text-[#a3a3a3]">Sem telefone no cadastro</span>
      )}
      {onPerfil ? (
        <button type="button" onClick={onPerfil} className={BTN}>
          <UserRound className="h-3.5 w-3.5" aria-hidden />
          Ver perfil
        </button>
      ) : null}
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
  reservesError: boolean;
  onRetryReserves: () => void;
  /** Erro no detalhe `/operations`: os passos 3 e 5 dizem "Sem dado de presença agora". */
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
   * A seção Suplentes tem agora o "Mudar suplentes no lugar da empresa" (lista valendo, sem
   * chamada aberta). Com ele, o atalho abaixo dos suplentes diz "Trocar suplente".
   */
  canChangeReserves?: boolean;
  /**
   * 03/12: a vaga para o "Desvincular suplente" de cada linha (tira da lista de suplentes pela
   * troca da lista, a rota do "Mudar suplentes"). Ausente = sem o botão.
   */
  reservesVacancyId?: string;
  vacancy?: CandidateVacancySummary;
  /**
   * Residual API-6: a vaga para o "Desfazer início automático" no passo "Iniciou". A página só
   * manda com a permissão JOBS (a da rota); ausente = o botão não aparece. O painel ainda confere
   * os fatos (`podeDesfazerInicioAutomatico`).
   */
  undoAutoStartVacancyId?: string;
}

/** Bloco 5 "Quem vai trabalhar": Titular (5 passos e contatos) e Suplente 1 e 2. */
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
      className="text-xs font-semibold text-[#2563EB] underline underline-offset-2"
    >
      Tentar de novo
    </button>
  );

  // O "Desfazer início automático" do passo "Iniciou" (as mesmas condições de quando ele aparece).
  const podeDesfazer =
    !!props.undoAutoStartVacancyId && !props.operationsError && podeDesfazerInicioAutomatico(ctx);
  // Serviço começado (inclusive pelo início automático), concluído ou com repasse: a API recusa o
  // desvínculo, e o botão fica apagado com o porquê.
  const motivoApagado = motivoSemDesvincular(props.jobStatus, ctx, { podeDesfazerInicio: podeDesfazer });

  const porCandidatura = new Map((props.candidacies ?? []).map((c) => [c.id, c]));
  const suplentes = [...(props.reserves ?? [])].sort((a, b) => a.position - b.position);

  return (
    <section
      data-testid="quem-vai-trabalhar"
      aria-labelledby="quem-vai-trabalhar-titulo"
      className="rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      <h3 id="quem-vai-trabalhar-titulo" className="text-xs font-semibold uppercase tracking-wide text-[#737373]">
        Quem vai trabalhar
      </h3>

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
      ) : ctx.semTitular && !titular ? (
        // Vaga reaberta com o serviço marcado (titular desvinculado depois do pagamento): nada de
        // passos, contato ou "Confirmar presença" de alguém que não existe (revisão ADM-2).
        <article data-testid="cartao-titular" className="mt-2">
          <p className="flex items-start gap-1.5 text-sm font-semibold text-red-800">
            <span aria-hidden className="w-4 shrink-0 text-center font-bold">
              ⚠
            </span>
            Vaga sem titular
          </p>
          <p className="mt-0.5 pl-5 text-xs text-[#525252]">Ninguém está escolhido para este serviço agora.</p>
          <AvisosDoSuporte ctx={ctx} />
          {/* O pagamento de quem saiu continua visível para o Financeiro (ele saiu do bloco fechado). */}
          {props.payment ? <LinhaPagamento ctx={ctx} payment={props.payment} /> : null}
        </article>
      ) : (
        <article data-testid="cartao-titular" className="mt-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#737373]">Titular</p>
          {/* No computador o "Desvincular" fica ao lado do nome; no celular desce para a linha de baixo. */}
          <div className="mt-1 flex flex-wrap items-start gap-3">
            <div className="flex min-w-0 flex-[1_1_14rem] items-start gap-3">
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
            {titular && props.onUnlink ? (
              <DesvincularBotao
                nome={nomeTitular}
                motivoApagado={motivoApagado}
                onClick={() => props.onUnlink?.({ candidacyId: titular.id, providerName: nomeTitular })}
              />
            ) : null}
          </div>

          <ol className="mt-2 space-y-1.5" aria-label={`Passos de ${nomeTitular}`}>
            <Linha line={passoConfirmou(ctx.confirmedAt, ctx.now)}>
              {!ctx.confirmedAt && titular && props.onConfirm ? (
                <button
                  type="button"
                  disabled={props.confirming}
                  onClick={() => props.onConfirm?.(titular.id, nomeTitular)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 sm:min-h-8"
                >
                  {props.confirming ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  ) : (
                    <CalendarCheck className="h-3 w-3" aria-hidden />
                  )}
                  Confirmar presença por ele
                </button>
              ) : null}
            </Linha>
            <li className="text-xs">
              {titular?.prestartCheck ? (
                <PrestartCheckStatus
                  check={titular.prestartCheck}
                  confirming={props.prestartConfirming}
                  onConfirm={
                    props.onPrestartConfirm
                      ? () => props.onPrestartConfirm?.(titular.id, nomeTitular)
                      : undefined
                  }
                />
              ) : (
                <span className="flex items-start gap-1.5 text-[#525252]">
                  <span aria-hidden className="w-4 shrink-0 text-center font-bold">
                    ○
                  </span>
                  Confirmação do dia: ainda não perguntada
                </span>
              )}
            </li>
            {props.operationsError ? <Linha line={semDado}>{tentar}</Linha> : <Linha line={passoChegada(ctx)} />}
            <Linha line={passoInicio(ctx)}>
              {podeDesfazer && props.undoAutoStartVacancyId ? (
                <UndoAutoStartAction vacancyId={props.undoAutoStartVacancyId} ctx={ctx} />
              ) : null}
            </Linha>
            {props.operationsError ? <Linha line={semDado}>{tentar}</Linha> : <Linha line={passoCompareceu(ctx)} />}
          </ol>

          <AvisosDoSuporte ctx={ctx} />

          {props.payment ? <LinhaPagamento ctx={ctx} payment={props.payment} /> : null}

          <Contatos nome={nomeTitular} phone={phone} onPerfil={titular?.provider ? () => setPerfil(titular) : undefined} />
        </article>
      )}

      <div className="mt-3 space-y-2 border-t border-[#f0f0f0] pt-2">
        {props.reservesError ? (
          <p className="text-xs text-red-800" role="alert">
            Não foi possível carregar os suplentes.{" "}
            <button
              type="button"
              onClick={props.onRetryReserves}
              className="font-semibold text-[#2563EB] underline underline-offset-2"
            >
              Tentar de novo
            </button>
          </p>
        ) : props.reserves === undefined ? (
          <div className="h-10 animate-pulse rounded bg-[#f0f0f0]" aria-busy="true" />
        ) : suplentes.length === 0 ? (
          <p className="text-xs text-[#737373]">
            Sem suplente. A empresa não escolheu suplentes.{" "}
            <a href="#suplentes-da-vaga" className="font-semibold underline underline-offset-2">
              Ver a seção Suplentes
            </a>
          </p>
        ) : (
          suplentes.map((s) => {
            const c = porCandidatura.get(s.candidacyId);
            const nome = c?.providerName ?? s.name ?? "Suplente";
            return (
              <article key={s.reserveId ?? s.candidacyId} data-testid="linha-suplente" className="text-xs">
                <p className="font-semibold text-[#1d1d1b]">
                  <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wide text-[#737373]">
                    Suplente {s.position}
                  </span>
                  {nome}
                  {c?.provider ? (
                    <span className="ml-1.5 font-normal text-[#525252]">
                      {numerosDoFreelancer({ ...c.provider, reputationScore: null, tierLabel: null })}
                    </span>
                  ) : null}
                </p>
                <p className="text-[#525252]">
                  {[c?.provider ? casaDaVaga(c.provider) : null, situacaoDoSuplente(s.status)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <Contatos
                  nome={nome}
                  phone={c?.providerPhone ?? null}
                  onPerfil={c?.provider ? () => setPerfil(c) : undefined}
                />
                {props.reservesVacancyId ? (
                  <RemoveReserveAction
                    vacancyId={props.reservesVacancyId}
                    candidacyId={s.candidacyId}
                    nome={nome}
                  />
                ) : null}
              </article>
            );
          })
        )}
        {/* Suplente sai pela TROCA DA LISTA ("Desvincular suplente" na linha), nunca pela rota de
            desvincular a candidatura (revisão de 02/12: ela não tira ninguém da lista na hora).
            Trocar ou pôr outro continua na seção Suplentes. */}
        {!props.reservesError && suplentes.length > 0 ? (
          <div data-testid="atalho-suplentes" className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
            <a href="#suplentes-da-vaga" className={BTN}>
              <ListOrdered className="h-3.5 w-3.5" aria-hidden />
              {props.canChangeReserves ? "Trocar suplente" : "Ver a seção Suplentes"}
            </a>
            {props.canChangeReserves ? (
              <span className="text-xs text-[#525252]">
                Para trocar ou pôr outro, na seção Suplentes use &quot;Mudar suplentes no lugar da
                empresa&quot;.
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <CandidateProfileDialog candidacy={perfil} vacancy={props.vacancy} onClose={() => setPerfil(null)} />
    </section>
  );
}
