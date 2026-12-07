"use client";

import { useState, type ComponentType } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Clock, Loader2, Minus, Pause, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { NOTIFICATION_EVENTS_KEY } from "@/modules/admin/application/use-notification-events";
import {
  audienceLabel,
  categoryChangedText,
  eventCode,
  eventName,
  rejectionText,
} from "@/modules/admin/application/notification-events-presentation";
import {
  submitNotificationTemplate,
  type NotificationEventView,
  type TemplateStatus,
} from "@/modules/admin/infrastructure/notification-events-api";
import { SUPER_ADMIN_ONLY_HINT } from "./super-admin-hint";

const STATUS: Record<TemplateStatus, { label: string; className: string; Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }> }> = {
  APPROVED: { label: "Aprovado", className: "bg-green-50 text-green-700", Icon: Check },
  PENDING: { label: "Em análise na Meta", className: "bg-amber-50 text-amber-800", Icon: Clock },
  REJECTED: { label: "Recusado", className: "bg-red-50 text-red-700", Icon: X },
  PAUSED: { label: "Pausado pela Meta", className: "bg-red-50 text-red-700", Icon: Pause },
  DISABLED: { label: "Desativado pela Meta", className: "bg-red-50 text-red-700", Icon: Ban },
  MISSING: { label: "Ainda não enviado", className: "bg-[#f7f7f7] text-[#525252]", Icon: Minus },
};

export interface MetaEventRowProps {
  row: NotificationEventView;
  /** Não é super-admin: vê tudo, não muda nada. */
  readOnly: boolean;
  /** Na lista simples (busca ou filtro), o grupo da linha aparece como etiqueta. */
  groupTag?: string;
  onToggle: (row: NotificationEventView, enabled: boolean) => void;
  onTest: (row: NotificationEventView) => void;
}

export function MetaEventRow({ row, readOnly, groupTag, onToggle, onTest }: MetaEventRowProps) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const approved = row.template.status === "APPROVED";
  const canSubmit = row.template.status === "MISSING" || row.template.status === "REJECTED";
  const name = eventName(row);
  const status = STATUS[row.template.status];

  async function submit() {
    setBusy(true);
    try {
      await submitNotificationTemplate(row.eventKey);
      toast.success("Modelo enviado para a Meta. A linha fica “Em análise na Meta” até a resposta.");
      // A situação do modelo mudou na Meta: recarrega a lista para mostrar "Em análise".
      await qc.invalidateQueries({ queryKey: NOTIFICATION_EVENTS_KEY });
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível enviar o modelo."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-b border-[#e5e5e5] py-3 last:border-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#1d1d1b]">{name}</p>
          <p className="mt-0.5 text-xs text-[#737373]">
            <span className="rounded bg-[#f0f0f0] px-1.5 py-0.5 font-mono text-[#525252]">{eventCode(row.eventKey)}</span>
            <span className="mx-1" aria-hidden>·</span>
            <span className="break-all font-mono">{row.template.name}</span>
            <span className="mx-1" aria-hidden>·</span>
            <span>{audienceLabel(row.audience)}</span>
            {groupTag && (
              <>
                <span className="mx-1" aria-hidden>·</span>
                <span>{groupTag}</span>
              </>
            )}
          </p>
        </div>
        <Switch
          aria-label={`Enviar “${name}” pelo WhatsApp oficial`}
          checked={row.metaEnabled}
          className="before:absolute before:-inset-3 before:content-['']"
          disabled={readOnly || (!approved && !row.metaEnabled)}
          title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
          onCheckedChange={(enabled) => onToggle(row, enabled)}
        />
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#737373]">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${status.className}`}>
          <status.Icon className="h-3 w-3" aria-hidden />
          {status.label}
        </span>
        {row.templateCategory === "AUTHENTICATION" && (
          <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">Autenticação</span>
        )}
        {row.templateCategory === "MARKETING" && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">Marketing: custa mais</span>
        )}
        <span>
          7 dias: {row.last7Days.sent} saíram · {row.last7Days.delivered} entregues · {row.last7Days.read} lidas ·{" "}
          {row.last7Days.failed > 0 ? (
            <span className="inline-flex items-center gap-0.5 font-medium text-red-700">
              <X className="h-3 w-3" aria-hidden />
              {row.last7Days.failed} recusadas
            </span>
          ) : (
            "0 recusadas"
          )}
        </span>
      </p>
      {row.template.rejectedReason && <p className="mt-1 text-xs text-red-700">{rejectionText(row.template.rejectedReason)}</p>}
      {row.categoryWarning && <p className="mt-1 text-xs text-red-700">{categoryChangedText(row.template.category)}</p>}

      {(canSubmit || approved) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {canSubmit && (
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 sm:min-h-0"
              disabled={busy || readOnly}
              title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
              onClick={submit}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Enviar para aprovação
            </Button>
          )}
          {approved && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 sm:min-h-0"
              aria-label={`Enviar teste de “${name}”`}
              disabled={readOnly}
              title={readOnly ? SUPER_ADMIN_ONLY_HINT : undefined}
              onClick={() => onTest(row)}
            >
              <Send className="h-4 w-4" /> Enviar teste
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
