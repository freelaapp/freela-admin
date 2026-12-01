"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Maximize2, MessageCircle, RefreshCw, Star, UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useMapEnabled } from "@/modules/admin/application/use-map-enabled";
import {
  getAdminMap,
  getMapContact,
  getMapNearby,
  type MapPerson,
  type MapVacancy,
} from "@/modules/admin/infrastructure/map-api";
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
  const { hasPermission } = useAuth();
  const canSeeFreelancers = hasPermission("FREELANCERS");
  const map = useMapEnabled(allowed);
  const [date, setDate] = useState(() => todayBrt());
  const [city, setCity] = useState("");
  const [radiusKm, setRadiusKm] = useState(15);
  const [radiusApplied, setRadiusApplied] = useState(15);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Cada "Ver todas" muda a chave e o mapa volta a enquadrar todos os pinos (ver `fitKey`).
  const [fitRound, setFitRound] = useState(0);
  const [picked, setPicked] = useState<{ person: MapPerson; vacancy: MapVacancy } | null>(null);
  const [messaging, setMessaging] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // O raio só vale depois de 400 ms parado: arrastar o controle não dispara uma busca por passo.
  useEffect(() => {
    const t = setTimeout(() => setRadiusApplied(radiusKm), 400);
    return () => clearTimeout(t);
  }, [radiusKm]);

  const query = useQuery({
    queryKey: ["admin", "map", date, city],
    queryFn: ({ signal }) => getAdminMap({ date, city: city || undefined }, signal),
    enabled: allowed && map.enabled,
    refetchInterval: 60_000,
  });
  const data = query.data;

  // Freelancers em volta: só da vaga selecionada, sob demanda, e só para quem tem Freelancers.
  const nearbyQuery = useQuery({
    queryKey: ["admin", "map", "nearby", selectedId, radiusApplied],
    queryFn: ({ signal }) => getMapNearby(selectedId as string, radiusApplied, signal),
    enabled: allowed && map.enabled && canSeeFreelancers && !!selectedId,
    staleTime: 30_000,
  });
  const nearby = useMemo(() => (selectedId && nearbyQuery.data) || [], [selectedId, nearbyQuery.data]);

  const resetSelection = useCallback(() => {
    setSelectedId(null);
    setPicked(null);
    setMessaging(false);
    setPhone(null);
    setPhoneError(null);
  }, []);
  // Outro dia = outra lista: cidade, vaga selecionada e cartão da pessoa do dia anterior saem.
  const onDateChange = useCallback(
    (value: string) => {
      if (!value) return;
      setDate(value);
      setCity("");
      resetSelection();
    },
    [resetSelection],
  );
  // "Ver todas": tira a vaga escolhida (e o cartão da pessoa) e enquadra todos os pinos do dia.
  const showAll = useCallback(() => {
    resetSelection();
    setFitRound((n) => n + 1);
  }, [resetSelection]);
  const onSelectVacancy = useCallback((id: string) => {
    setSelectedId(id);
    setPicked(null);
  }, []);
  const onSelectPerson = useCallback((person: MapPerson, vacancy: MapVacancy) => {
    setSelectedId(vacancy.id);
    setPicked({ person, vacancy });
    setPhone(person.phone);
    setPhoneError(null);
  }, []);

  // O telefone de quem está em volta só é pedido aqui, na hora de mandar mensagem.
  const startMessage = async () => {
    if (!picked) return;
    setPhoneError(null);
    let ph = picked.person.phone;
    if (!ph && picked.person.role === "NEARBY") {
      setPhoneLoading(true);
      try {
        ph = await getMapContact(picked.vacancy.id, picked.person.userId);
      } catch {
        setPhoneError("Não foi possível buscar o telefone deste freelancer.");
        return;
      } finally {
        setPhoneLoading(false);
      }
    }
    setPhone(ph);
    setMessaging(true);
  };
  const vacancies = useMemo(() => data?.vacancies ?? [], [data]);

  if (isChecking || !allowed || map.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  if (!map.enabled) {
    return (
      <div>
        <PageHeader title="Mapa" description="Vagas do dia, quem está nelas e os freelancers ativos em volta." />
        <p className="text-sm text-[#64748B]" data-testid="map-disabled">O mapa está desligado no momento.</p>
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
        {v.id === selectedId && canSeeFreelancers && (
          <span className="text-[#64748B]">{nearbyQuery.isFetching ? "buscando freelancers em volta…" : `${nearby.length} freelancers em volta`}</span>
        )}
      </div>
    </li>
  );

  const p = picked?.person;
  // Titular e suplente já trazem telefone; quem está em volta só ganha o telefone ao clicar.
  const canMessage = !!p && (p.role === "NEARBY" || !!p.phone);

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
          <input type="date" value={date} onChange={(e) => onDateChange(e.target.value)} className="rounded-md border border-[#E2E8F0] px-2 py-1.5" />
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
        <div data-testid="map-frame" className="relative isolate z-0 h-[60vh] overflow-hidden rounded-xl border border-[#E2E8F0] lg:h-[72vh]">
          <LeafletMap
            vacancies={vacancies}
            nearby={nearby}
            selectedId={selectedId}
            // Novo dia, nova cidade ou "Ver todas" = enquadrar de novo. A recarga de 60 s não muda a chave.
            fitKey={`${date}|${city}|${fitRound}`}
            onSelectVacancy={onSelectVacancy}
            onSelectPerson={onSelectPerson}
          />
          <button
            type="button"
            onClick={showAll}
            className="absolute right-3 top-3 z-[500] inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#1d1d1b] shadow-sm hover:bg-[#f7f7f7]"
            title="Tira a vaga escolhida e mostra todas as vagas do dia no mapa"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Ver todas
          </button>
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
                {/* A ficha do freelancer exige a permissão Freelancers; sem ela o link cairia no dashboard. */}
                {canSeeFreelancers && (
                  <Link href={`/engajamento/freelancer/${encodeURIComponent(p.userId)}`} className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium">
                    Abrir perfil
                  </Link>
                )}
                <Button size="sm" onClick={startMessage} disabled={!canMessage || phoneLoading}>
                  <MessageCircle className="mr-1 h-3.5 w-3.5" />
                  {phoneLoading ? "Buscando telefone…" : "Mandar mensagem"}
                </Button>
              </div>
              {!canMessage && <p className="mt-1 text-[11px] text-red-600">Sem telefone válido para este freelancer.</p>}
              {phoneError && <p className="mt-1 text-[11px] text-red-600">{phoneError}</p>}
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
          telefone={phone}
          textoInicial={buildMessage(p, picked.vacancy)}
          // O mapa só abre o WhatsApp (wa.me): o texto não promete envio pela plataforma.
          cabecalho="Mensagem pelo WhatsApp"
          rotuloEnviar="Abrir no WhatsApp"
          ocultarLinkWhatsapp
          onEnviar={async (texto) => {
            const link = whatsappLink(phone, texto);
            if (!link) throw new Error("Este freelancer não tem telefone válido.");
            window.open(link, "_blank", "noopener,noreferrer");
          }}
          onClose={() => setMessaging(false)}
        />
      )}
    </div>
  );
}
