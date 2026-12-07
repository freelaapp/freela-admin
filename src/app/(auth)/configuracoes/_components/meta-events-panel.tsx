"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoicePills } from "@/components/ui/choice-pills";
import { cn } from "@/lib/utils";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useMetaHealth, useNotificationEvents, useSetNotificationEvent } from "@/modules/admin/application/use-notification-events";
import {
  EVENT_GROUPS,
  eventGroupOf,
  eventGroupTitle,
  eventName,
  matchesSearch,
  needsAttention,
  placementOf,
  sortByCatalog,
  type EventGroupId,
  type Placement,
} from "@/modules/admin/application/notification-events-presentation";
import type { NotificationEventView } from "@/modules/admin/infrastructure/notification-events-api";
import { SendTestDialog } from "./send-test-dialog";
import { LegacyCutSection } from "./legacy-cut-section";
import { MetaHealthBanner } from "./meta-health-banner";
import { MetaEventRow } from "./meta-event-row";
import { SUPER_ADMIN_ONLY_HINT } from "./super-admin-hint";
import { useGroupParam } from "./use-group-param";

type AudienceFilter = "all" | "contractor" | "provider";
const MORE_ID = "mais";

function GroupHeader({
  id,
  title,
  summary,
  open,
  onToggle,
}: {
  id: string;
  title: string;
  summary: React.ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <h3 className="m-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`grupo-${id}`}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm sm:min-h-0"
      >
        {open ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
        <span className="font-semibold text-[#1d1d1b]">{title}</span>
        <span className="text-xs font-normal text-[#737373]">{summary}</span>
      </button>
    </h3>
  );
}

function countLabel(n: number) {
  return `${n} ${n === 1 ? "mensagem" : "mensagens"}`;
}

/** A aba "Mensagens": o que o Freela manda sozinho pelo WhatsApp oficial. */
export function MetaEventsPanel() {
  const { data, isLoading, isError, refetch } = useNotificationEvents();
  const health = useMetaHealth().data;
  const setEvent = useSetNotificationEvent();
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState<NotificationEventView | null>(null);
  // Mesmo critério das outras telas: ligar/desligar aviso, corte, modelo e teste são só de super-admin na API.
  const { isSuperAdmin } = useAuth();
  const readOnly = !isSuperAdmin;

  const [query, setQuery] = useState("");
  const [audience, setAudience] = useState<AudienceFilter>("all");
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [openId, setOpenId] = useGroupParam();
  const searchRef = useRef<HTMLInputElement>(null);

  // O lugar de cada linha (grupo ou "Mais") é fixado na primeira vez que ela aparece: ligar uma
  // mensagem recarrega a lista, e a linha não pode pular de lugar debaixo do clique.
  const placements = useRef(new Map<string, Placement>());
  const rows = useMemo(() => sortByCatalog(data ?? []), [data]);
  for (const row of rows) {
    if (!placements.current.has(row.eventKey)) placements.current.set(row.eventKey, placementOf(row, rows));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Vale na hora (a mesma chamada de sempre); o aviso oferece "Desfazer" por 5 s, que chama a rota
  // de novo com o valor anterior. A mutação mora aqui: a linha pode sair da tela antes dos 5 s.
  function toggle(row: NotificationEventView, enabled: boolean, canUndo = true) {
    const name = eventName(row);
    setEvent.mutate(
      { eventKey: row.eventKey, enabled },
      {
        onSuccess: () =>
          toast.success(
            enabled ? `“${name}” agora sai pelo WhatsApp oficial.` : `“${name}” voltou ao caminho antigo e ao push.`,
            canUndo ? { duration: 5000, action: { label: "Desfazer", onClick: () => toggle(row, !enabled, false) } } : undefined,
          ),
        onError: (err) => toast.error(getAxiosErrorMessage(err, "Não foi possível alterar o aviso.")),
      },
    );
  }

  const counts = {
    all: rows.length,
    contractor: rows.filter((r) => r.audience === "contractor").length,
    provider: rows.filter((r) => r.audience === "provider").length,
  };
  const attentionCount = rows.filter(needsAttention).length;
  const byAudience = rows.filter((r) => audience === "all" || r.audience === audience);
  const flat = query.trim() !== "" || onlyAttention;
  const flatRows = flat
    ? byAudience.filter((r) => matchesSearch(r, query) && (!onlyAttention || needsAttention(r)))
    : [];

  const renderRow = (row: NotificationEventView, withTag: boolean) => (
    <MetaEventRow
      key={row.eventKey}
      row={row}
      readOnly={readOnly}
      groupTag={withTag ? eventGroupTitle(eventGroupOf(row)) : undefined}
      onToggle={toggle}
      onTest={setTesting}
    />
  );

  const mainByGroup = (id: EventGroupId) =>
    byAudience.filter((r) => placements.current.get(r.eventKey)?.zone === "main" && eventGroupOf(r) === id);
  const moreRows = byAudience.filter((r) => placements.current.get(r.eventKey)?.zone === "more");
  const moreOff = moreRows.filter((r) => {
    const p = placements.current.get(r.eventKey);
    return p?.zone === "more" && p.reason === "desligada";
  });
  const moreReplaced = moreRows.filter((r) => {
    const p = placements.current.get(r.eventKey);
    return p?.zone === "more" && p.reason === "trocada";
  });

  return (
    <div className="mb-6 rounded-xl border border-[#e5e5e5] bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-[#1d1d1b]">O que o Freela manda sozinho pelo WhatsApp oficial</h2>
      <p className="mt-1 text-xs text-[#737373]">
        Ligado, a mensagem sai pelo número oficial com botões. Desligado, volta ao caminho antigo (Z-API, quando existe texto antigo) e ao push.
      </p>
      {readOnly && (
        <p role="note" className="mt-3 rounded-lg bg-[#f7f7f7] px-3 py-2 text-xs text-[#525252]">
          Só leitura. {SUPER_ADMIN_ONLY_HINT}
        </p>
      )}

      {isLoading && (
        <div role="status" aria-label="Carregando mensagens" className="mt-4 space-y-2">
          {EVENT_GROUPS.slice(0, 7).map((g) => (
            <div key={g.id} className="h-11 animate-pulse rounded-lg bg-[#f0f0f0]" />
          ))}
        </div>
      )}
      {isError && !data && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-red-600">Não conseguimos carregar as mensagens. Confira a conexão e tente de novo.</span>
          <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      {data && (
        <>
          <MetaHealthBanner rows={rows} health={health} />
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" aria-hidden />
            <Input
              ref={searchRef}
              type="search"
              aria-label="Buscar mensagem"
              className="pl-9"
              placeholder="Buscar por nome, código (W32) ou modelo"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ChoicePills<AudienceFilter>
              aria-label="Filtrar por público"
              value={audience}
              onChange={setAudience}
              options={[
                { value: "all", label: `Todas ${counts.all}` },
                { value: "contractor", label: `Empresa ${counts.contractor}` },
                { value: "provider", label: `Freelancer ${counts.provider}` },
              ]}
            />
            <button
              type="button"
              aria-pressed={onlyAttention}
              disabled={attentionCount === 0}
              onClick={() => setOnlyAttention((v) => !v)}
              className={cn(
                "min-h-11 rounded-full border px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#eca826]/30 sm:min-h-0",
                onlyAttention ? "border-[#eca826] bg-[#eca826]/10 text-[#1d1d1b]" : "border-[#e5e5e5] text-[#525252]",
                attentionCount === 0 && "cursor-not-allowed bg-[#f7f7f7] text-[#a3a3a3]",
              )}
            >
              Precisa de atenção {attentionCount}
            </button>
          </div>
          <p className="mt-2 text-xs text-[#737373]">
            Números: últimos 7 dias, do registro de envios da Meta, sem os testes.
          </p>

          {flat ? (
            flatRows.length === 0 ? (
              <div className="mt-4 text-sm text-[#525252]">
                {query.trim() !== "" ? (
                  <>
                    <p>
                      Nenhuma mensagem com “{query.trim()}”. Busque pelo nome, pelo código (ex.: W32) ou pelo modelo.
                    </p>
                    <Button variant="outline" size="sm" className="mt-2 min-h-11 sm:min-h-0" onClick={() => setQuery("")}>
                      Limpar busca
                    </Button>
                  </>
                ) : (
                  <p>Nenhuma mensagem precisa de atenção agora.</p>
                )}
              </div>
            ) : (
              <ul className="mt-3">{flatRows.map((r) => renderRow(r, true))}</ul>
            )
          ) : (
            <div className="mt-3 divide-y divide-[#f0f0f0]">
              {EVENT_GROUPS.map((g) => {
                const list = mainByGroup(g.id);
                if (list.length === 0) return null;
                const open = openId === g.id;
                const on = list.filter((r) => r.metaEnabled).length;
                const attention = list.filter(needsAttention).length;
                return (
                  <section key={g.id}>
                    <GroupHeader
                      id={g.id}
                      title={g.title}
                      open={open}
                      onToggle={() => setOpenId(open ? null : g.id)}
                      summary={
                        <>
                          {countLabel(list.length)} · {on} {on === 1 ? "ligada" : "ligadas"}
                          {attention > 0 && ` · ⚠ ${attention} ${attention === 1 ? "precisa" : "precisam"} de atenção`}
                        </>
                      }
                    />
                    {open && (
                      <div id={`grupo-${g.id}`}>
                        <p className="text-xs font-medium text-[#737373]">Sai pelo WhatsApp oficial</p>
                        <ul>{list.map((r) => renderRow(r, false))}</ul>
                      </div>
                    )}
                  </section>
                );
              })}
              {moreRows.length > 0 && (
                <section>
                  <GroupHeader
                    id={MORE_ID}
                    title={`Mais mensagens (${moreRows.length})`}
                    open={openId === MORE_ID}
                    onToggle={() => setOpenId(openId === MORE_ID ? null : MORE_ID)}
                    summary="desligadas na Meta ou trocadas por versão nova"
                  />
                  {openId === MORE_ID && (
                    <div id={`grupo-${MORE_ID}`} className="space-y-3">
                      {moreOff.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-[#1d1d1b]">Desligadas na Meta ({moreOff.length})</h4>
                          <p className="text-xs text-[#737373]">Saem pelo caminho antigo (Z-API, quando há texto antigo) e pelo push.</p>
                          <ul>{moreOff.map((r) => renderRow(r, true))}</ul>
                        </div>
                      )}
                      {moreReplaced.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-[#1d1d1b]">Trocadas por versão nova ({moreReplaced.length})</h4>
                          <p className="text-xs text-[#737373]">W32 → W32B. Se o W32B for desligado, o W32 volta a valer.</p>
                          <ul>{moreReplaced.map((r) => renderRow(r, true))}</ul>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}
      <LegacyCutSection readOnly={readOnly} />
      {testing && (
        <SendTestDialog
          eventKey={testing.eventKey}
          name={eventName(testing)}
          phone={testPhone}
          onPhoneChange={setTestPhone}
          onClose={() => setTesting(null)}
        />
      )}
    </div>
  );
}
