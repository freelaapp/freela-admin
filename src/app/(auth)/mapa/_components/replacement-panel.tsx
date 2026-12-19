"use client";

import { VacancyClockNote } from "@/lib/vacancy-clock-context";
import { useRef, useState } from "react";
import Link from "next/link";
import { Copy, MessageCircle, Phone, UserRound } from "lucide-react";

import { CandidateProfileDialog } from "@/components/admin/vacancy/candidate-profile-dialog";
import {
  brtTime,
  buildReplacementMessage,
  dayPhrase,
  groupReplacement,
  profileAsCandidacy,
  relationBadge,
  replacementFacts,
  replacementTitle,
  rolesLine,
  type ReplacementOrder,
} from "@/modules/admin/application/map-presentation";
import {
  getMapContact,
  getMapProfile,
  type MapFreelancerProfile,
  type MapNearbyPerson,
  type MapNearbyV2,
  type MapVacancy,
} from "@/modules/admin/infrastructure/map-api";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import { SupportSendDialog } from "../../jobs/_components/support-send-dialog";
import { whatsappLink } from "../../jobs/_components/support-messages";

/**
 * Modo reposição do mapa (lote da reunião de 30/11; telas.md c.2): achar rápido quem pode pegar a
 * vaga. Faixa "Repor freelancer" (raio, só o cargo, ordem), a lista em três grupos numerados na
 * mesma ordem dos pinos, e por pessoa WhatsApp, Ligar e Perfil.
 *
 * O telefone só é buscado no clique (regra de 29/11; com o mapa v2 a API registra quem viu) e fica
 * guardado enquanto a reposição desta vaga estiver aberta — um clique a mais não vira outro registro.
 */

export const RADIUS_OPTIONS = [5, 15, 30] as const;

const BTN =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#1d1d1b] hover:bg-[#f7f7f7] disabled:opacity-60 sm:min-h-8";

export interface ReplacementPanelProps {
  vacancy: MapVacancy;
  canSeeFreelancers: boolean;
  radiusKm: number;
  onRadius: (km: number) => void;
  sameRole: boolean;
  onSameRole: (on: boolean) => void;
  order: ReplacementOrder;
  onOrder: (o: ReplacementOrder) => void;
  onExit: () => void;
  query: { data?: MapNearbyV2; isLoading: boolean; isError: boolean; refetch: () => void };
  /** Pessoa destacada pelo clique no pino. */
  highlightUserId: string | null;
}

/** Cabeçalho de grupo ("JÁ SE CANDIDATARAM (2)"). */
function Grupo({ titulo, n }: { titulo: string; n: number }) {
  return (
    <h4 className="mt-3 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
      {titulo} ({n})
    </h4>
  );
}

export function ReplacementPanel(props: ReplacementPanelProps) {
  const { vacancy: v } = props;
  // Telefones já buscados nesta reposição (por usuário). Some ao trocar de vaga (o componente remonta).
  const phones = useRef(new Map<string, string | null>());
  const [busy, setBusy] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [calling, setCalling] = useState<{ person: MapNearbyPerson; phone: string } | null>(null);
  const [messaging, setMessaging] = useState<{ person: MapNearbyPerson; phone: string | null } | null>(null);
  const [profile, setProfile] = useState<MapFreelancerProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const phoneOf = async (userId: string, context: "MAP_NEARBY" | "MAP_PROFILE"): Promise<string | null> => {
    if (phones.current.has(userId)) return phones.current.get(userId) ?? null;
    let phone: string | null;
    try {
      phone = (await getMapContact(v.id, userId, context)) || null;
    } catch (error) {
      // 404 MAP_CONTACT_NOT_FOUND = a pessoa não tem telefone válido no cadastro (não é falha).
      const e = apiErrorOf(error);
      if (e.status !== 404 || e.code !== "MAP_CONTACT_NOT_FOUND") throw error;
      phone = null;
    }
    phones.current.set(userId, phone);
    return phone;
  };

  const withPhone = async (p: MapNearbyPerson, then: (phone: string | null) => void) => {
    setBusy(p.userId);
    setPhoneError(null);
    try {
      then(await phoneOf(p.userId, "MAP_NEARBY"));
    } catch {
      setPhoneError(p.userId);
    } finally {
      setBusy(null);
    }
  };

  const openProfile = async (p: MapNearbyPerson) => {
    setBusy(`perfil-${p.userId}`);
    setProfileError(null);
    try {
      setProfile(await getMapProfile(v.id, p.userId));
    } catch {
      setProfileError(p.userId);
    } finally {
      setBusy(null);
    }
  };

  const cargo = v.title;
  const quando = `${dayPhrase(v.startTime, new Date(), v.tzShiftMinutes)}, ${brtTime(v.startTime)} às ${brtTime(v.endTime)}`;
  const titular = v.titulars[0]?.name ?? null;

  const faixa = (
    <div data-testid="faixa-reposicao" className="rounded-xl border border-[#E2E8F0] bg-white p-3 text-sm">
      <p className="font-semibold text-[#0F172A]">Repor freelancer</p>
      <p className="text-[#334155]">
        {cargo} · {v.contractorName ?? "Empresa"} · {quando}
        {v.tzShiftMinutes ? <> <VacancyClockNote tzShiftMinutes={v.tzShiftMinutes} /></> : null}
      </p>
      <p className="text-xs text-[#64748B]">{titular ? `Titular: ${titular}` : "Vaga sem titular"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Raio da busca">
        <span className="text-xs text-[#64748B]">Raio:</span>
        {RADIUS_OPTIONS.map((km) => (
          <button
            key={km}
            type="button"
            aria-pressed={props.radiusKm === km}
            onClick={() => props.onRadius(km)}
            className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${
              props.radiusKm === km ? "border-[#1d1d1b] bg-[#1d1d1b] text-white" : "border-[#E2E8F0] bg-white"
            }`}
          >
            {km} km
          </button>
        ))}
        <label className="ml-1 inline-flex min-h-9 items-center gap-1.5 text-xs">
          <input type="checkbox" checked={props.sameRole} onChange={(e) => props.onSameRole(e.target.checked)} />
          Só {cargo}
        </label>
        <label className="inline-flex items-center gap-1.5 text-xs">
          Ordem:
          <select
            value={props.order}
            onChange={(e) => props.onOrder(e.target.value as ReplacementOrder)}
            className="rounded-md border border-[#E2E8F0] px-2 py-1"
          >
            <option value="near">Mais perto</option>
            <option value="rating">Melhor nota</option>
          </select>
        </label>
        <button type="button" onClick={props.onExit} className={`${BTN} ml-auto`}>
          Sair da reposição
        </button>
      </div>
    </div>
  );

  if (!props.canSeeFreelancers) {
    return (
      <div className="space-y-2">
        {faixa}
        <p className="text-sm text-[#64748B]">Para ver os freelancers em volta, peça acesso à área Freelancers.</p>
      </div>
    );
  }

  const q = props.query;
  const people = q.data?.people ?? [];
  const groups = groupReplacement(people, props.order);
  const numero = new Map(groups.ordered.map((p, i) => [p.userId, i + 1]));
  const roleFiltered = props.sameRole && (q.data?.roleFilterApplied ?? true);

  const linha = (p: MapNearbyPerson) => {
    const gone = groups.gone.includes(p);
    const selo = relationBadge(p);
    return (
      <li
        key={p.userId}
        id={`repor-${p.userId}`}
        data-testid="linha-reposicao"
        className={`rounded-lg border p-2.5 text-sm ${
          props.highlightUserId === p.userId ? "border-[#eca826] bg-amber-50" : "border-[#E2E8F0] bg-white"
        } ${gone || p.roleMatch === "NO_ROLE_REGISTERED" ? "opacity-80" : ""}`}
      >
        <div className="flex items-start gap-2">
          <span
            aria-hidden
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
              gone ? "bg-[#9ca3af]" : "bg-[#475569]"
            }`}
          >
            {gone ? "×" : numero.get(p.userId)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#0F172A]">
              <span className="sr-only">{numero.get(p.userId)}. </span>
              {p.name ?? "Freelancer"}
            </p>
            <p className="text-xs text-[#475569]">{replacementFacts(p)}</p>
            <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
              {p.hasVideo && <span className="rounded bg-[#EFF6FF] px-1.5 py-px font-semibold text-[#1E40AF]">Tem vídeo</span>}
              {p.roleMatch === "NO_ROLE_REGISTERED" && (
                <span className="rounded bg-[#F1F5F9] px-1.5 py-px font-semibold text-[#475569]">Sem cargo marcado</span>
              )}
              {selo && (
                <span className={`rounded px-1.5 py-px font-semibold ${gone ? "bg-[#F3F4F6] text-[#4B5563]" : "bg-[#FEF3C7] text-[#92400E]"}`}>
                  {selo}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy === p.userId}
            onClick={() => withPhone(p, (phone) => phone && setMessaging({ person: p, phone }))}
            className={BTN}
            aria-label={`WhatsApp de ${p.name ?? "freelancer"}`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            {busy === p.userId ? "Buscando telefone…" : "WhatsApp"}
          </button>
          <button
            type="button"
            disabled={busy === p.userId}
            onClick={() => withPhone(p, (phone) => phone && setCalling({ person: p, phone }))}
            className={BTN}
            aria-label={`Ligar para ${p.name ?? "freelancer"}`}
          >
            <Phone className="h-3.5 w-3.5" aria-hidden />
            Ligar
          </button>
          <button
            type="button"
            disabled={busy === `perfil-${p.userId}`}
            onClick={() => openProfile(p)}
            className={BTN}
            aria-label={`Perfil de ${p.name ?? "freelancer"}`}
          >
            <UserRound className="h-3.5 w-3.5" aria-hidden />
            Perfil
          </button>
        </div>
        {phones.current.get(p.userId) === null && phones.current.has(p.userId) && (
          <p className="mt-1 text-xs text-[#64748B]">Sem telefone no cadastro.</p>
        )}
        {phoneError === p.userId && (
          <p className="mt-1 text-xs text-red-700" role="alert">
            Não foi possível buscar o telefone deste freelancer.{" "}
            <button type="button" className="font-semibold underline" onClick={() => withPhone(p, () => undefined)}>
              Tentar de novo
            </button>
          </p>
        )}
        {profileError === p.userId && (
          <p className="mt-1 text-xs text-red-700" role="alert">
            Não foi possível abrir o perfil deste freelancer.
          </p>
        )}
        {calling?.person.userId === p.userId && (
          <div data-testid="caixa-ligar" className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-[#F8FAFC] p-2 text-sm">
            <span className="font-semibold tabular-nums">{calling.phone}</span>
            <button
              type="button"
              className={BTN}
              onClick={() => void navigator.clipboard?.writeText(calling.phone).catch(() => undefined)}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden />
              Copiar
            </button>
            <a href={`tel:${calling.phone}`} className={BTN}>
              <Phone className="h-3.5 w-3.5" aria-hidden />
              Ligar
            </a>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-2">
      {faixa}
      {q.isLoading ? (
        <div aria-busy="true">
          <p className="text-sm text-[#64748B]">
            Buscando freelancers de {cargo} perto de {v.contractorName ?? "a vaga"}…
          </p>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="mt-2 h-14 animate-pulse rounded-lg bg-[#F1F5F9]" />
          ))}
        </div>
      ) : q.isError ? (
        <p className="text-sm text-red-700" role="alert">
          Não foi possível buscar os freelancers. Verifique a conexão e tente de novo.{" "}
          <button type="button" className="font-semibold underline" onClick={q.refetch}>
            Tentar de novo
          </button>
        </p>
      ) : people.length === 0 ? (
        roleFiltered || props.radiusKm < 30 ? (
          <div className="text-sm text-[#64748B]">
            <p>
              {roleFiltered
                ? `Nenhum freelancer de ${cargo} a até ${props.radiusKm} km.`
                : `Nenhum freelancer ativo a até ${props.radiusKm} km deste local.`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {props.radiusKm < 30 && (
                <button type="button" className={BTN} onClick={() => props.onRadius(30)}>
                  Aumentar para 30 km
                </button>
              )}
              {roleFiltered && (
                <button type="button" className={BTN} onClick={() => props.onSameRole(false)}>
                  Ver todos os cargos
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-[#64748B]">Nenhum freelancer ativo a até 30 km deste local.</p>
        )
      ) : (
        <div data-testid="lista-reposicao">
          <p className="text-sm font-semibold text-[#0F172A]">
            {replacementTitle(people.length, cargo, props.radiusKm, roleFiltered, people.length >= (q.data?.limit ?? Infinity))}
          </p>
          {groups.candidates.length > 0 && (
            <>
              <Grupo titulo="Já se candidataram" n={groups.candidates.length} />
              <ul className="mt-1 space-y-2">{groups.candidates.map(linha)}</ul>
            </>
          )}
          {groups.others.length > 0 && (
            <>
              <Grupo titulo="Outros da região" n={groups.others.length} />
              <ul className="mt-1 space-y-2">{groups.others.map(linha)}</ul>
            </>
          )}
          {groups.gone.length > 0 && (
            <>
              <Grupo titulo="Já saíram desta vaga" n={groups.gone.length} />
              <ul className="mt-1 space-y-2">{groups.gone.map(linha)}</ul>
            </>
          )}
        </div>
      )}

      {messaging && (
        <SupportSendDialog
          titulo={`Chamar ${messaging.person.name ?? "freelancer"}`}
          destinatarioRotulo={`Freelancer · ${messaging.person.name ?? ""}`}
          telefone={messaging.phone}
          textoInicial={buildReplacementMessage(messaging.person, v)}
          cabecalho="Mensagem pelo WhatsApp"
          rotuloEnviar="Abrir no WhatsApp"
          ocultarLinkWhatsapp
          onEnviar={async (texto) => {
            const link = whatsappLink(messaging.phone, texto);
            if (!link) throw new Error("Sem telefone no cadastro.");
            window.open(link, "_blank", "noopener,noreferrer");
          }}
          onClose={() => setMessaging(null)}
        />
      )}

      <CandidateProfileDialog
        candidacy={profile ? profileAsCandidacy(profile) : null}
        onClose={() => setProfile(null)}
        title="Perfil do freelancer"
        rolesLine={profile ? rolesLine(profile) : undefined}
        showRecentJobs
        loadPhone={profile ? () => phoneOf(profile.userId, "MAP_PROFILE") : undefined}
        vacancy={{
          role: v.title,
          company: v.contractorName ?? "Empresa",
          when: quando,
          address: v.neighborhood ?? v.city,
          value: null,
        }}
      />

      <p className="text-[11px] text-[#94A3B8]">
        Sem a vaga certa no mapa? <Link href={`/jobs?vaga=${encodeURIComponent(v.id)}`} className="underline">Detalhes da vaga</Link>
      </p>
    </div>
  );
}
