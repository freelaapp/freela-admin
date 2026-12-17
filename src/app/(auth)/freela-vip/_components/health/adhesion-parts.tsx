"use client";

import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { adhesionPeopleText, formatBrasilia, MEMBER_ORDERS, type MemberOrder } from "@/modules/admin/application/vip-health-presentation";
import type { MemberAdhesion, VipAdhesionSummary } from "@/modules/admin/infrastructure/vip-health-api";
import { NumHelp } from "./num-help";

const COLUMNS = [
  { key: "posted", label: "Vagas no grupo" },
  { key: "applied", label: "Se candidatou" },
  { key: "approved", label: "Aprovada" },
  { key: "worked", label: "Executou" },
] as const;

/** Topo da lista: quantas pessoas aderiram, a conta de cada número e a ordem da lista. */
export function AdhesionHeader({ adhesion, order, onOrder }: { adhesion: VipAdhesionSummary; order: MemberOrder; onOrder: (o: MemberOrder) => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] bg-white p-3 text-[13px] text-[#475569]">
      <div className="flex flex-wrap items-center gap-x-2">
        <p>
          Adesão ao VIP: <strong className="tabular-nums text-[#0F172A]">{adhesionPeopleText(adhesion.people)}</strong> se candidataram a alguma vaga do grupo.
        </p>
        <NumHelp label="adesão ao VIP" how={adhesion.people.how} source={adhesion.people.source} />
      </div>
      <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        {COLUMNS.map((c) => (
          <li key={c.key} className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium text-[#0F172A]">{c.label}</span>
            <NumHelp label={c.label} how={adhesion.help[c.key]} source={adhesion.source} />
          </li>
        ))}
      </ul>
      <div className="w-full sm:max-w-xs">
        <Label htmlFor="vip-member-order">Ordem da lista</Label>
        <NativeSelect id="vip-member-order" className="h-11 md:h-9" value={order} onChange={(e) => onOrder(e.target.value as MemberOrder)}>
          {MEMBER_ORDERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </NativeSelect>
      </div>
    </div>
  );
}

/** Os quatro números de uma pessoa; `null` = ainda não foi vista no grupo. */
export function AdhesionNumbers({ adhesion }: { adhesion: MemberAdhesion | null }) {
  if (!adhesion) return <p className="text-[12px] text-[#94A3B8] md:col-span-full">Adesão: sem dado ainda.</p>;
  return (
    <div className="md:col-span-full">
      <dl className="grid grid-cols-4 gap-2">
        {COLUMNS.map((c) => (
          <div key={c.key} className="min-w-0">
            <dt className="text-[11px] leading-tight text-[#64748B]">{c.label}</dt>
            <dd className="text-[14px] font-semibold tabular-nums text-[#0F172A]">{adhesion[c.key]}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-[11px] text-[#94A3B8]">
        Conta desde {formatBrasilia(adhesion.since).slice(0, 10)}
        {adhesion.until ? `, até ${formatBrasilia(adhesion.until).slice(0, 10)} (saiu do grupo)` : ""}
      </p>
    </div>
  );
}
