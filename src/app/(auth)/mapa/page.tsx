"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MessageCircle, RefreshCw, Star, UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { getAdminMap, type MapPerson, type MapVacancy } from "@/modules/admin/infrastructure/map-api";
import {
  STATE_COLOR,
  STATE_LABEL,
  ROLE_COLOR,
  brtTime,
  buildMessage,
  formatKm,
  personRoleLabel,
  todayBrt,
} from "@/modules/admin/application/map-presentation";
import { SupportSendDialog } from "../jobs/_components/support-send-dialog";
import { whatsappLink } from "../jobs/_components/support-messages";
import { LeafletMap } from "./_components/leaflet-map";

/**
 * Mapa (pedido do Diego, 27/11/2026): as vagas do dia no mapa, com titular, suplentes e os
 * freelancers ativos em volta (só os da vaga selecionada, para não pesar). Clique na pessoa abre
 * o cartão com perfil e mensagem pronta; clique na vaga abre o "Detalhes da vaga" do quadro.
 */
export default function MapaPage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const [date, setDate] = useState(() => todayBrt());
  const [city, setCity] = useState("");
  const [radiusKm, setRadiusKm] = useState(15);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ person: MapPerson; vacancy: MapVacancy } | null>(null);
  const [messaging, setMessaging] = useState(false);

  const query = useQuery({
    queryKey: ["admin", "map", date, city, radiusKm],
    queryFn: () => getAdminMap({ date, city: city || undefined, radiusKm }),
    enabled: allowed,
    refetchInterval: 60_000,
  });
  const data = query.data;

  const onSelectVacancy = useCallback((id: string) => {
    setSelectedId(id);
    setPicked(null);
  }, []);
  const onSelectPerson = useCallback((person: MapPerson, vacancy: MapVacancy) => {
    setSelectedId(vacancy.id);
    setPicked({ person, vacancy });
  }, []);
  const vacancies = useMemo(() => data?.vacancies ?? [], [data]);

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  const renderVacancy = (v: MapVacancy, located: boolean) => (
    <li key={v.id} className={`rounded-lg border p-2.5 text-sm ${v.id === selectedId ? "border-[#eca826] bg-amber-50" : "border-[#E2E8F0] bg-white"}`}>
      <button type="button" className="w-full text-left" onClick={() => located && onSelectVacancy(v.id)}>
        <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[v.state] }} />
        <strong>{v.title}</strong> · {brtTime(v.startTime)}
        <div className="text-xs text-[#64748B]">
          {v.contractorName ?? "Empresa"} · {v.neighborhood ?? v.city ?? "sem endereço"} · {STATE_LABEL[v.state]}
        </div>
      </button>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <Link className="font-medium text-[#b45309] underline" href={`/jobs?vaga=${encodeURIComponent(v.id)}`}>
          Detalhes da vaga
        </Link>
        {[...v.titulars, ...v.reserves].map((p) => (
          <button
            key={`${p.role}-${p.userId}`}
            type="button"
            className="underline"
            style={{ color: ROLE_COLOR[p.role] }}
            onClick={() => onSelectPerson(p, v)}
          >
            {personRoleLabel(p)}: {p.name ?? "—"} ({formatKm(p)})
          </button>
        ))}
        {v.id === selectedId && <span className="text-[#64748B]">{v.nearby.length} freelancers em volta</span>}
      </div>
    </li>
  );

  const p = picked?.person;
  const wa = p && picked ? whatsappLink(p.phone, buildMessage(p, picked.vacancy)) : null;

  return (
    <div>
      <PageHeader
        title="Mapa"
        description="Vagas do dia, quem está nelas e os freelancers ativos em volta."
        action={
          <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          Dia do serviço
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="rounded-md border border-[#E2E8F0] px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          Cidade
          <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-md border border-[#E2E8F0] px-2 py-1.5">
            <option value="">Todas</option>
            {(data?.cities ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Raio em volta: {radiusKm} km
          <input type="range" min={1} max={50} value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} />
        </label>
        <div className="flex flex-wrap gap-3 text-xs text-[#475569]">
          {(Object.keys(STATE_LABEL) as (keyof typeof STATE_LABEL)[]).map((k) => (
            <span key={k}><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[k] }} />{STATE_LABEL[k]}</span>
          ))}
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: ROLE_COLOR.TITULAR }} />Titular</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: ROLE_COLOR.RESERVE }} />Suplentes</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: ROLE_COLOR.NEARBY }} />Em volta</span>
        </div>
      </div>
      {query.isError && <p className="mb-2 text-sm text-red-600">Não foi possível carregar o mapa.</p>}
      {data?.truncated && <p className="mb-2 text-xs text-amber-700">Há mais vagas neste dia do que o mapa mostra.</p>}
      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <div className="relative h-[60vh] overflow-hidden rounded-xl border border-[#E2E8F0] lg:h-[72vh]">
          <LeafletMap vacancies={vacancies} selectedId={selectedId} onSelectVacancy={onSelectVacancy} onSelectPerson={onSelectPerson} />
          {p && picked && (
            <div className="absolute bottom-3 left-3 right-3 z-[500] rounded-xl border border-[#E2E8F0] bg-white p-3 text-sm shadow-lg sm:right-auto sm:w-80" data-testid="person-card">
              <div className="flex items-center gap-3">
                {p.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
                ) : (
                  <UserRound className="h-12 w-12 rounded-full bg-slate-100 p-2 text-slate-400" />
                )}
                <div className="min-w-0">
                  <div className="truncate font-semibold">{p.name ?? "Freelancer"}</div>
                  <div className="flex items-center gap-1 text-xs text-[#64748B]">
                    <Star className="h-3 w-3 text-amber-500" />
                    {p.averageRating !== null ? `${p.averageRating.toFixed(1)} (${p.totalRatings})` : "sem avaliações"}
                    {" · "}{p.city ?? "cidade não informada"}
                  </div>
                </div>
                <button type="button" className="ml-auto text-xs text-[#64748B]" onClick={() => setPicked(null)}>Fechar</button>
              </div>
              <div className="mt-2 text-xs text-[#475569]">
                {personRoleLabel(p)} na vaga {picked.vacancy.title} · {formatKm(p)} da vaga
              </div>
              <div className="mt-2 flex gap-2">
                <Link href={`/engajamento/freelancer/${encodeURIComponent(p.userId)}`} className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium">
                  Abrir perfil
                </Link>
                <Button size="sm" onClick={() => setMessaging(true)} disabled={!wa}>
                  <MessageCircle className="mr-1 h-3.5 w-3.5" />
                  Mandar mensagem
                </Button>
              </div>
              {!wa && <p className="mt-1 text-[11px] text-red-600">Sem telefone válido para este freelancer.</p>}
            </div>
          )}
        </div>
        <aside className="max-h-[60vh] overflow-y-auto lg:max-h-[72vh]">
          {query.isLoading && <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-[#eca826]" />}
          {data && vacancies.length === 0 && <p className="text-sm text-[#64748B]">Nenhuma vaga com localização neste dia.</p>}
          <ul className="space-y-2">{vacancies.map((v) => renderVacancy(v, true))}</ul>
          {data && data.withoutLocation.length > 0 && (
            <>
              <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-[#94A3B8]">Sem localização</h3>
              <ul className="space-y-2">{data.withoutLocation.map((v) => renderVacancy(v, false))}</ul>
            </>
          )}
        </aside>
      </div>
      {messaging && p && picked && (
        <SupportSendDialog
          titulo={`Chamar ${p.name ?? "freelancer"}`}
          destinatarioRotulo={`Freelancer · ${p.name ?? ""}`}
          telefone={p.phone}
          textoInicial={buildMessage(p, picked.vacancy)}
          onEnviar={async (texto) => {
            const link = whatsappLink(p.phone, texto);
            if (!link) throw new Error("Este freelancer não tem telefone válido.");
            window.open(link, "_blank", "noopener,noreferrer");
          }}
          onClose={() => setMessaging(false)}
        />
      )}
    </div>
  );
}
