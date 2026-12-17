"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import axios from "axios";
import { ZodError } from "zod";
import { Button } from "@/components/ui/button";
import { useVipRole } from "@/modules/admin/application/use-freela-vip";
import { useVipHealthDetail, useVipOverview } from "@/modules/admin/application/use-vip-health";
import {
  effectiveNextAction,
  isGroupPaused,
  numHelp,
  numRatioText,
  parseSection,
  plainNumberHelp,
  primaryActionFor,
  sectionForCode,
  VIP_SECTIONS,
  whatsappLine,
  type VipSection,
} from "@/modules/admin/application/vip-health-presentation";
import type { MemberState, VipGroupDetailHealth, VipOverview } from "@/modules/admin/infrastructure/vip-health-api";
import type { VipGroupDetails } from "@/modules/admin/infrastructure/vip-groups-api";
import { ManualDescriptionBox } from "../manual-description-box";
import { QueryError } from "../query-error";
import { StoreScreen } from "../legacy/store-screen";
import { CallNearestSection } from "./call-nearest-section";
import { HealthBadge } from "./health-badge";
import { MembersSection } from "./members-section";
import { StatNumber } from "./num-help";
import { ConfigSection, HistorySection, StoresSection, WhatsappSection } from "./other-sections";
import { PausedBanner } from "./paused-banner";
import { PrimaryActionButton, type PrimaryActionContext } from "./primary-action-button";
import { WhatsappBanner } from "./whatsapp-banner";

const notInContract = (e: unknown) => e instanceof ZodError || (axios.isAxiosError(e) && e.response?.status === 404);

/**
 * Página do grupo. Precisa da saúde geral (WhatsApp e chaves) E do detalhe; se qualquer um ainda não existe na API
 * (404 ou fora do contrato), mostra a tela da loja de hoje.
 */
export function GroupRoute() {
  const { contractorUserId } = useParams<{ contractorUserId: string }>();
  const role = useVipRole();
  const overview = useVipOverview(role.canReadPanels);
  const available = overview.data?.available === true;
  const detail = useVipHealthDetail(contractorUserId, available);

  if (overview.isLoading || (available && detail.isLoading)) {
    return (
      <div className="flex justify-center py-12 text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      </div>
    );
  }
  if (overview.isError) {
    return <div className="px-4 py-4 sm:px-6"><QueryError message="Não foi possível carregar este grupo." onRetry={() => overview.refetch()} /></div>;
  }
  if (!overview.data?.available) return <StoreScreen />;
  if (detail.isError) {
    if (notInContract(detail.error)) return <StoreScreen />;
    return <div className="px-4 py-4 sm:px-6"><QueryError message="Não foi possível carregar este grupo." onRetry={() => detail.refetch()} /></div>;
  }
  if (!detail.data) return <StoreScreen />;
  return (
    <GroupPage
      key={contractorUserId}
      overview={overview.data.overview}
      detail={detail.data}
      onCheck={() => overview.refetch()}
      checking={overview.isFetching}
    />
  );
}

export function GroupPage({ overview, detail, onCheck, checking }: { overview: VipOverview; detail: VipGroupDetailHealth; onCheck: () => void; checking: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const role = useVipRole();
  const { summary, config, members, history, autoRemove, resendAll, adhesion } = detail;
  const connected = overview.whatsapp.connected;
  const action = effectiveNextAction(summary, connected);
  const primary = primaryActionFor(action.code, action.label, overview.autoCallEnabled);
  const paused = isGroupPaused(summary);

  const [section, setSection] = useState<VipSection>(() => parseSection(params.get("secao")) ?? (paused ? "lojas" : sectionForCode(summary.nextAction.code)));
  const [memberFilter, setMemberFilter] = useState<string>(params.get("filtro") ?? "ALL");
  const [manual, setManual] = useState<VipGroupDetails | null>(null);

  const open = (s: VipSection, filter?: MemberState) => {
    setSection(s);
    if (filter) setMemberFilter(filter);
    router.replace(`${pathname}?secao=${s}${filter ? `&filtro=${filter}` : ""}`, { scroll: false });
  };

  const ctx: PrimaryActionContext = {
    contractorUserId: summary.contractorUserId,
    groupName: summary.groupName,
    membersInGroup: summary.members.inGroup,
    defaultPhonesMissing: summary.wa.defaultPhonesMissing,
    autoCallEnabled: overview.autoCallEnabled,
    syncEnabled: overview.syncEnabled,
    canAdmin: role.canAdmin,
    paused,
    panelUrl: overview.whatsapp.panelUrl,
    onGoto: open,
    onCheck,
    checking,
    onManual: setManual,
  };

  const cap = Math.max(0, summary.wave.dailyCap - summary.wave.sentToday);
  const also = summary.nextAction.also.slice(0, 2);
  // Com "Chamar" aberto e o envio ligado, o rodapé fixo é o do próprio "Enviar n convites" (evita duas barras).
  const showBar = role.canAdmin && primary.kind !== "none" && !(section === "chamar" && overview.autoCallEnabled);

  const summaries: Record<VipSection, string> = {
    lojas: `${summary.stores.length} ${summary.stores.length === 1 ? "loja" : "lojas"}`,
    membros: `${summary.members.inGroup} no grupo`,
    chamar: `${summary.candidatesNow} perto agora`,
    whatsapp: whatsappLine(summary, connected).replace("WhatsApp: ", ""),
    config: `${config.radiusKm} km · meta ${config.target}`,
    historico: `${history.length} ${history.length === 1 ? "registro" : "registros"}`,
  };

  const content: Record<VipSection, React.ReactNode> = {
    lojas: <StoresSection summary={summary} freeStores={overview.premiumStoresWithoutGroup} canAdmin={role.canAdmin} />,
    membros: (
      <MembersSection
        key={memberFilter}
        contractorUserId={summary.contractorUserId}
        groupName={summary.groupName}
        members={members}
        canAdmin={role.canAdmin}
        paused={paused}
        whatsappConnected={connected}
        autoRemove={autoRemove}
        resendAll={resendAll}
        adhesion={adhesion}
        minRating={config.minRating}
        initialFilter={memberFilter}
        hasPeople={summary.candidatesNow > 0}
        onCall={() => open(summary.candidatesNow > 0 ? "chamar" : "config")}
      />
    ),
    chamar: (
      <CallNearestSection
        summary={summary}
        config={config}
        whatsappConnected={connected}
        autoCallEnabled={overview.autoCallEnabled}
        canAdmin={role.canAdmin}
        paused={paused}
        onChangeFilter={() => open("config")}
      />
    ),
    whatsapp: <WhatsappSection summary={summary} whatsappConnected={connected} ctx={ctx} />,
    config: <ConfigSection contractorUserId={summary.contractorUserId} config={config} canAdmin={role.canAdmin} vipWindowText={overview.vipWindow.description} autoRemoveOn={autoRemove?.enabled ?? false} />,
    historico: <HistorySection history={history} />,
  };

  return (
    <div className={`flex flex-col gap-4 px-4 sm:px-6 ${showBar ? "pb-28 md:pb-8" : "pb-8"}`}>
      <div>
        <Link href="/freela-vip" className="inline-flex min-h-11 items-center gap-1 text-[13px] text-[#64748B] hover:underline md:min-h-0">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Freela VIP
        </Link>
        <h1 className="text-xl font-bold text-[#0F172A]">{summary.groupName}</h1>
        <p className="text-[13px] text-[#64748B]">{summary.stores.map((s) => s.name).join(", ")}</p>
        <p className="text-[13px] text-[#64748B]">Divulgação das vagas: {overview.vipWindow.description}</p>
      </div>

      {paused && <PausedBanner pausedSince={summary.pausedSince} />}

      <WhatsappBanner whatsapp={overview.whatsapp} canAdmin={role.canAdmin} onCheck={onCheck} checking={checking} />

      {manual && (
        <section aria-label="Descrição recusada pelo WhatsApp" className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="mb-2 text-[13px] font-medium text-amber-800">O WhatsApp não aceitou trocar a descrição sozinho. Copie o texto e cole em “Informações do grupo”.</p>
          <ManualDescriptionBox details={manual} idPrefix="gp" />
          <Button size="sm" variant="ghost" className="mt-2 h-11 md:h-8" onClick={() => setManual(null)}>Já colei, esconder</Button>
        </section>
      )}

      <section aria-labelledby="agora-title" className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="agora-title" className="text-[12px] font-semibold uppercase tracking-wide text-[#64748B]">O que fazer agora</h2>
          <HealthBadge code={action.code} />
        </div>
        <p className="text-[14px] text-[#0F172A]">
          {action.code === "UP_TO_DATE"
            ? "Tudo em dia neste grupo."
            : paused
              ? "Nenhuma loja deste grupo está no Premium. Ninguém é chamado até uma loja voltar ao plano."
              : `Faltam ${summary.belowTarget} pessoas para a meta e ${summary.candidatesNow} freelas perto das lojas podem ser chamados. Hoje cabem ${cap} convites.`}
        </p>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          {role.canAdmin && <PrimaryActionButton code={action.code} label={action.label} ctx={ctx} className="w-full md:w-auto" />}
          {primary.kind === "none" && !role.canAdmin && <p className="text-[13px] font-medium text-[#475569]">{primary.label}</p>}
          {also.length > 0 && (
            <p className="text-[13px] text-[#64748B]">Também: {also.map((a) => a.label).join(" · ")}</p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:grid-cols-2 md:grid-cols-4">
        <div>
          <StatNumber label="Membros no grupo" value={`${summary.members.inGroup} de ${summary.target}`} {...plainNumberHelp("inGroup", summary)} />
        </div>
        <StatNumber label="Convidados sem resposta" value={String(summary.members.invited)} {...plainNumberHelp("invited", summary)} />
        <StatNumber label="Candidatos perto agora" value={String(summary.candidatesNow)} {...plainNumberHelp("candidates", summary)} />
        <StatNumber label="Vagas com VIP" value={numRatioText(summary.vipFill30d)} {...numHelp(summary.vipFill30d)} />
      </div>

      <div role="tablist" aria-label="Seções do grupo" className="hidden flex-wrap gap-1 border-b border-[#E2E8F0] md:flex">
        {VIP_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            id={`tab-${s.id}`}
            aria-selected={section === s.id}
            aria-controls={`panel-${s.id}`}
            onClick={() => open(s.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] font-medium ${section === s.id ? "border-[#eca826] text-[#0F172A]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 md:gap-0">
        {VIP_SECTIONS.map((s) => {
          const isOpen = section === s.id;
          return (
            <section key={s.id} aria-label={s.label} className="md:contents">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`panel-${s.id}`}
                onClick={() => open(s.id)}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-left text-[14px] font-medium text-[#0F172A] md:hidden"
              >
                <span>{isOpen ? "▾" : "▸"} {s.label}</span>
                <span className="truncate text-[12px] font-normal text-[#64748B]">{summaries[s.id]}</span>
              </button>
              {isOpen && (
                <div id={`panel-${s.id}`} role="tabpanel" aria-labelledby={`tab-${s.id}`} className="md:pt-4">
                  {content[s.id]}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {showBar && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E8F0] bg-white p-3 md:hidden">
          <PrimaryActionButton code={action.code} label={action.label} ctx={ctx} className="!h-12 w-full" />
        </div>
      )}
    </div>
  );
}
