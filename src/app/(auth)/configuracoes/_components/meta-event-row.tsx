"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { NOTIFICATION_EVENTS_KEY } from "@/modules/admin/application/use-notification-events";
import {
  audienceLabel,
  eventCode,
  eventName,
} from "@/modules/admin/application/notification-events-presentation";
import {
  sendNotificationTest,
  submitNotificationTemplate,
  type NotificationEventView,
  type TemplateStatus,
} from "@/modules/admin/infrastructure/notification-events-api";
import { SUPER_ADMIN_ONLY_HINT } from "./super-admin-hint";

const STATUS_LABEL: Record<TemplateStatus, string> = {
  APPROVED: "Aprovado",
  PENDING: "Em análise na Meta",
  REJECTED: "Recusado",
  PAUSED: "Pausado pela Meta",
  DISABLED: "Desativado pela Meta",
  MISSING: "Ainda não enviado",
};

const STATUS_CLASS: Record<TemplateStatus, string> = {
  APPROVED: "bg-green-50 text-green-700",
  PENDING: "bg-amber-50 text-amber-700",
  REJECTED: "bg-red-50 text-red-700",
  PAUSED: "bg-red-50 text-red-700",
  DISABLED: "bg-red-50 text-red-700",
  MISSING: "bg-[#f7f7f7] text-[#737373]",
};

export interface MetaEventRowProps {
  row: NotificationEventView;
  testPhone: string;
  /** Não é super-admin: vê tudo, não muda nada. */
  readOnly: boolean;
  /** Na lista simples (busca ou filtro), o grupo da linha aparece como etiqueta. */
  groupTag?: string;
  onToggle: (row: NotificationEventView, enabled: boolean) => void;
}

export function MetaEventRow({ row, testPhone, readOnly, groupTag, onToggle }: MetaEventRowProps) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const approved = row.template.status === "APPROVED";
  const canSubmit = row.template.status === "MISSING" || row.template.status === "REJECTED";
  const name = eventName(row);

  async function run(action: () => Promise<void>, ok: string, fail: string, refresh = false) {
    setBusy(true);
    try {
      await action();
      toast.success(ok);
      // A situação do modelo mudou na Meta: recarrega a lista para mostrar "Em análise".
      if (refresh) await qc.invalidateQueries({ queryKey: NOTIFICATION_EVENTS_KEY });
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, fail));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 border-b border-[#e5e5e5] py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#1d1d1b]">
          <span className="mr-2 rounded bg-[#f0f0f0] px-1.5 py-0.5 font-mono text-xs text-[#525252]">{eventCode(row.eventKey)}</span>
          <span>{name}</span>
          <span className="ml-2 break-all font-mono text-xs font-normal text-[#737373]">{row.template.name}</span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#737373]">
          <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_CLASS[row.template.status]}`}>{STATUS_LABEL[row.template.status]}</span>
          <span>{audienceLabel(row.audience)}</span>
          {groupTag && <span className="rounded bg-[#f7f7f7] px-1.5 py-0.5">{groupTag}</span>}
          {row.templateCategory === "AUTHENTICATION" && (
            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">Autenticação</span>
          )}
          {row.template.rejectedReason && <span>Motivo: {row.template.rejectedReason}</span>}
          {row.categoryWarning && <span className="text-red-700">A Meta mudou a categoria para {row.template.category} (custo maior)</span>}
          <span>
            7 dias: {row.last7Days.sent} saíram · {row.last7Days.delivered} entregues · {row.last7Days.read} lidas · {row.last7Days.failed} recusadas
          </span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {canSubmit && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || readOnly}
            title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
            onClick={() => run(() => submitNotificationTemplate(row.eventKey), "Modelo enviado para aprovação.", "Não foi possível enviar o modelo.", true)}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Enviar para aprovação
          </Button>
        )}
        {approved && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || readOnly || testPhone.replace(/\D/g, "").length < 10}
            title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
            onClick={() => run(() => sendNotificationTest(row.eventKey, testPhone), "Teste enviado.", "O teste não saiu.")}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar teste
          </Button>
        )}
        <Switch
          aria-label={name}
          checked={row.metaEnabled}
          disabled={readOnly || (!approved && !row.metaEnabled)}
          title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
          onCheckedChange={(enabled) => onToggle(row, enabled)}
        />
      </div>
    </li>
  );
}
