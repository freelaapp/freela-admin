"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { HelpCircle, Loader2, Maximize2, MessageCircle, RefreshCw, Search, Star, UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useMapEnabled } from "@/modules/admin/application/use-map-enabled";
import {
  getAdminMap,
  getMapContact,
  getMapNearby,
  getMapNearbyV2,
  type MapPerson,
  type MapVacancy,
} from "@/modules/admin/infrastructure/map-api";
import { NEARBY_ICON_COLOR, houseIconSvg, personIconSvg } from "@/modules/admin/application/map-icons";
import {
  AWAITING_CONFIRMATION_LABEL,
  AWAITING_CONFIRMATION_MARK,
  COUNTS_HELP,
  STATE_COLOR,
  STATE_LABEL,
  ROLE_COLOR,
  brtTime,
  buildMessage,
  countsLine,
  formatKm,
  groupReplacement,
  hasAwaitingConfirmationField,
  isAwaitingConfirmation,
  personRoleLabel,
  todayBrt,
  vacancyStateLabel,
  type ReplacementOrder,
} from "@/modules/admin/application/map-presentation";
import { ReplacementPanel } from "./_components/replacement-panel";
import { SupportSendDialog } from "../jobs/_components/support-send-dialog";
import { whatsappLink } from "../jobs/_components/support-messages";
import { LeafletMap } from "./_components/leaflet-map";
import { VacancyClockNote } from "@/lib/vacancy-clock-context";
import { formatRating } from "@/lib/rating";

/**
 * Mapa (pedido do Diego, 27/11/2026): as vagas do dia no mapa, com titular, suplentes e os
 * freelancers ativos em volta (só os da vaga selecionada, para não pesar). Clique na pessoa abre
 * o cartão com perfil e mensagem pronta; clique na vaga abre o "Detalhes da vaga" do quadro.
 */
/** Miniatura de ícone na legenda: o SVG vem de funções puras com cores fixas (sem dado do banco). */
function IconSwatch({ svg }: { svg: string }) {
  return <span aria-hidden className="mr-1 inline-block align-middle leading-none" dangerouslySetInnerHTML={{ __html: svg }} />;
}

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
  // ── Mapa v2 (lote da reunião de 30/11): só com o contador na resposta (a chave da API ligada) ──
  const [showCancelled, setShowCancelled] = useState(false);
  const [countsHelp, setCountsHelp] = useState(false);
  const [repor, setRepor] = useState(false);
  const [reporRaio, setReporRaio] = useState(15);
  const [reporCargo, setReporCargo] = useState(true);
  const [reporOrdem, setReporOrdem] = useState<ReplacementOrder>("near");
  const [destaque, setDestaque] = useState<string | null>(null);
  const [abaMobile, setAbaMobile] = useState<"lista" | "mapa">("lista");

  // O raio só vale depois de 400 ms parado: arrastar o controle não dispara uma busca por passo.
  useEffect(() => {
    const t = setTimeout(() => setRadiusApplied(radiusKm), 400);
    return () => clearTimeout(t);
  }, [radiusKm]);

  const query = useQuery({
    queryKey: ["admin", "map", date, city, showCancelled],
    queryFn: ({ signal }) =>
      getAdminMap(
        // As canceladas só são pedidas depois que a caixa aparece (o contador veio: mapa v2).
        { date, city: city || undefined, ...(showCancelled ? { includeCancelled: true } : {}) },
        signal,
      ),
    enabled: allowed && map.enabled,
    refetchInterval: 60_000,
  });
  const data = query.data;
  /** Mapa v2 ligado na API: a resposta traz o contador do dia. */
  const v2 = data?.counts !== undefined;

  const selectedVacancy = useMemo(
    () => (selectedId ? (data?.vacancies.find((v) => v.id === selectedId) ?? null) : null),
    [data, selectedId],
  );
  const selectedSemLocal = useMemo(
    () => (selectedId ? (data?.withoutLocation.find((v) => v.id === selectedId) ?? null) : null),
    [data, selectedId],
  );
  /** Modo reposição de verdade: pedido, mapa v2, vaga escolhida com localização e não cancelada. */
  const reporAtivo = repor && v2 && !!selectedVacancy && selectedVacancy.state !== "CANCELLED";

  // Freelancers em volta: só da vaga selecionada, sob demanda, e só para quem tem Freelancers.
  const nearbyQuery = useQuery({
    queryKey: ["admin", "map", "nearby", selectedId, radiusApplied],
    queryFn: ({ signal }) => getMapNearby(selectedId as string, radiusApplied, signal),
    enabled: allowed && map.enabled && canSeeFreelancers && !!selectedId && !reporAtivo,
    staleTime: 30_000,
  });
  // Modo reposição (mapa v2): por cargo antes do limite e com a relação de cada pessoa com a vaga.
  const reporQuery = useQuery({
    queryKey: ["admin", "map", "repor", selectedId, reporRaio, reporCargo],
    queryFn: ({ signal }) =>
      getMapNearbyV2(selectedId as string, { radiusKm: reporRaio, sameRole: reporCargo }, signal),
    enabled: allowed && map.enabled && canSeeFreelancers && reporAtivo,
    staleTime: 30_000,
  });
  const reporOrdenados = useMemo(
    () => groupReplacement(reporQuery.data?.people ?? [], reporOrdem).ordered,
    [reporQuery.data, reporOrdem],
  );
  const nearby = useMemo<MapPerson[]>(
    () => (reporAtivo ? reporOrdenados : (selectedId && nearbyQuery.data) || []),
    [reporAtivo, reporOrdenados, selectedId, nearbyQuery.data],
  );

  const resetSelection = useCallback(() => {
    setSelectedId(null);
    setPicked(null);
    setMessaging(false);
    setPhone(null);
    setPhoneError(null);
    setRepor(false);
    setDestaque(null);
  }, []);

  // Link direto da reposição (vaga, ações B3/B6/B22): `/mapa?vaga=<id>&dia=AAAA-MM-DD&repor=1`.
  // Lido de `window.location` num efeito (sem `useSearchParams`/Suspense), como o `?vaga=` das Vagas.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const vaga = q.get("vaga")?.trim();
    if (!vaga || !/^[A-Za-z0-9-]{1,64}$/.test(vaga)) return;
    const dia = q.get("dia")?.trim();
    if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) setDate(dia);
    setSelectedId(vaga);
    if (q.get("repor") === "1") setRepor(true);
    window.history.replaceState(null, "", window.location.pathname);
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
  const onSelectVacancy = useCallback(
    (id: string) => {
      // A cancelada abre só os detalhes (pela lista): não escolhe, não busca ninguém em volta.
      if (data?.vacancies.some((v) => v.id === id && v.state === "CANCELLED")) return;
      if (id !== selectedId) {
        setRepor(false);
        setDestaque(null);
      }
      setSelectedId(id);
      setPicked(null);
    },
    [data, selectedId],
  );
  const onSelectPerson = useCallback(
    (person: MapPerson, vacancy: MapVacancy) => {
      // Na reposição, o pino numerado aponta a linha da lista (onde estão os botões).
      if (reporAtivo && person.role === "NEARBY") {
        setDestaque(person.userId);
        setAbaMobile("lista");
        document.getElementById(`repor-${person.userId}`)?.scrollIntoView?.({ block: "nearest" });
        return;
      }
      setSelectedId(vacancy.id);
      setPicked({ person, vacancy });
      setPhone(person.phone);
      setPhoneError(null);
    },
    [reporAtivo],
  );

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
  // Mapa v2: as canceladas (só com a caixa marcada) vão para uma seção própria no fim da lista.
  const ativas = useMemo(() => vacancies.filter((v) => v.state !== "CANCELLED"), [vacancies]);
  const semLocalAtivas = useMemo(
    () => (data?.withoutLocation ?? []).filter((v) => v.state !== "CANCELLED"),
    [data],
  );
  const canceladas = useMemo(
    () => [...vacancies, ...(data?.withoutLocation ?? [])].filter((v) => v.state === "CANCELLED"),
    [vacancies, data],
  );
  const comTurnoAcabado = useMemo(
    () => hasAwaitingConfirmationField([...vacancies, ...(data?.withoutLocation ?? [])]),
    [vacancies, data],
  );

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
        <strong>{v.title}</strong> · {brtTime(v.startTime)}{v.tzShiftMinutes ? <> <VacancyClockNote tzShiftMinutes={v.tzShiftMinutes} /></> : null}
        <div className="text-xs text-[#64748B]">
          {v.contractorName ?? "Empresa"} · {v.neighborhood ?? v.city ?? "sem endereço"} ·{" "}
          {isAwaitingConfirmation(v) ? (
            <span className="font-semibold text-[#b45309]">
              {AWAITING_CONFIRMATION_MARK} {vacancyStateLabel(v)}
            </span>
          ) : (
            vacancyStateLabel(v)
          )}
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
        {v.id === selectedId && canSeeFreelancers && !reporAtivo && (
          <span className="text-[#64748B]">{nearbyQuery.isFetching ? "buscando freelancers em volta…" : `${nearby.length} freelancers em volta`}</span>
        )}
        {/* Mapa v2: o modo reposição a partir da vaga escolhida. */}
        {v2 && located && v.id === selectedId && v.state !== "CANCELLED" && canSeeFreelancers && (
          <button
            type="button"
            onClick={() => {
              setRepor(true);
              setPicked(null);
              setAbaMobile("lista");
            }}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 font-semibold text-[#1d1d1b]"
          >
            <Search className="h-3 w-3" aria-hidden />
            Achar substituto
          </button>
        )}
      </div>
      {v2 && !located && v.state !== "CANCELLED" && (
        <p className="mt-1 text-xs text-[#b45309]">Sem localização · confira o endereço</p>
      )}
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
        <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[#475569]">
          <span data-testid="legenda-vaga" className="font-medium text-[#0F172A]">
            <IconSwatch svg={houseIconSvg({ color: "#64748b", size: 16, label: "Vaga" })} />Casinha = vaga (cor = situação):
          </span>
          {(Object.keys(STATE_LABEL) as (keyof typeof STATE_LABEL)[])
            // "Cancelada" só existe no mapa v2 (com a caixa "Mostrar canceladas").
            .filter((k) => k !== "CANCELLED" || v2)
            .map((k) => (
            <span key={k}><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[k] }} />{STATE_LABEL[k]}</span>
          ))}
          {/* Lote de 01/12, item 1: só quando a API manda o campo. Mesma cor do "Em andamento". */}
          {comTurnoAcabado && (
            <span data-testid="legenda-turno-acabou">
              <i
                className="mr-1 inline-flex h-3 w-3 items-center justify-center rounded-full align-[-1px] text-[9px] font-bold not-italic leading-none text-white"
                style={{ background: STATE_COLOR.IN_PROGRESS }}
                aria-hidden
              >
                {AWAITING_CONFIRMATION_MARK}
              </i>
              {AWAITING_CONFIRMATION_LABEL}
            </span>
          )}
          <span data-testid="legenda-titular"><IconSwatch svg={personIconSvg({ color: ROLE_COLOR.TITULAR, size: 16, badge: "T", label: "Titular" })} />Titular (T)</span>
          <span data-testid="legenda-suplente"><IconSwatch svg={personIconSvg({ color: ROLE_COLOR.RESERVE, size: 16, badge: "R1", label: "Suplente" })} />Suplentes (R1, R2)</span>
          <span data-testid="legenda-em-volta"><IconSwatch svg={personIconSvg({ color: NEARBY_ICON_COLOR, size: 14, label: "Freelancer por perto" })} />Freelancer por perto</span>
        </div>
      </div>
      {v2 && data?.counts && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <p data-testid="contador-do-dia" className="relative flex items-center gap-1.5 font-medium text-[#0F172A]">
            {countsLine(data.counts, city || null)}
            <button
              type="button"
              aria-label="O que o contador conta"
              aria-expanded={countsHelp}
              onClick={() => setCountsHelp((x) => !x)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9]"
            >
              <HelpCircle className="h-4 w-4" aria-hidden />
            </button>
            {countsHelp && (
              <span
                role="note"
                className="absolute left-0 top-full z-[600] mt-1 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs font-normal text-[#334155] shadow-lg"
              >
                {COUNTS_HELP}
              </span>
            )}
          </p>
          <label className="inline-flex min-h-9 items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={showCancelled}
              disabled={data.counts.cancelled === 0 && !showCancelled}
              onChange={(e) => setShowCancelled(e.target.checked)}
            />
            Mostrar canceladas ({data.counts.cancelled})
          </label>
        </div>
      )}
      {query.isError && (
        <p className="mb-2 text-sm text-red-600">
          Não foi possível carregar o mapa. Verifique a conexão e tente de novo.{" "}
          <button type="button" className="font-semibold underline" onClick={() => query.refetch()}>
            Tentar de novo
          </button>
        </p>
      )}
      {data?.truncated && <p className="mb-2 text-xs text-amber-700">Há mais vagas neste dia do que o mapa mostra.</p>}
      {/* Reposição no celular: abas Lista (aberta) e Mapa — pinos juntos não se clicam em 360 px. */}
      {reporAtivo && (
        <div className="mb-2 flex gap-2 lg:hidden" role="tablist" aria-label="Reposição">
          {(["lista", "mapa"] as const).map((aba) => (
            <button
              key={aba}
              type="button"
              role="tab"
              aria-selected={abaMobile === aba}
              onClick={() => setAbaMobile(aba)}
              className={`min-h-11 flex-1 rounded-md border text-sm font-semibold ${
                abaMobile === aba ? "border-[#1d1d1b] bg-[#1d1d1b] text-white" : "border-[#E2E8F0] bg-white"
              }`}
            >
              {aba === "lista" ? "Lista" : "Mapa"}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <div
          data-testid="map-frame"
          className={`relative isolate z-0 h-[60vh] overflow-hidden rounded-xl border border-[#E2E8F0] lg:block lg:h-[72vh] ${
            reporAtivo && abaMobile === "lista" ? "hidden" : ""
          }`}
        >
          <LeafletMap
            vacancies={vacancies}
            nearby={nearby}
            selectedId={selectedId}
            // Novo dia, nova cidade ou "Ver todas" = enquadrar de novo. A recarga de 60 s não muda a chave.
            fitKey={`${date}|${city}|${fitRound}|${showCancelled ? "c" : ""}`}
            onSelectVacancy={onSelectVacancy}
            onSelectPerson={onSelectPerson}
            numbered={reporAtivo}
            houseId={reporAtivo ? selectedId : null}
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
                    {p.averageRating !== null ? `${formatRating(p.averageRating)} (${p.totalRatings})` : "sem avaliações"}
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
        <aside
          className={`max-h-[60vh] overflow-y-auto lg:block lg:max-h-[72vh] ${
            reporAtivo && abaMobile === "mapa" ? "hidden" : ""
          }`}
        >
          {reporAtivo && selectedVacancy ? (
            <ReplacementPanel
              key={selectedVacancy.id}
              vacancy={selectedVacancy}
              canSeeFreelancers={canSeeFreelancers}
              radiusKm={reporRaio}
              onRadius={setReporRaio}
              sameRole={reporCargo}
              onSameRole={setReporCargo}
              order={reporOrdem}
              onOrder={setReporOrdem}
              onExit={() => {
                setRepor(false);
                setDestaque(null);
              }}
              query={reporQuery}
              highlightUserId={destaque}
            />
          ) : (
            <>
              {repor && v2 && selectedSemLocal && (
                <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">
                  Esta vaga não tem localização no mapa. Confira o endereço na vaga.{" "}
                  <Link className="font-semibold underline" href={`/jobs?vaga=${encodeURIComponent(selectedSemLocal.id)}`}>
                    Detalhes da vaga
                  </Link>
                </p>
              )}
              {query.isLoading && <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-[#eca826]" />}
              {data && ativas.length === 0 && (
                <p className="text-sm text-[#64748B]">
                  {!v2
                    ? "Nenhuma vaga com localização neste dia."
                    : data.counts?.total === 0
                      ? "Nenhuma vaga neste dia. Troque o dia acima."
                      : (data.counts?.cancelled ?? 0) > 0 &&
                          (data.counts?.onMap ?? 0) === 0 &&
                          (data.counts?.withoutLocation ?? 0) === 0
                        ? `Nenhuma vaga ativa neste dia. Marque "Mostrar canceladas" para ver as ${data.counts?.cancelled} canceladas.`
                        : semLocalAtivas.length > 0
                          ? `Nenhuma vaga com localização neste dia. ${semLocalAtivas.length} estão sem localização: veja a lista ao lado.`
                          : "Nenhuma vaga com localização neste dia."}
                </p>
              )}
              <ul className="space-y-2">{ativas.map((v) => renderVacancy(v, true))}</ul>
              {data && semLocalAtivas.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-[#94A3B8]">Sem localização</h3>
                  <ul className="space-y-2">{semLocalAtivas.map((v) => renderVacancy(v, false))}</ul>
                </>
              )}
              {canceladas.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-[#94A3B8]">
                    Canceladas ({canceladas.length})
                  </h3>
                  <ul className="space-y-2" data-testid="lista-canceladas">
                    {canceladas.map((v) => (
                      <li key={v.id} className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-2.5 text-sm text-[#4B5563]">
                        <span aria-hidden className="mr-1.5 font-bold">×</span>
                        <strong>{v.title}</strong> · {brtTime(v.startTime)}{v.tzShiftMinutes ? <> <VacancyClockNote tzShiftMinutes={v.tzShiftMinutes} /></> : null} · Cancelada
                        <div className="text-xs">
                          {v.contractorName ?? "Empresa"} ·{" "}
                          <Link className="font-medium text-[#b45309] underline" href={`/jobs?vaga=${encodeURIComponent(v.id)}`}>
                            Detalhes da vaga
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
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
