"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { formatInstantDateTime } from "@/lib/date.utils";
import {
  useApproveMonthlyGoal,
  useMonthlyGoalRequests,
  useRefuseMonthlyGoal,
} from "@/modules/admin/application/use-admin-monthly-goal";
import {
  MONTHLY_GOAL_STATUSES,
  type MonthlyGoalRequestItem,
  type MonthlyGoalStatus,
} from "@/modules/admin/infrastructure/monthly-goal-api";
import {
  MONTHLY_GOAL_STATUS_LABEL,
  MONTHLY_GOAL_STATUS_TONE,
  approveAvailability,
  approveOutcomeMessage,
  blockRangeLabel,
  concentrationSignal,
  formatBrl,
  formatCompetenceMonth,
  monthlyGoalErrorMessage,
  recentCompetenceMonths,
  refuseAvailability,
  statusDetail,
} from "@/modules/admin/application/monthly-goal-presentation";
import { ApproveDialog, RefuseDialog } from "./_components/monthly-goal-dialogs";

const PAGE_SIZE = 25;

function RequestCard({
  item,
  enabled,
  onApprove,
  onRefuse,
}: {
  item: MonthlyGoalRequestItem;
  enabled: boolean;
  onApprove: () => void;
  onRefuse: () => void;
}) {
  const approve = approveAvailability(item, enabled);
  const refuse = refuseAvailability(item);
  const signal = concentrationSignal(item);
  const detail = statusDetail(item, formatInstantDateTime);
  const decidable = item.status === "PENDING" || item.status === "FAILED";
  const contact = [item.freelancer.phone, item.freelancer.email].filter(Boolean).join(" · ");

  return (
    <li
      data-testid="monthly-goal-request"
      className="flex flex-col gap-3 rounded-xl border border-[#e5e5e5] bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#1d1d1b]">{item.freelancer.name ?? "Freelancer sem nome"}</p>
          {contact && <p className="truncate text-xs text-[#737373]">{contact}</p>}
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${MONTHLY_GOAL_STATUS_TONE[item.status]}`}
        >
          {MONTHLY_GOAL_STATUS_LABEL[item.status]}
        </span>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xl font-bold text-[#1d1d1b]">{formatBrl(item.amountInCents)}</span>
        <span className="text-sm text-[#525252]">
          {formatCompetenceMonth(item.competenceMonth)} · {blockRangeLabel(item)}
        </span>
      </div>

      <div className="space-y-1 text-xs text-[#525252]">
        <p>
          Hoje contam {item.current.countedServices} serviços (eram {item.countedServicesAtCreation} quando o pedido
          nasceu, em {formatInstantDateTime(item.createdAt)}).
        </p>
        <p className={signal.level === "alta" ? "font-medium text-[#8a5a00]" : undefined}>
          {signal.level === "alta" && <AlertTriangle aria-hidden className="mr-1 inline h-3.5 w-3.5" />}
          {signal.text}
        </p>
        {item.pixKeyMasked && <p>Chave Pix usada: {item.pixKeyMasked}</p>}
        {detail && <p>{detail}</p>}
      </div>

      {decidable && !item.current.stillEarned && (
        <p role="note" data-testid="not-earned" className="rounded-md bg-[#fff7e6] px-3 py-2 text-xs text-[#8a5a00]">
          {approve.reason}
        </p>
      )}

      {decidable && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="w-full sm:w-auto" onClick={onApprove} disabled={!approve.allowed}>
            Aprovar e pagar
          </Button>
          <Button variant="outline" className="w-full sm:w-auto" onClick={onRefuse} disabled={!refuse.allowed}>
            Recusar
          </Button>
        </div>
      )}
    </li>
  );
}

export default function BonusDoMesPage() {
  const { allowed, isChecking } = useAreaGuard("REFERRALS");
  const months = useMemo(() => recentCompetenceMonths(new Date(), 6), []);
  const [month, setMonth] = useState<string>(months[0]);
  const [status, setStatus] = useState<MonthlyGoalStatus | "">("PENDING");
  const [page, setPage] = useState(1);
  const [approving, setApproving] = useState<MonthlyGoalRequestItem | null>(null);
  const [refusing, setRefusing] = useState<MonthlyGoalRequestItem | null>(null);

  const query = useMonthlyGoalRequests({
    month: month || undefined,
    status: status || undefined,
    page,
    pageSize: PAGE_SIZE,
  }, { enabled: allowed && !isChecking });
  const approveMutation = useApproveMonthlyGoal();
  const refuseMutation = useRefuseMonthlyGoal();

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const data = query.data;
  const scope = month ? formatCompetenceMonth(month) : "todos os meses";
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const approve = async (item: MonthlyGoalRequestItem) => {
    const result = await approveMutation.mutateAsync(item.id);
    const message = approveOutcomeMessage(result.outcome, item.amountInCents);
    if (message.tone === "success") toast.success(message.text);
    else if (message.tone === "error") toast.error(message.text);
    else toast.warning(message.text);
  };

  const refuse = async (item: MonthlyGoalRequestItem, reason: string) => {
    await refuseMutation.mutateAsync({ id: item.id, reason });
    toast.success("Pedido recusado.");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bônus do mês"
        description="A cada bloco de serviços bem avaliados (nota 4 ou 5 da empresa) no mesmo mês, um pedido de bônus para o freelancer. Aprovar paga na hora pela subconta Woovi."
      />

      {data && !data.enabled && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          A Meta do mês está desligada na API (chave MONTHLY_GOAL_BONUS_ENABLED). Nenhum pedido novo nasce e aprovar
          fica bloqueado; recusar continua possível.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-xl">
        <div className="space-y-1">
          <Label htmlFor="monthly-goal-month">Mês do serviço</Label>
          <NativeSelect
            id="monthly-goal-month"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos os meses</option>
            {months.map((value) => (
              <option key={value} value={value}>
                {formatCompetenceMonth(value)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="monthly-goal-status">Situação</Label>
          <NativeSelect
            id="monthly-goal-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as MonthlyGoalStatus | "");
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {MONTHLY_GOAL_STATUSES.map((value) => (
              <option key={value} value={value}>
                {MONTHLY_GOAL_STATUS_LABEL[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      {data && (
        <section aria-label="Totais por situação">
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {MONTHLY_GOAL_STATUSES.map((value) => (
              <li key={value} data-testid={`kpi-${value}`} className="rounded-xl border border-[#e5e5e5] bg-white p-3">
                <p className="text-xs text-[#737373]">{MONTHLY_GOAL_STATUS_LABEL[value]}</p>
                <p className="text-lg font-bold text-[#1d1d1b]">{formatBrl(data.totals[value].amountInCents)}</p>
                <p className="text-xs text-[#737373]">
                  {data.totals[value].count} {data.totals[value].count === 1 ? "pedido" : "pedidos"}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[#737373]">
            Soma do valor dos pedidos em cada situação, {scope}. Fonte: pedidos da Meta do mês na API.
          </p>
        </section>
      )}

      {query.isLoading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
        </div>
      ) : query.isError ? (
        <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p>{monthlyGoalErrorMessage(query.error)}</p>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : !data || data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#e5e5e5] px-4 py-8 text-center text-sm text-[#737373]">
          Nenhum pedido {status ? MONTHLY_GOAL_STATUS_LABEL[status].toLowerCase() : ""} em {scope}.
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {data.items.map((item) => (
              <RequestCard
                key={item.id}
                item={item}
                enabled={data.enabled}
                onApprove={() => setApproving(item)}
                onRefuse={() => setRefusing(item)}
              />
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-between gap-2 text-sm">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </Button>
              <span className="text-[#737373]">
                Página {data.page} de {pages} ({data.total} pedidos)
              </span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Próxima
              </Button>
            </div>
          )}
        </>
      )}

      {approving && (
        <ApproveDialog item={approving} onClose={() => setApproving(null)} submit={() => approve(approving)} />
      )}
      {refusing && (
        <RefuseDialog
          item={refusing}
          onClose={() => setRefusing(null)}
          submit={(reason) => refuse(refusing, reason)}
        />
      )}
    </div>
  );
}
