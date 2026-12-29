"use client";

import { VacancyClockNote } from "@/lib/vacancy-clock-context";
import Link from "next/link";
import {
  AlertTriangle,
  CircleArrowUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Phone,
  PhoneCall,
  ShieldCheck,
  ShieldX,
  UserCheck,
  UserRoundCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";
import {
  ATTENDANCE_DISPUTE_CLOSE_HINT,
  actionLabel,
  attendanceReviewHref,
  contactsLabel,
  escalatedLabel,
  isActive,
  isOpenAttendanceDispute,
  isOpenNotArrivedReview,
  newsClock,
  prestartNoReplyView,
  reasonLabel,
  reserveApprovalSummary,
  statusLabel,
  whenLabel,
} from "@/modules/admin/application/support-queue-presentation";
import { absenceAlreadyConfirmed, notArrivedCallTarget } from "@/modules/admin/application/not-arrived-review-presentation";
import { NotArrivedReviewSection } from "./not-arrived-review-section";

export type SupportCaseDialog =
  | "messages"
  | "contact"
  | "close"
  | "tools"
  | "approve"
  /** Item 4 (01/12): a confirmação de "Falta confirmada" / "Não foi falta". */
  | "not-arrived-confirm"
  | "not-arrived-dismiss"
  /** 17/12: a confirmação de "Manter o freelancer" (confirmação do dia sem resposta). */
  | "prestart-keep";

/**
 * Um caso da fila (designer, lote 2 §5.3): quando, motivo (texto + ícone, nunca só cor), vaga e
 * empresa, o relógio da notícia, os contatos e as ações. Caso fechado: como terminou.
 */
export function SupportCaseCard({
  item,
  now,
  cutoffLabel,
  myAdminId,
  assuming,
  onAssume,
  onOpenDialog,
}: {
  item: SupportCaseItem;
  now: Date;
  cutoffLabel: string;
  myAdminId: string | null;
  assuming: boolean;
  onAssume: () => void;
  onOpenDialog: (dialog: SupportCaseDialog) => void;
}) {
  const active = isActive(item);
  const clock = active ? newsClock(item.newsDueAt, now, item.tzShiftMinutes) : null;
  const place = [item.vacancy.companyName, item.vacancy.neighborhood]
    .filter(Boolean)
    .join(" · ");
  const status = statusLabel(item, myAdminId);
  const approvalSummary = reserveApprovalSummary(item, now);
  // F2: só com o pedido vivo no cartão (a API manda `reserveApproval`); sem ele, o cartão é o de sempre.
  const canApproveOnBehalf =
    active && item.reason === "RESERVE_APPROVAL" && !!item.reserveApproval;
  // Presença R5/R6 (lote de 30/11): a contestação decide-se na Verificação de serviços e fecha
  // sozinha depois da decisão — a API recusa o "Fechar caso" à mão.
  const openDispute = isOpenAttendanceDispute(item);
  // Item 4 (01/12): o "Não chegou" a conferir decide-se no próprio cartão; a API recusa o "Fechar
  // caso" comum, e as ferramentas de resgate não servem (o resgate da vaga é outro caso).
  const notArrived = item.reason === "NOT_ARRIVED_REVIEW";
  const openNotArrived = isOpenNotArrivedReview(item);
  const canDecideNotArrived = openNotArrived && item.notArrivedReview?.canDecide === true;
  const callFreelancer = openNotArrived ? notArrivedCallTarget(item) : null;
  const rescueTools = !openDispute && !openNotArrived;
  // 17/12: a confirmação do dia sem resposta. O titular continua na vaga: as mensagens prontas
  // ("estou procurando alguém") não servem; "Ações da vaga" fica (é onde se chama o suplente).
  const prestart = prestartNoReplyView(item, now);
  const readyMessages = rescueTools && !prestart;
  const escalated = escalatedLabel(item, now);

  return (
    <article
      aria-label={`${item.vacancy.title} · ${reasonLabel(item, cutoffLabel)}`}
      className="rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-semibold tabular-nums text-[#1d1d1b]">
          {whenLabel(item, now)}
          {item.tzShiftMinutes ? (
            <>
              {" "}
              <VacancyClockNote tzShiftMinutes={item.tzShiftMinutes} className="text-[11px] font-normal text-[#737373]" />
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-[#fff4dd] px-2 py-0.5 text-xs font-semibold text-[#8a5a00]">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {reasonLabel(item, cutoffLabel)}
          </span>
          <span className="rounded bg-[#f7f7f7] px-2 py-0.5 text-xs font-semibold text-[#1d1d1b]">
            {absenceAlreadyConfirmed(item) === "closed" ? "Falta já confirmada" : status}
          </span>
        </div>
      </div>

      <p className="mt-1 truncate text-sm text-[#1d1d1b]">
        {item.vacancy.title}
        {place ? ` · ${place}` : ""}
      </p>

      {active && !absenceAlreadyConfirmed(item) && (
        <p className="mt-0.5 text-xs text-[#737373]">
          Ação sugerida: {actionLabel(item.reason)}
        </p>
      )}

      {approvalSummary && (
        <p className="mt-1 text-xs text-[#1d1d1b]">{approvalSummary}</p>
      )}

      {escalated && (
        <p
          data-testid="caso-escalado"
          className="mt-1 inline-flex items-start gap-1 rounded bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800"
        >
          <CircleArrowUp className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {escalated}
        </p>
      )}

      {openDispute && (
        <p className="mt-1 text-xs text-[#737373]">{ATTENDANCE_DISPUTE_CLOSE_HINT}</p>
      )}

      {notArrived && <NotArrivedReviewSection item={item} now={now} />}

      {prestart && (
        <p data-testid="confirmacao-dia-resumo" className="mt-1 text-xs text-[#1d1d1b]">
          {prestart.summary}
        </p>
      )}

      {clock && (
        <p
          role={clock.late ? "alert" : undefined}
          className={`mt-1 inline-flex items-center gap-1 text-xs font-medium ${clock.late ? "text-red-600" : "text-[#1d1d1b]"}`}
        >
          {clock.late ? (
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {clock.text}
        </p>
      )}

      <p className="mt-1 text-xs text-[#737373]">
        {contactsLabel(item.contactsCount)}
      </p>

      {!active && !(notArrived && item.notArrivedReview) && (
        <p className="mt-1 text-xs text-[#737373]">
          {item.closedBy?.kind === "SYSTEM"
            ? "Fechado pelo sistema."
            : `Fechado por ${item.closedBy?.name ?? "alguém do suporte"}.`}
          {item.closeNote ? ` Motivo: ${item.closeNote}` : ""}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {item.status === "OPEN" && (
          <Button size="sm" onClick={onAssume} disabled={assuming}>
            {assuming ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Assumir
          </Button>
        )}
        {canDecideNotArrived && (
          <>
            <Button size="sm" variant="destructive" onClick={() => onOpenDialog("not-arrived-confirm")}>
              <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
              Falta confirmada
            </Button>
            <Button size="sm" variant="outline" onClick={() => onOpenDialog("not-arrived-dismiss")}>
              <UserRoundCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Não foi falta
            </Button>
          </>
        )}
        {prestart?.canKeep && (
          <Button size="sm" onClick={() => onOpenDialog("prestart-keep")}>
            <UserRoundCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Manter o freelancer
          </Button>
        )}
        {prestart?.call && (
          <Button size="sm" variant="outline" asChild>
            <a href={`tel:${prestart.call.phone}`}>
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              {prestart.call.label}
            </a>
          </Button>
        )}
        {callFreelancer && (
          <Button size="sm" variant="outline" asChild>
            <a href={`tel:${callFreelancer.phone}`}>
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              {callFreelancer.label}
            </a>
          </Button>
        )}
        {openDispute && (
          <Button size="sm" asChild>
            <Link href={attendanceReviewHref(item)}>
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Decidir em Verificação de serviços
            </Link>
          </Button>
        )}
        <Button size="sm" variant="outline" asChild>
          <Link href={`/jobs?vaga=${item.vacancyId}`}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir a vaga
          </Link>
        </Button>
        {active && item.contractor.phone && (
          <Button size="sm" variant="outline" asChild>
            <a href={`tel:${item.contractor.phone}`}>
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Ligar para a empresa
            </a>
          </Button>
        )}
        {canApproveOnBehalf && (
          <Button size="sm" onClick={() => onOpenDialog("approve")}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Aprovar em nome da empresa
          </Button>
        )}
        {active && (
          <>
            {/* As mensagens prontas e as ações da vaga são de resgate ("estou procurando
                alguém"): não servem para a contestação de presença nem para conferir a falta
                do "Não chegou". */}
            {rescueTools && (
              <>
                {readyMessages && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onOpenDialog("messages")}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                    Mensagens prontas
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenDialog("tools")}
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  Ações da vaga
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenDialog("contact")}
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              Registrar contato
            </Button>
            {rescueTools && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenDialog("close")}
              >
                Fechar caso
              </Button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
