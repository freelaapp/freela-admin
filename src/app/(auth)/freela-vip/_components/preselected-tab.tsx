"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSendVipInvites, useVipPreselected } from "@/modules/admin/application/use-freela-vip";
import { cycleInviteBudget, vipHistoryLabel, type VipHistoryLabel } from "@/modules/admin/application/freela-vip-presentation";
import { isScoredCandidate, type VipCycle, type VipInviteResult, type VipPreselectedCandidate, type VipScoredCandidate } from "@/modules/admin/infrastructure/freela-vip-api";
import { QueryError } from "./query-error";
import { vipInviteBudget } from "@/modules/admin/application/freela-vip-flow";
import { formatRatingCut } from "@/modules/admin/application/freela-vip-preselection";

const HISTORY_TITLES: Record<VipHistoryLabel["label"], string> = {
  "sem histórico": "Ainda não fez serviço pelo app",
  limpo: "Já fez serviço e não está com prioridade baixa",
  "com ocorrência": "Marcado com prioridade baixa na reputação",
};

const HISTORY_BADGE_VARIANT: Record<VipHistoryLabel["tone"], "muted" | "success" | "warning"> = {
  muted: "muted",
  ok: "success",
  warn: "warning",
};

function HistoryBadge({ c }: { c: VipPreselectedCandidate }) {
  const h = vipHistoryLabel(c);
  return (
    <Badge variant={HISTORY_BADGE_VARIANT[h.tone]} title={HISTORY_TITLES[h.label]}>
      {h.label}
    </Badge>
  );
}

/** Nome do cadastro; sem nome (API antiga), cidade · funções. */
function rowLabel(c: VipPreselectedCandidate): string {
  return c.name?.trim() || [c.city, c.roles.join(", ")].filter(Boolean).join(" · ") || "Freela sem nome";
}

/** A conta de cada indicador (pré-seleção v2): valor, pontos/peso, a conta e de onde vem o dado. */
function ScoreDetail({ c }: { c: VipScoredCandidate }) {
  return (
    <div className="rounded-lg bg-[#F8FAFC] p-3 text-[12.5px]">
      <p className="mb-2 text-[#475569]">
        Nota {c.score.toLocaleString("pt-BR")} de 100 = soma dos pontos de cada indicador ÷ soma dos pesos × 100.
      </p>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {c.indicators.map((i) => (
          <li key={i.key} className="rounded-md border border-[#E2E8F0] bg-white p-2">
            <p className="flex flex-wrap items-baseline justify-between gap-2 font-medium text-[#0F172A]">
              <span>{i.label}: {i.valueLabel}</span>
              <span className="tabular-nums text-[#475569]">{i.points.toLocaleString("pt-BR")} de {i.weight} pts</span>
            </p>
            <p className="text-[#475569]">{i.calculation}</p>
            <p className="text-[#94A3B8]">Fonte: {i.source}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PreselectedTab({ cycle, onSent }: { cycle: VipCycle; onSent?: () => void }) {
  const budget = cycleInviteBudget(cycle);
  const [limitText, setLimitText] = useState(String(budget));
  // `limit` só muda ao commitar (blur/Enter) — cada tecla NÃO deve refazer a
  // query de pré-selecionados (M-7). `limitText` é só o rascunho do input.
  const [limit, setLimit] = useState(budget);
  const commitLimit = () => setLimit(Math.max(1, Number(limitText) || budget));
  const { data, isLoading, isFetching, isError, refetch } = useVipPreselected(cycle.id, limit);
  const send = useSendVipInvites(cycle.id);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<VipInviteResult | null>(null);

  const candidates = useMemo(() => data?.candidates ?? [], [data]);
  const allIds = useMemo(() => candidates.map((c) => c.providerGlobalId), [candidates]);
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const nameById = useMemo(() => new Map(candidates.map((c) => [c.providerGlobalId, rowLabel(c)])), [candidates]);
  // Pré-seleção v2 (API com a chave ligada): orçamento = vagas + folga, vindo pronto da API.
  const v2 = data?.version === 2;
  const effectiveBudget = v2 && data ? data.invitesBudget : budget;
  const budgetStatus = vipInviteBudget(effectiveBudget, data?.alreadyInvited, selected.size);
  // Com a API nova, "selecionar" pega só o que falta do orçamento (lista já vem na ordem de prioridade).
  const selectableIds = data?.alreadyInvited !== undefined ? allIds.slice(0, budgetStatus.remaining) : allIds;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // Uma mudança no limite troca a query e pode encolher `allIds`; sem isso, `selected`
  // manteria ids fora da tela e `send.mutate` convidaria gente que o admin não vê mais.
  useEffect(() => {
    setSelected((s) => {
      const next = new Set([...s].filter((id) => allIds.includes(id)));
      return next.size === s.size ? s : next;
    });
  }, [allIds]);

  const submit = () => send.mutate([...selected], { onSuccess: (r) => { setResult(r); setSelected(new Set()); } });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12.5px] text-[#475569]">
        {v2
          ? "Freelas da base que combinam com o ciclo (cidade/raio, função, WhatsApp, sem reprovação recente), da maior nota para a menor. A nota soma seis indicadores e cada um mostra a conta e de onde vem o dado. Tire ou ponha gente marcando a caixa antes de enviar."
          : "Freelas da base que combinam com o ciclo (cidade/raio, função, WhatsApp, sem reprovação recente), do mais completo para o menos."}
        Marque e envie: cada um recebe o convite pelo WhatsApp com o link do formulário (vale 7 dias). Quem já foi convidado sai
        daqui e aparece em &quot;Convites enviados&quot;.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="limit" className="text-[12px] text-[#64748B]">Quantos pré-selecionar</label>
          <Input
            id="limit"
            inputMode="numeric"
            className="w-28"
            value={limitText}
            onChange={(e) => setLimitText(e.target.value)}
            onBlur={commitLimit}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commitLimit(); } }}
            title="Enter ou sair do campo aplica"
          />
        </div>
        <p className="text-[12.5px] text-[#64748B]">
          Orçamento de convites: <strong>{effectiveBudget}</strong> (
          {v2 && data?.invitesFormula ? data.invitesFormula : `${cycle.targetVacancies} vagas × ${cycle.invitesPerVacancy}`})
          {data?.alreadyInvited !== undefined && <> · já convidados: <strong>{data.alreadyInvited}</strong> · faltam: <strong>{budgetStatus.remaining}</strong></>}
          {" "}· encontrados: {data?.total ?? "—"}
          {v2 && data?.minAverageRating !== undefined && (
            <> · nota de corte: <strong>{data.minAverageRating === null ? "sem corte" : formatRatingCut(data.minAverageRating)}</strong></>
          )}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={selectableIds.length === 0} onClick={() => setSelected(new Set(selectableIds))}>
            {data?.alreadyInvited !== undefined ? `Selecionar os ${selectableIds.length} primeiros` : "Selecionar todos"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSelected(new Set())}>Limpar</Button>
          <Button size="sm" disabled={selected.size === 0 || send.isPending} onClick={submit}>
            {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <><Send className="mr-1 h-4 w-4" aria-hidden />Enviar convites ({selected.size})</>}
          </Button>
        </div>
      </div>
      {data?.alreadyInvited !== undefined && budgetStatus.remaining === 0 && (
        <p className="rounded-lg bg-[#F1F5F9] px-3 py-2 text-[12.5px] text-[#475569]">
          O orçamento de convites deste ciclo já foi usado ({data.alreadyInvited} de {effectiveBudget}). Reenvie em &quot;Convites enviados&quot; ou,
          se precisar de mais gente, aumente as vagas do ciclo.
        </p>
      )}
      {budgetStatus.over && (
        <p className="rounded-lg bg-[#FFFBEB] px-3 py-2 text-[12.5px] text-[#92400E]">
          Você selecionou mais do que falta do orçamento ({budgetStatus.remaining} de {effectiveBudget}). Dá para enviar, mas o ciclo foi dimensionado para {effectiveBudget} convites.
        </p>
      )}

      {v2 && data?.notes && data.notes.length > 0 && (
        <p className="rounded-lg bg-[#FFFBEB] px-3 py-2 text-[12.5px] text-[#92400E]">{data.notes.join(" ")}</p>
      )}

      {isLoading ? (
        <div className="flex justify-center py-10 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>
      ) : isError ? (
        <QueryError message="Não foi possível carregar os pré-selecionados." onRetry={() => refetch()} />
      ) : (
        <>
          <div className={`hidden md:block overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white ${isFetching ? "opacity-70" : ""}`}>
            <table className="w-full text-[13px]">
              <thead className="bg-[#F8FAFC] text-left text-[12px] uppercase tracking-wide text-[#64748B]">
                <tr>
                  <th scope="col" className="px-3 py-2"><input type="checkbox" aria-label="Selecionar todos" checked={selected.size > 0 && selected.size === allIds.length} onChange={(e) => setSelected(e.target.checked ? new Set(allIds) : new Set())} /></th>
                  {v2 && <th scope="col" className="px-3 py-2">Nota</th>}
                  <th scope="col" className="px-3 py-2">Nome</th>
                  <th scope="col" className="px-3 py-2">Cidade</th>
                  <th scope="col" className="px-3 py-2">Dist.</th>
                  <th scope="col" className="px-3 py-2">Funções</th>
                  <th scope="col" className="px-3 py-2">Completude</th>
                  <th scope="col" className="px-3 py-2">Histórico</th>
                  <th scope="col" className="px-3 py-2">Serviços</th>
                  <th scope="col" className="px-3 py-2">WhatsApp · foto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {candidates.map((c) => (
                  <Fragment key={c.providerGlobalId}>
                  <tr className="hover:bg-[#F8FAFC]">
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Selecionar candidato ${rowLabel(c)}`} checked={selected.has(c.providerGlobalId)} onChange={() => toggle(c.providerGlobalId)} /></td>
                    {v2 && (
                      <td className="px-3 py-2">
                        {isScoredCandidate(c) ? (
                          <button type="button" className="tabular-nums font-semibold text-[#0F172A] underline decoration-dotted" aria-expanded={open.has(c.providerGlobalId)} onClick={() => toggleOpen(c.providerGlobalId)} title="Ver a conta de cada indicador">
                            {c.score.toLocaleString("pt-BR")}
                          </button>
                        ) : "—"}
                      </td>
                    )}
                    <td className="px-3 py-2 font-medium text-[#0F172A]">{c.name ?? "—"}</td>
                    <td className="px-3 py-2">{c.city ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{c.distanceKm === null ? "—" : `${Math.round(c.distanceKm)} km`}</td>
                    <td className="px-3 py-2 text-[#475569]">{c.roles.join(", ")}</td>
                    <td className="px-3 py-2 tabular-nums">{Math.round(c.completenessScore)}%</td>
                    <td className="px-3 py-2"><HistoryBadge c={c} /></td>
                    <td className="px-3 py-2 tabular-nums">{c.totalCompletedServices}</td>
                    <td className="px-3 py-2">{c.hasWhatsappPhone ? "✓" : "—"} · {c.hasAvatar ? "✓" : "—"}</td>
                  </tr>
                  {v2 && isScoredCandidate(c) && open.has(c.providerGlobalId) && (
                    <tr><td colSpan={10} className="px-3 pb-3"><ScoreDetail c={c} /></td></tr>
                  )}
                  </Fragment>
                ))}
                {candidates.length === 0 && (
                  <tr><td colSpan={10} className="px-3 py-8 text-center text-[#94A3B8]">Ninguém na base atende aos filtros do ciclo (cidade/raio, função, WhatsApp, sem reprovação recente).</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className={`flex flex-col gap-2 md:hidden ${isFetching ? "opacity-70" : ""}`}>
            {candidates.map((c) => (
              <label key={c.providerGlobalId} className="flex flex-col gap-1 rounded-lg border border-[#E2E8F0] bg-white p-3 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-[#0F172A]">{rowLabel(c)}</p>
                  <input type="checkbox" aria-label={`Selecionar candidato ${rowLabel(c)}`} checked={selected.has(c.providerGlobalId)} onChange={() => toggle(c.providerGlobalId)} />
                </div>
                <div className="space-y-0.5 text-[#64748B]">
                  {c.name && <p>{[c.city, c.roles.join(", ")].filter(Boolean).join(" · ")}</p>}
                  <p>Distância: {c.distanceKm === null ? "—" : `${Math.round(c.distanceKm)} km`}</p>
                  <p>Completude: {Math.round(c.completenessScore)}%</p>
                  <p>Serviços: {c.totalCompletedServices}</p>
                  <p>WhatsApp {c.hasWhatsappPhone ? "✓" : "—"} · foto {c.hasAvatar ? "✓" : "—"}</p>
                  {v2 && isScoredCandidate(c) && (
                    <div className="pt-1">
                      <p className="font-semibold text-[#0F172A]">Nota {c.score.toLocaleString("pt-BR")} de 100</p>
                      <button type="button" className="text-[12.5px] text-[#2563EB] underline" aria-expanded={open.has(c.providerGlobalId)} onClick={(e) => { e.preventDefault(); toggleOpen(c.providerGlobalId); }}>
                        {open.has(c.providerGlobalId) ? "Esconder a conta" : "Ver a conta de cada indicador"}
                      </button>
                      {open.has(c.providerGlobalId) && <ScoreDetail c={c} />}
                    </div>
                  )}
                </div>
                <div><HistoryBadge c={c} /></div>
              </label>
            ))}
            {candidates.length === 0 && (
              <p className="rounded-lg border border-[#E2E8F0] bg-white p-4 text-center text-[13px] text-[#94A3B8]">Ninguém na base atende aos filtros do ciclo (cidade/raio, função, WhatsApp, sem reprovação recente).</p>
            )}
          </div>
        </>
      )}

      <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Convites enviados</DialogTitle></DialogHeader>
          <p className="text-[13px]">Enviados: <strong>{result?.invited.length ?? 0}</strong> · Pulados: <strong>{result?.skipped.length ?? 0}</strong></p>
          {result && result.skipped.length > 0 && (
            <ul className="max-h-[40vh] overflow-y-auto text-[12.5px] text-[#64748B]">
              {result.skipped.map((s) => <li key={s.providerGlobalId}>{nameById.get(s.providerGlobalId) ?? "Freela"} — {s.reason === "ALREADY_INVITED" ? "já convidado" : s.reason}</li>)}
            </ul>
          )}
          <p className="text-[12.5px] text-[#475569]">Acompanhe quem abriu e reenvie em &quot;Convites enviados&quot;.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResult(null)}>Fechar</Button>
            {onSent && <Button onClick={() => { setResult(null); onSent(); }}>Ver convites enviados</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
