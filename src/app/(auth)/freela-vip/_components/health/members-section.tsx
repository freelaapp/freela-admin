"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useVipMemberActivity } from "@/modules/admin/application/use-freela-vip";
import { useVipGroupMutations } from "@/modules/admin/application/use-vip-groups";
import { vipActivityByProvider } from "@/modules/admin/application/vip-standby-presentation";
import {
  countMembers,
  daysAgoText,
  distanceText,
  formatBrasilia,
  MEMBER_FILTERS,
  MEMBER_STATE_LABELS,
  PAUSED_HINT,
  ratingText,
} from "@/modules/admin/application/vip-health-presentation";
import type { MemberState, VipMember } from "@/modules/admin/infrastructure/vip-health-api";
import { AddVipDialog } from "../add-vip-dialog";
import { ConfirmDialog } from "./confirm-dialog";

const STATE_VARIANT: Record<MemberState, "success" | "muted" | "warning" | "destructive"> = {
  IN_GROUP: "success",
  INVITED: "muted",
  LEFT: "warning",
  REMOVE_PENDING: "warning",
  REMOVED: "muted",
  FAILED: "destructive",
  PENDING: "muted",
};

/** Membros do VIP: filtro por situação com contagem, busca por nome, uma linha por pessoa (cartão no celular). */
export function MembersSection({
  contractorUserId,
  groupName,
  members,
  canAdmin,
  paused = false,
  initialFilter,
  hasPeople,
  onCall,
}: {
  contractorUserId: string;
  groupName: string;
  members: VipMember[];
  canAdmin: boolean;
  /** Grupo pausado: "Adicionar pessoa" fica desligado (a API recusa com 409). Tirar do VIP segue valendo. */
  paused?: boolean;
  initialFilter: string;
  /** Há candidatos para chamar (estado vazio com botão). */
  hasPeople: boolean;
  onCall: () => void;
}) {
  const [filter, setFilter] = useState(initialFilter);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<VipMember | null>(null);
  const { remove, markRemoved } = useVipGroupMutations(contractorUserId);
  const { data: activity } = useVipMemberActivity(contractorUserId);
  const activityBy = vipActivityByProvider(activity);

  const active = MEMBER_FILTERS.find((f) => f.id === filter) ?? MEMBER_FILTERS[0];
  const term = search.trim().toLowerCase();
  const visible = members
    .filter((m) => active.states === null || active.states.includes(m.state))
    .filter((m) => !term || m.name.toLowerCase().includes(term));

  if (members.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 text-[13px] text-[#475569]">
        <h3 className="text-[14px] font-semibold text-[#0F172A]">Ninguém no VIP deste grupo ainda</h3>
        <p>Enquanto o grupo estiver vazio, as vagas das lojas vão para todos os freelas ao mesmo tempo, sem a janela VIP.</p>
        {canAdmin && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="h-11 md:h-9" onClick={onCall}>{hasPeople ? "Ver os mais próximos" : "Mudar o filtro"}</Button>
            <Button variant="outline" className="h-11 md:h-9" disabled={paused} aria-describedby={paused ? "paused-add-hint" : undefined} onClick={() => setAdding(true)}>Adicionar uma pessoa pelo nome</Button>
          </div>
        )}
        {canAdmin && paused && <p id="paused-add-hint" className="text-[12px] text-[#64748B]">{PAUSED_HINT}</p>}
        {canAdmin && <AddVipDialog open={adding} contractorUserId={contractorUserId} onClose={() => setAdding(false)} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar membros">
        {MEMBER_FILTERS.filter((f) => f.id === "ALL" || countMembers(members, f.states) > 0 || f.id === filter).map((f) => (
          <Button key={f.id} size="sm" className="h-11 md:h-8" variant={f.id === filter ? "default" : "outline"} aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>
            {f.label} ({countMembers(members, f.states)})
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-xs">
          <Label htmlFor="vip-member-search">Buscar por nome</Label>
          <Input id="vip-member-search" className="h-11 md:h-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {canAdmin && (
          <div className="flex flex-col gap-1">
            <Button className="h-11 w-full sm:w-auto md:h-9" disabled={paused} aria-describedby={paused ? "paused-add-hint" : undefined} onClick={() => setAdding(true)}>
              <UserPlus className="mr-1 h-4 w-4" aria-hidden /> Adicionar pessoa
            </Button>
            {paused && <p id="paused-add-hint" className="text-[12px] text-[#64748B] sm:max-w-xs">{PAUSED_HINT}</p>}
          </div>
        )}
      </div>

      <div className="hidden grid-cols-[1.4fr_0.9fr_1.2fr_0.8fr_1fr_1fr_auto] gap-3 px-3 text-[12px] uppercase tracking-wide text-[#64748B] md:grid" aria-hidden>
        <span>Nome</span><span>Situação</span><span>Distância</span><span>Nota</span><span>Último serviço</span><span>Convidado · entrou</span><span />
      </div>
      <ul className="flex flex-col gap-2">
        {visible.map((m) => {
          const notice = activityBy.get(m.providerGlobalId);
          return (
            <li key={m.providerGlobalId} className="grid grid-cols-1 gap-1 rounded-lg border border-[#E2E8F0] bg-white p-3 text-[13px] md:grid-cols-[1.4fr_0.9fr_1.2fr_0.8fr_1fr_1fr_auto] md:items-center md:gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-[#0F172A]">{m.name}</p>
                <p className="text-[12px] text-[#64748B]">{m.phoneMasked}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Badge variant={STATE_VARIANT[m.state]}>{MEMBER_STATE_LABELS[m.state]}</Badge>
              </div>
              <p className="text-[#475569]">{distanceText(m.distanceKm, m.nearestStoreName)}</p>
              <p className="tabular-nums text-[#475569]">{ratingText(m.rating, m.completedServices)}</p>
              <p className="text-[#475569]">{m.lastServiceAt ? `${daysAgoText(m.lastServiceAt)} (${formatBrasilia(m.lastServiceAt).slice(0, 5)})` : "nenhum"}</p>
              <p className="text-[12px] text-[#64748B]">
                {m.invitedAt ? formatBrasilia(m.invitedAt) : "—"} · {m.joinedAt ? formatBrasilia(m.joinedAt) : "—"}
              </p>
              <div className="flex md:justify-end">
                {canAdmin && m.state === "REMOVE_PENDING" && (
                  <Button size="sm" variant="outline" className="h-11 w-full md:h-8 md:w-auto" disabled={markRemoved.isPending && markRemoved.variables === m.providerGlobalId} onClick={() => markRemoved.mutate(m.providerGlobalId)}>
                    Feito
                  </Button>
                )}
                {canAdmin && (m.state === "IN_GROUP" || m.state === "INVITED" || m.state === "FAILED" || m.state === "PENDING") && (
                  <Button size="sm" variant="ghost" className="h-11 w-full md:h-8 md:w-auto" onClick={() => setRemoving(m)}>
                    Tirar do VIP
                  </Button>
                )}
              </div>
              {m.state === "REMOVE_PENDING" && <p className="text-[12px] text-amber-800 md:col-span-full">Tire esta pessoa no WhatsApp pelo celular e depois toque em Feito.</p>}
              {notice?.showNotice && <p className="text-[12px] text-amber-800 md:col-span-full">{notice.text}</p>}
              {m.lastError && <p className="text-[12px] text-red-600 md:col-span-full">{m.lastError}</p>}
            </li>
          );
        })}
        {visible.length === 0 && <li className="rounded-lg border border-[#E2E8F0] bg-white p-4 text-center text-[13px] text-[#94A3B8]">Ninguém nesta lista.</li>}
      </ul>

      {canAdmin && <AddVipDialog open={adding} contractorUserId={contractorUserId} onClose={() => setAdding(false)} />}
      {removing && (
        <ConfirmDialog
          title={`Tirar ${removing.name} do ${groupName}?`}
          text="Ela perde a janela VIP nas vagas das lojas do grupo. O sistema não tira ninguém do grupo do WhatsApp: tire pelo celular e marque Feito."
          confirmLabel="Tirar do VIP"
          pending={remove.isPending}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing.providerGlobalId, { onSuccess: () => setRemoving(null) })}
        />
      )}
    </div>
  );
}
