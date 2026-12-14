"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVipGroupMutations } from "@/modules/admin/application/use-vip-groups";
import { useVipHealthMutations } from "@/modules/admin/application/use-vip-health";
import { PAUSED_HINT, primaryActionFor, type VipSection } from "@/modules/admin/application/vip-health-presentation";
import type { MemberState } from "@/modules/admin/infrastructure/vip-health-api";
import type { VipGroupDetails } from "@/modules/admin/infrastructure/vip-groups-api";
import { ConfirmDialog } from "./confirm-dialog";
import { ReconnectDialog } from "./reconnect-dialog";

export interface PrimaryActionContext {
  contractorUserId: string;
  /** Nome do grupo (ou da loja, se ainda não há grupo) para os textos de confirmação. */
  groupName: string;
  membersInGroup?: number;
  defaultPhonesMissing?: number | null;
  autoCallEnabled: boolean;
  syncEnabled: boolean;
  canAdmin: boolean;
  /** Grupo pausado (loja fora do Premium): "Sincronizar" e "Números padrão" ficam desligados. */
  paused?: boolean;
  panelUrl: string | null;
  onGoto: (section: VipSection, memberFilter?: MemberState) => void;
  onCheck: () => void;
  checking: boolean;
  /** Texto que o WhatsApp não aceitou aplicar sozinho: a tela mostra para a equipe copiar e colar no grupo. */
  onManual?: (details: VipGroupDetails | null) => void;
}

/**
 * O botão principal de "o que fazer agora". O código vem da API; aqui só se traduz em ação. Ações que mandam algo para
 * o WhatsApp pedem confirmação; "Sincronizar" só lê o grupo. Quem só lê (VIP_READONLY) não vê botão de ação.
 */
export function PrimaryActionButton({
  code,
  label,
  ctx,
  className = "",
}: {
  code: string;
  label: string;
  ctx: PrimaryActionContext;
  className?: string;
}) {
  const action = primaryActionFor(code, label, ctx.autoCallEnabled);
  const { ensure, applyDetails } = useVipGroupMutations(ctx.contractorUserId);
  const { readGroup, addPhones } = useVipHealthMutations(ctx.contractorUserId);
  const [dialog, setDialog] = useState<"reconnect" | "create" | "apply" | null>(null);
  const size = `h-11 md:h-9 ${className}`;

  if (action.kind === "none") {
    return <p className="text-[13px] font-medium text-[#475569]">{action.label}</p>;
  }
  if (!ctx.canAdmin) return null;

  const close = () => setDialog(null);
  const phonesMissing = ctx.defaultPhonesMissing ?? 0;

  const onClick = () => {
    switch (action.kind) {
      case "reconnect":
        return setDialog("reconnect");
      case "check":
        return ctx.onCheck();
      case "create":
        return setDialog("create");
      case "apply":
        return setDialog("apply");
      case "sync":
        return readGroup.mutate();
      case "goto":
        return ctx.onGoto(action.section, action.memberFilter);
    }
  };

  const busy = (action.kind === "check" && ctx.checking) || (action.kind === "sync" && readGroup.isPending);
  const syncOff = action.kind === "sync" && !ctx.syncEnabled;
  const pausedOff = !!ctx.paused && (action.kind === "sync" || action.code === "ADD_DEFAULT_PHONES");
  const hintId = `paused-hint-${action.code}-${ctx.contractorUserId}`;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Button className={size} disabled={busy || syncOff || pausedOff} aria-describedby={pausedOff ? hintId : undefined} onClick={onClick}>
          {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
          {action.label}
        </Button>
        {pausedOff && <p id={hintId} className="text-[12px] text-[#64748B]">{PAUSED_HINT}</p>}
        {syncOff && !pausedOff && <p className="text-[12px] text-[#64748B]">A leitura do grupo ainda não está ligada no servidor.</p>}
      </div>

      {dialog === "reconnect" && <ReconnectDialog panelUrl={ctx.panelUrl} onCheck={ctx.onCheck} checking={ctx.checking} onClose={close} />}
      {dialog === "create" && (
        <ConfirmDialog
          title={`Criar o grupo "${ctx.groupName}" no WhatsApp?`}
          text="Ele nasce com a descrição pronta e com os números padrão como admins, que veem o grupo novo na hora."
          confirmLabel="Criar grupo"
          pending={ensure.isPending}
          onClose={close}
          onConfirm={() => ensure.mutate(undefined, { onSuccess: ({ details }) => { close(); ctx.onManual?.(details?.manualDescription ? details : null); } })}
        />
      )}
      {dialog === "apply" && (
        <ConfirmDialog
          title={
            action.code === "ADD_DEFAULT_PHONES" && phonesMissing > 0
              ? `Colocar ${phonesMissing} ${phonesMissing === 1 ? "número padrão" : "números padrão"} no grupo ${ctx.groupName}?`
              : `Trocar a descrição do grupo ${ctx.groupName}?`
          }
          text={
            action.code === "ADD_DEFAULT_PHONES"
              ? "Os números padrão que faltam entram como admins. Os membros veem no grupo que eles entraram."
              : `Os ${ctx.membersInGroup ?? 0} membros veem a descrição nova e os números padrão viram admins. Ninguém recebe mensagem particular.`
          }
          confirmLabel={action.code === "ADD_DEFAULT_PHONES" ? "Colocar no grupo" : "Aplicar no grupo"}
          pending={action.code === "ADD_DEFAULT_PHONES" ? addPhones.isPending : applyDetails.isPending}
          onClose={close}
          onConfirm={() =>
            action.code === "ADD_DEFAULT_PHONES"
              ? addPhones.mutate(undefined, { onSettled: close })
              : applyDetails.mutate([], { onSuccess: (details) => { close(); ctx.onManual?.(details.manualDescription ? details : null); } })
          }
        />
      )}
    </>
  );
}
