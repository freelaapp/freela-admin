"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFeeWaiverBatch } from "@/modules/admin/application/use-admin-networks";
import {
  DEFAULT_WAIVER_DAYS,
  NOTE_MAX,
  NOTE_MIN,
  describeFailure,
  formatYmdShort,
  formatYmdWithWeekday,
  grantRowNote,
  grantSummaryText,
  isNoResponse,
  isValidNote,
  parseWaiverDays,
  preselectStoreIds,
  readApiFailure,
  waiverRangeText,
  waiverUntilDate,
} from "@/modules/admin/domain/network-setup";
import { isNovaStore } from "@/modules/admin/domain/plan-display";
import type { NetworkStore } from "@/modules/admin/infrastructure/networks-api";
import type {
  FeeWaiverGrantResult,
  FeeWaiverRevokeResult,
} from "@/modules/admin/infrastructure/subscriptions-api";

const GRANT_STATUS: Record<string, { label: string; variant: "success" | "warning" | "muted" }> = {
  GRANTED: { label: "Concedida", variant: "success" },
  CHANGED: { label: "Data trocada", variant: "warning" },
  UNCHANGED: { label: "Já estava assim", variant: "muted" },
};

const storeLabel = (s: NetworkStore) => s.displayName || s.name;

function StoreChecklist({
  stores,
  selected,
  onToggle,
  onAll,
  onNone,
  disabledFor,
  noteFor,
}: {
  stores: NetworkStore[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onAll: () => void;
  onNone: () => void;
  disabledFor?: (s: NetworkStore) => string | null;
  noteFor?: (s: NetworkStore) => { text: string; tone: "info" | "warn" } | null;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <Label>
          Lojas ({selected.size} de {stores.length})
        </Label>
        <div className="flex gap-3 text-xs">
          <button type="button" className="text-[#b7791f] hover:underline" onClick={onAll}>
            Marcar todas
          </button>
          <button type="button" className="text-neutral-500 hover:underline" onClick={onNone}>
            Desmarcar
          </button>
        </div>
      </div>
      <div className="rounded-lg border border-[#e5e5e5] divide-y">
        {stores.map((s) => {
          const blocked = disabledFor?.(s) ?? null;
          const note = noteFor?.(s) ?? null;
          return (
            <label
              key={s.storeId}
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm ${blocked ? "opacity-50" : "cursor-pointer hover:bg-neutral-50"}`}
            >
              <input
                type="checkbox"
                checked={selected.has(s.storeId)}
                disabled={!!blocked}
                onChange={() => onToggle(s.storeId)}
              />
              <span className="flex-1">{storeLabel(s)}</span>
              {s.isMatriz && <Badge variant="default">Matriz</Badge>}
              {note && (
                <span className={`text-xs ${note.tone === "warn" ? "text-amber-700 font-medium" : "text-neutral-500"}`}>
                  {note.text}
                </span>
              )}
              {!noteFor && s.feeWaiver && <Badge variant="success">até {formatYmdShort(s.feeWaiver.untilDate)}</Badge>}
              {blocked && <span className="text-xs text-neutral-500">{blocked}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function useSelection(initial: string[]) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  return {
    selected,
    toggle: (id: string) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    set: (ids: string[]) => setSelected(new Set(ids)),
  };
}

/**
 * "Dar semana sem taxa": dias → data por extenso, lojas, motivo. Manda sempre `untilDate`.
 * Com `initialSelected` (vindo do fim do assistente) só essas lojas vêm marcadas.
 */
export function FeeWaiverDialog({
  organizationId,
  networkName,
  initialNote = "",
  initialSelected,
  stores,
  onClose,
}: {
  organizationId: string;
  networkName: string;
  initialNote?: string;
  initialSelected?: string[];
  stores: NetworkStore[];
  onClose: () => void;
}) {
  const { grant } = useFeeWaiverBatch(organizationId);
  // `agora` fixado na abertura: a data mostrada é a que vai no envio, mesmo na virada do dia.
  const [openedAt] = useState(() => new Date());
  const [daysText, setDaysText] = useState(String(DEFAULT_WAIVER_DAYS));
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FeeWaiverGrantResult | null>(null);

  const days = parseWaiverDays(daysText);
  const untilDate = useMemo(() => (days ? waiverUntilDate(days, openedAt) : null), [days, openedAt]);
  // Sem marcação manual, a pré-seleção acompanha os dias (loja com semana mais longa não é marcada).
  const [manual, setManual] = useState<Set<string> | null>(initialSelected ? new Set(initialSelected) : null);
  // A API pula loja da tabela nova: mesmo marcada antes (fim do assistente), ela sai.
  const novaIds = useMemo(() => new Set(stores.filter(isNovaStore).map((s) => s.storeId)), [stores]);
  const selected = useMemo(() => {
    const picked = manual ?? new Set(preselectStoreIds(stores, untilDate));
    return new Set([...picked].filter((id) => !novaIds.has(id)));
  }, [manual, novaIds, stores, untilDate]);
  const setSelection = (ids: string[]) => setManual(new Set(ids));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setManual(next);
  };
  const canSubmit = selected.size > 0 && !!untilDate && isValidNote(note) && !grant.isPending;
  const names = new Map(stores.map((s) => [s.storeId, storeLabel(s)]));
  const onlyNew = !!initialSelected;
  const onlyNewCount = initialSelected?.filter((id) => !novaIds.has(id)).length ?? 0;

  const submit = async () => {
    if (!untilDate) return;
    setError(null);
    try {
      setResult(await grant.mutateAsync({ storeIds: [...selected], untilDate, note: note.trim() }));
    } catch (e) {
      const failure = readApiFailure(e, "Não foi possível dar a semana sem taxa. Nada foi gravado.");
      setError(
        isNoResponse(failure)
          ? "Não tivemos resposta do servidor. A semana sem taxa pode ter sido gravada. Clique de novo em Tirar a taxa: o que já foi gravado aparece como Já estava assim, sem repetir."
          : describeFailure(failure, names),
      );
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !grant.isPending && onClose()} className="max-w-2xl">
      <DialogContent role="dialog" aria-label="Dar semana sem taxa">
        <DialogHeader>
          <DialogTitle>
            {onlyNew
              ? `Semana sem taxa para as ${onlyNewCount} lojas novas da rede ${networkName}`
              : `Semana sem taxa para as lojas da rede ${networkName}`}
          </DialogTitle>
          <DialogDescription>
            Tira a taxa de intermediação das vagas publicadas a partir de agora com turno até a data. Não troca o plano, não gera
            cobrança e não avisa ninguém. Pix (R$ 1,85) e seguro (R$ 3,00) continuam.
          </DialogDescription>
        </DialogHeader>

        {/* O Dialog do admin não limita a altura: cabeçalho e rodapé ficam fora, o miolo rola. */}
        <div className="max-h-[55vh] overflow-y-auto pr-1">
        {result ? (
          <GrantResultView result={result} names={names} />
        ) : (
          <div className="space-y-4">
            {/* Dias e data juntos, acima da lista: a data decide o clique e não pode ficar fora da vista. */}
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex items-center gap-2">
                {[7, 15, 30].map((n) => (
                  <Button
                    key={n}
                    type="button"
                    size="sm"
                    variant={days === n ? "default" : "outline"}
                    onClick={() => setDaysText(String(n))}
                  >
                    {n} dias
                  </Button>
                ))}
              </div>
              <div className="w-28">
                <Label htmlFor="dias-sem-taxa">Dias (1 a 31)</Label>
                <Input
                  id="dias-sem-taxa"
                  inputMode="numeric"
                  value={daysText}
                  onChange={(e) => setDaysText(e.target.value)}
                />
              </div>
              <p className="flex-1 min-w-[220px] text-sm text-neutral-700" aria-live="polite">
                {untilDate ? waiverRangeText(untilDate) : "Digite de 1 a 31 dias."}
              </p>
            </div>

            <StoreChecklist
              stores={stores}
              selected={selected}
              onToggle={toggle}
              onAll={() => setSelection(preselectStoreIds(stores, untilDate))}
              onNone={() => setSelection([])}
              disabledFor={(s) =>
                !s.isActive ? "Inativa" : isNovaStore(s) ? "Tabela nova: a semana sem taxa não vale" : null
              }
              noteFor={(s) => {
                if (!s.isActive || !isNovaStore(s)) return grantRowNote(s, untilDate);
                // O motivo já está no bloqueio: aqui fica só o nome do plano.
                return s.display ? { text: s.display.name, tone: "info" } : null;
              }}
            />

            <p className="text-xs text-neutral-500">
              Vale para vaga publicada durante a semana e com turno até
              {untilDate ? ` ${formatYmdShort(untilDate)}` : " o último dia"}. Vaga com turno depois dessa data paga a taxa do plano.
            </p>

            <div>
              <Label htmlFor="motivo-sem-taxa">Motivo (obrigatório, fica no histórico)</Label>
              <Input
                id="motivo-sem-taxa"
                value={note}
                maxLength={NOTE_MAX}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: semana de teste combinada com o cliente"
              />
              {note.length > 0 && !isValidNote(note) && (
                <p className="text-xs text-red-600 mt-1">Escreva pelo menos {NOTE_MIN} letras.</p>
              )}
            </div>

            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          </div>
        )}
        </div>

        {!result && untilDate && (
          <p className="mt-4 text-sm font-medium">{grantSummaryText(stores, selected, untilDate)}</p>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={onClose}>Fechar</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={grant.isPending}>
                Voltar
              </Button>
              <Button onClick={submit} disabled={!canSubmit}>
                {grant.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Tirar a taxa de {selected.size} loja(s)
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GrantResultView({ result, names }: { result: FeeWaiverGrantResult; names: Map<string, string> }) {
  const { granted, changed, unchanged } = result.summary;
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">
        {result.results.length} loja(s) sem taxa em turnos até {formatYmdWithWeekday(result.untilDate)}. {granted} concedida(s),{" "}
        {changed} com data trocada, {unchanged} já estava(m) assim.
      </p>
      {result.warnings.map((w) => (
        <p key={w.code + w.organizationId} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {w.message}
        </p>
      ))}
      <ul className="divide-y rounded-lg border border-[#e5e5e5] text-sm">
        {result.results.map((row) => {
          const st = GRANT_STATUS[row.status];
          return (
            <li key={row.storeId} className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1">{names.get(row.storeId) ?? row.storeName}</span>
              {row.planFeeAlreadyZero && <span className="text-xs text-neutral-500">plano já sem taxa</span>}
              {row.status === "CHANGED" && row.previousUntilDate && (
                <span className="text-xs text-neutral-500">era até {formatYmdShort(row.previousUntilDate)}</span>
              )}
              <Badge variant={st.variant}>{st.label}</Badge>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "Encerrar semana sem taxa": só as lojas com isenção valendo; pede confirmação e motivo. */
export function RevokeFeeWaiverDialog({
  organizationId,
  networkName,
  stores,
  onClose,
}: {
  organizationId: string;
  networkName: string;
  stores: NetworkStore[];
  onClose: () => void;
}) {
  const { revoke } = useFeeWaiverBatch(organizationId);
  const { selected, toggle, set } = useSelection(stores.filter((s) => s.feeWaiver).map((s) => s.storeId));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FeeWaiverRevokeResult | null>(null);
  const withWaiver = stores.filter((s) => s.feeWaiver);

  const submit = async () => {
    setError(null);
    try {
      setResult(await revoke.mutateAsync({ storeIds: [...selected], note: note.trim() }));
    } catch (e) {
      setError(describeFailure(readApiFailure(e, "Não foi possível encerrar a semana sem taxa.")));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !revoke.isPending && onClose()} className="max-w-xl">
      <DialogContent role="dialog" aria-label="Encerrar semana sem taxa">
        <DialogHeader>
          <DialogTitle>Encerrar a semana sem taxa da rede {networkName}</DialogTitle>
          <DialogDescription>
            A taxa do plano volta a valer agora nas vagas novas dessas lojas. Não troca o plano nem avisa o cliente.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-y-auto pr-1">
        {result ? (
          <p className="text-sm font-medium">
            Pronto: {result.summary.revoked} encerrada(s), {result.summary.notActive} já não estava(m) valendo.
          </p>
        ) : (
          <div className="space-y-4">
            <StoreChecklist
              stores={withWaiver}
              selected={selected}
              onToggle={toggle}
              onAll={() => set(withWaiver.map((s) => s.storeId))}
              onNone={() => set([])}
            />
            <div>
              <Label htmlFor="motivo-encerrar">Motivo (obrigatório, fica no histórico)</Label>
              <Input id="motivo-encerrar" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
            </div>
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          </div>
        )}
        </div>

        <DialogFooter>
          {result ? (
            <Button onClick={onClose}>Fechar</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={revoke.isPending}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={submit} disabled={selected.size === 0 || !isValidNote(note) || revoke.isPending}>
                {revoke.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Encerrar em {selected.size} loja(s)
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
