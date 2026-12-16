"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Store } from "lucide-react";
import {
  effectiveNextAction,
  isGroupPaused,
  noGroupAction,
  numHelp,
  numRatioText,
  plainNumberHelp,
  vacanciesText,
  whatsappLine,
} from "@/modules/admin/application/vip-health-presentation";
import type { GroupSummary } from "@/modules/admin/infrastructure/vip-health-api";
import { HealthBadge } from "./health-badge";
import { NumHelp, StatNumber } from "./num-help";
import { PausedBanner } from "./paused-banner";
import { PrimaryActionButton, type PrimaryActionContext } from "./primary-action-button";

type CardCtx = Omit<PrimaryActionContext, "contractorUserId" | "groupName" | "membersInGroup" | "defaultPhonesMissing" | "onGoto">;

/** Cartão de um grupo na tela inicial: situação, números com explicação e um único botão principal. */
export function GroupCard({ group, whatsappConnected, ctx }: { group: GroupSummary; whatsappConnected: boolean | null; ctx: CardCtx }) {
  const router = useRouter();
  const action = effectiveNextAction(group, whatsappConnected);
  const onGoto: PrimaryActionContext["onGoto"] = (section, filter) =>
    router.push(`/freela-vip/grupos/${group.contractorUserId}?secao=${section}${filter ? `&filtro=${filter}` : ""}`);
  const pct = group.target > 0 ? Math.min(100, Math.round((group.members.inGroup / group.target) * 100)) : 0;
  const stores = group.stores.length;
  const paused = isGroupPaused(group);
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4" aria-label={group.groupName}>
      <header className="flex flex-col gap-1">
        <HealthBadge code={action.code} />
        <h2 className="text-[15px] font-semibold text-[#0F172A]">
          <Link href={`/freela-vip/grupos/${group.contractorUserId}`} className="inline-flex min-h-11 items-center hover:underline md:min-h-0">
            {group.groupName}
          </Link>
        </h2>
        <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-[#64748B]">
          <Store className="h-3.5 w-3.5" aria-hidden />
          {stores} {stores === 1 ? "loja" : "lojas"} · {vacanciesText(group.vacancies30d)}
          <NumHelp label="vagas em 30 dias" {...numHelp(group.vacancies30d)} />
        </p>
      </header>

      {paused && <PausedBanner pausedSince={group.pausedSince} compact />}

      <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <StatNumber label="Membros no grupo" value={`${group.members.inGroup} de ${group.target}`} {...plainNumberHelp("inGroup", group)} />
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]" role="progressbar" aria-valuenow={group.members.inGroup} aria-valuemin={0} aria-valuemax={group.target} aria-label="Membros no grupo em relação à meta">
            <div className="h-full bg-[#eca826]" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <StatNumber label="Convidados sem resposta" value={String(group.members.invited)} {...plainNumberHelp("invited", group)} />
        <StatNumber label="Candidatos perto agora" value={String(group.candidatesNow)} {...plainNumberHelp("candidates", group)} />
        <StatNumber label="Vagas com VIP" value={numRatioText(group.vipFill30d)} {...numHelp(group.vipFill30d)} />
      </div>

      <footer className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-[12.5px] text-[#475569]">{paused ? "Pausado: nenhuma mensagem sai e o grupo não é lido." : whatsappLine(group, whatsappConnected)}</p>
        <div className="flex flex-col gap-2 md:items-end">
          <PrimaryActionButton
            code={action.code}
            label={action.label}
            className="w-full md:w-auto"
            ctx={{ ...ctx, onGoto, paused, contractorUserId: group.contractorUserId, groupName: group.groupName, membersInGroup: group.members.inGroup, defaultPhonesMissing: group.wa.defaultPhonesMissing }}
          />
          {!ctx.canAdmin && (
            <Link href={`/freela-vip/grupos/${group.contractorUserId}`} className="inline-flex min-h-11 items-center text-[13px] font-medium text-[#b7791f] hover:underline md:min-h-0">
              Abrir o grupo
            </Link>
          )}
        </div>
      </footer>
    </article>
  );
}

/** Loja Premium ainda sem grupo: a API não manda `nextAction`; o WhatsApp fora ainda ganha de "Criar grupo". */
export function NoGroupCard({ store, whatsappConnected, ctx }: { store: { contractorUserId: string; storeName: string }; whatsappConnected: boolean | null; ctx: CardCtx }) {
  const action = noGroupAction(whatsappConnected);
  const onGoto: PrimaryActionContext["onGoto"] = () => undefined;
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-4" aria-label={`${store.storeName} sem grupo`}>
      <HealthBadge code={action.code === "CHECK_WHATSAPP" ? "CHECK_WHATSAPP" : "CREATE_GROUP"} />
      <h2 className="text-[15px] font-semibold text-[#0F172A]">{store.storeName}</h2>
      <p className="text-[12.5px] text-[#64748B]">Loja Premium ainda sem grupo VIP. Sem grupo, as vagas dela saem só nos grupos da cidade e ninguém fica na frente na ordem dos candidatos.</p>
      <PrimaryActionButton
        code={action.code}
        label={action.label}
        className="w-full md:w-auto md:self-end"
        ctx={{ ...ctx, onGoto, contractorUserId: store.contractorUserId, groupName: `VIP ${store.storeName}` }}
      />
    </article>
  );
}
