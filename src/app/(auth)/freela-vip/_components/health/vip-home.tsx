"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useVipRole } from "@/modules/admin/application/use-freela-vip";
import { useVipGroups } from "@/modules/admin/application/use-vip-groups";
import { useVipOverview } from "@/modules/admin/application/use-vip-health";
import { autoRemoveHomeLine, badgeForCode, healthTotals, isGroupPaused, sortGroupsByHealth, totalsLabel } from "@/modules/admin/application/vip-health-presentation";
import type { GroupSummary, VipOverview } from "@/modules/admin/infrastructure/vip-health-api";
import { CreateVipGroupDialog } from "../../../grupos-whatsapp/_components/create-vip-group-dialog";
import { QueryError } from "../query-error";
import { VipGroupsScreen } from "../legacy/vip-groups-screen";
import { GroupCard, NoGroupCard } from "./group-card";
import { WhatsappBanner } from "./whatsapp-banner";

/**
 * Tela inicial do Freela VIP: um cartão por grupo e uma única ação por cartão. Se a API de saúde ainda não existe
 * (404) ou responde fora do contrato, mostra a lista de hoje, para nada quebrar antes do deploy da API.
 */
export function VipHome() {
  const role = useVipRole();
  const overview = useVipOverview(role.canReadPanels);

  if (overview.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      </div>
    );
  }
  if (overview.isError) {
    return (
      <div className="flex flex-col gap-4 px-4 pb-8 sm:px-6">
        <PageHeader title="Freela VIP" description="Grupos VIP das lojas Premium: quem está dentro e o que falta fazer." />
        <QueryError message="Não foi possível carregar os grupos VIP." onRetry={() => overview.refetch()} />
        <AdvancedLinks />
      </div>
    );
  }
  if (!overview.data?.available) {
    return (
      <>
        <VipGroupsScreen />
        <div className="px-4 pb-8 sm:px-6">
          <AdvancedLinks />
        </div>
      </>
    );
  }
  return <HomeScreen overview={overview.data.overview} onCheck={() => overview.refetch()} checking={overview.isFetching} />;
}

type Filter = "action" | "all";

function matches(term: string, ...texts: string[]): boolean {
  const t = term.trim().toLowerCase();
  return !t || texts.some((x) => x.toLowerCase().includes(t));
}

function HomeScreen({ overview, onCheck, checking }: { overview: VipOverview; onCheck: () => void; checking: boolean }) {
  const role = useVipRole();
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const connected = overview.whatsapp.connected;
  const autoRemoveLine = autoRemoveHomeLine(overview.autoRemove);
  const totals = healthTotals(overview);
  const needAction = totals.stopped + totals.action;
  const [filter, setFilter] = useState<Filter>(needAction > 0 ? "action" : "all");

  // Pausado não precisa de ação: não há o que consertar até uma loja voltar ao Premium.
  const isOk = (g: GroupSummary) => isGroupPaused(g) || (connected !== false && badgeForCode(g.nextAction.code) === "OK");
  const groups = sortGroupsByHealth(overview.groups)
    .filter((g) => (filter === "all" ? true : !isOk(g)))
    .filter((g) => matches(search, g.groupName, ...g.stores.map((s) => s.name)));
  const noGroup = overview.premiumStoresWithoutGroup.filter((s) => matches(search, s.storeName));
  const nothing = groups.length === 0 && noGroup.length === 0;

  const ctx = {
    autoCallEnabled: overview.autoCallEnabled,
    syncEnabled: overview.syncEnabled,
    canAdmin: role.canAdmin,
    panelUrl: overview.whatsapp.panelUrl,
    onCheck,
    checking,
  };

  return (
    <div className="flex flex-col gap-4 px-4 pb-8 sm:px-6">
      <PageHeader
        title="Freela VIP"
        description="Grupos VIP das lojas Premium: quem está dentro e o que falta fazer."
        action={
          role.canAdmin ? (
            <Button variant="outline" className="h-11 w-full sm:w-auto md:h-9" onClick={() => setCreating(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden /> Novo grupo de lojas
            </Button>
          ) : undefined
        }
      />

      <WhatsappBanner whatsapp={overview.whatsapp} canAdmin={role.canAdmin} onCheck={onCheck} checking={checking} />

      <p className="text-[13px] font-medium tabular-nums text-[#0F172A]" aria-live="polite">{totalsLabel(totals)}</p>
      {autoRemoveLine && <p className="text-[13px] text-[#475569]">{autoRemoveLine}</p>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar grupos">
          <Button size="sm" className="h-11 md:h-8" variant={filter === "action" ? "default" : "outline"} aria-pressed={filter === "action"} onClick={() => setFilter("action")}>
            Precisam de ação ({needAction})
          </Button>
          <Button size="sm" className="h-11 md:h-8" variant={filter === "all" ? "default" : "outline"} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            Todos ({totals.groups})
          </Button>
        </div>
        <div className="w-full sm:max-w-xs">
          <Label htmlFor="vip-home-search">Buscar loja ou rede</Label>
          <Input id="vip-home-search" className="h-11 md:h-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ex.: Spoleto" />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <GroupCard key={g.groupId} group={g} whatsappConnected={connected} ctx={ctx} />
        ))}
        {noGroup.map((s) => (
          <NoGroupCard key={s.contractorUserId} store={s} whatsappConnected={connected} ctx={ctx} />
        ))}
        {nothing && (
          <p className="rounded-xl border border-[#E2E8F0] bg-white p-6 text-center text-[13px] text-[#64748B]">
            {totals.groups === 0
              ? "Nenhuma loja no plano Premium ainda."
              : filter === "action" && !search.trim()
                ? "Nenhum grupo precisa de ação agora."
                : "Nenhum grupo ou loja com esse nome."}
          </p>
        )}
      </div>

      <AdvancedLinks />
      {creating && <NewGroupDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

/** Só carrega a lista de lojas de hoje quando o diálogo abre. */
function NewGroupDialog({ onClose }: { onClose: () => void }) {
  const { data = [], isLoading } = useVipGroups("");
  return <CreateVipGroupDialog stores={data} isLoading={isLoading} onClose={onClose} />;
}

/** O funil antigo (ciclos, formulário, nota, antecedentes) sai do caminho principal, mas continua acessível. */
export function AdvancedLinks() {
  const role = useVipRole();
  const linkClass = "inline-flex min-h-11 items-center font-medium text-[#b7791f] hover:underline md:min-h-0";
  return (
    <details className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-[13px]">
      <summary className="cursor-pointer font-medium text-[#0F172A]">Avançado: seleção por ciclos (formulário, nota, entrevista, antecedentes, aprovação)</summary>
      <p className="mt-2 text-[#475569]">Até 07/12 este caminho teve 3 ciclos, 10 convidados, 1 inscrito e nenhum membro. Use quando a rede pedir entrevista ou antecedentes.</p>
      <ul className="mt-2 flex flex-col">
        <li><Link className={linkClass} href="/freela-vip/avancado">Ciclos de seleção</Link></li>
        {(role.canAdmin || role.canApprove) && <li><Link className={linkClass} href="/freela-vip/standby">Esperando aprovação (stand-by)</Link></li>}
        <li><Link className={linkClass} href="/freela-vip/vips">Aprovados nos ciclos</Link></li>
        {role.canAdmin && <li><Link className={linkClass} href="/freela-vip/config">Configuração do funil e dos grupos</Link></li>}
      </ul>
    </details>
  );
}
