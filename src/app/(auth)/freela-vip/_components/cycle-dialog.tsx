"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useVipCycleMutations, useVipRoleSuggestions } from "@/modules/admin/application/use-freela-vip";
import type { VipCycle, VipRoleSuggestions } from "@/modules/admin/infrastructure/freela-vip-api";
import { useVipContractors } from "@/modules/admin/application/use-freela-vip";
import { formatRatingCut, parseRatingCut } from "@/modules/admin/application/freela-vip-preselection";
import { contractorOptionLabel } from "./rede-select";
import { StoresPicker } from "./stores-picker";

type Draft = {
  stores: string[];
  name: string;
  cities: string;          // separado por vírgula
  roles: string;           // separado por vírgula (slugs do catálogo)
  freeRoles: boolean;      // ciclo "livre": sem filtro de função (manda roles = [])
  targetVacancies: string;
  invitesPerVacancy: string;
  radiusKm: string;
  backgroundJustification: string;
  startsAt: string;        // yyyy-mm-dd
  endsAt: string;
  linkOpen: boolean;
  enrollmentCap: string;
  slackPercent: string;
  minRating: string;       // nota de corte do ciclo ("4,5"); vazio = a da configuração
  active: boolean;
};

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const toIsoOrUndefined = (d: string) => (d ? new Date(`${d}T12:00:00`).toISOString() : undefined);
const fromIso = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

function draftFrom(cycle?: VipCycle): Draft {
  return {
    // A principal (a do ciclo, que a API nunca troca) fica sempre na frente.
    stores: cycle
      ? [cycle.targetContractorUserId, ...(cycle.contractorUserIds ?? []).filter((id) => id !== cycle.targetContractorUserId)]
      : [],
    name: cycle?.name ?? "",
    cities: cycle?.cities.join(", ") ?? "",
    roles: cycle?.roles.join(", ") ?? "",
    // Ciclo gravado sem função = "livre".
    freeRoles: cycle ? cycle.roles.length === 0 : false,
    targetVacancies: String(cycle?.targetVacancies ?? 5),
    invitesPerVacancy: String(cycle?.invitesPerVacancy ?? 4),
    radiusKm: String(cycle?.radiusKm ?? 25),
    backgroundJustification: cycle?.backgroundJustification ?? "",
    startsAt: fromIso(cycle?.startsAt ?? null),
    endsAt: fromIso(cycle?.endsAt ?? null),
    linkOpen: cycle?.linkOpen ?? true,
    enrollmentCap: cycle?.enrollmentCap ? String(cycle.enrollmentCap) : "",
    slackPercent: cycle?.slackPercent != null ? String(cycle.slackPercent) : "",
    minRating: formatRatingCut(cycle?.minAverageRating),
    active: cycle?.active ?? true,
  };
}

export function CycleDialog({ open, cycle, onClose }: { open: boolean; cycle?: VipCycle; onClose: () => void }) {
  const { create, update } = useVipCycleMutations();
  const { data: contractors = [] } = useVipContractors();
  const suggest = useVipRoleSuggestions();
  const [d, setD] = useState<Draft>(draftFrom(cycle));
  const [suggestion, setSuggestion] = useState<VipRoleSuggestions | null>(null);
  useEffect(() => { if (open) { setD(draftFrom(cycle)); setSuggestion(null); } }, [open, cycle]);
  const editing = !!cycle;
  const pending = create.isPending || update.isPending;
  const rating = parseRatingCut(d.minRating);

  /** Um clique: busca as funções que as lojas marcadas mais abriram (90 dias) e preenche o campo. */
  const fillSuggestedRoles = () => {
    suggest.mutate(d.stores, {
      onSuccess: (result) => {
        setSuggestion(result);
        if (result.roles.length > 0) {
          setD((prev) => ({ ...prev, freeRoles: false, roles: result.roles.map((r) => r.role).join(", ") }));
        }
      },
    });
  };

  const errors: string[] = [];
  if (d.stores.length === 0) errors.push("Selecione pelo menos uma loja.");
  if (!d.name.trim()) errors.push("Informe o nome.");
  if (split(d.cities).length === 0) errors.push("Informe ao menos uma cidade.");
  if (!d.freeRoles && split(d.roles).length === 0) errors.push("Informe ao menos uma função ou marque \"Livre\".");
  if (rating.error) errors.push(rating.error);
  if (!(Number(d.targetVacancies) >= 1)) errors.push("Vagas-meta deve ser ≥ 1.");
  if (!(Number(d.invitesPerVacancy) >= 1)) errors.push("Convites por vaga deve ser ≥ 1.");
  if (d.slackPercent.trim() !== "" && !(Number.isInteger(Number(d.slackPercent)) && Number(d.slackPercent) >= 0 && Number(d.slackPercent) <= 300)) errors.push("A folga deve ser um número inteiro de 0 a 300%.");

  const save = () => {
    if (errors.length) return;
    const common = {
      name: d.name.trim(),
      cities: split(d.cities),
      roles: d.freeRoles ? [] : split(d.roles),
      targetVacancies: Number(d.targetVacancies),
      invitesPerVacancy: Number(d.invitesPerVacancy),
      radiusKm: Number(d.radiusKm) || 0,
      backgroundJustification: d.backgroundJustification.trim() || undefined,
      startsAt: toIsoOrUndefined(d.startsAt),
      endsAt: toIsoOrUndefined(d.endsAt),
      linkOpen: d.linkOpen,
      enrollmentCap: d.enrollmentCap ? Number(d.enrollmentCap) : undefined,
      // Na edição, campo apagado = voltar ao padrão: `null` limpa a coluna (omitir manteria a folga gravada).
      slackPercent:
        d.slackPercent.trim() !== "" ? Number(d.slackPercent) : editing && cycle?.slackPercent != null ? null : undefined,
      // Mesma regra da folga: apagar na edição manda null (volta à da configuração); na criação, vazio é omitido.
      minAverageRating:
        rating.value !== null ? rating.value : editing && cycle?.minAverageRating != null ? null : undefined,
    };
    if (editing && cycle) {
      update.mutate({ id: cycle.id, input: { ...common, targetContractorUserIds: d.stores, active: d.active } }, { onSuccess: onClose });
    } else {
      create.mutate({ ...common, targetContractorUserIds: d.stores }, { onSuccess: onClose });
    }
  };

  const field = (label: string, key: keyof Draft, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Label htmlFor={`c-${key}`}>{label}</Label>
      <Input id={`c-${key}`} value={String(d[key])} onChange={(e) => setD({ ...d, [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar ciclo" : "Novo ciclo de seleção"}</DialogTitle>
          <DialogDescription>
            Uma rodada de seleção para uma ou mais lojas: cidades, funções, vagas-meta e prazos. Sem justificativa de antecedentes, a etapa de certidões fica bloqueada.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto pr-1">
          <div>
            <Label>Lojas do ciclo (Premium)</Label>
            <StoresPicker
              idPrefix="cy"
              options={contractors.map((c) => ({ id: c.userId, label: contractorOptionLabel(c) }))}
              selected={d.stores}
              onChange={(stores) => setD({ ...d, stores })}
              lockedId={editing ? cycle?.targetContractorUserId : undefined}
              emptyText="Nenhuma loja encontrada."
            />
          </div>
          {field("Nome do ciclo", "name", { placeholder: "Ex.: Rodada SP outubro" })}
          {field("Cidades (separe por vírgula)", "cities", { placeholder: "São Paulo, Guarulhos" })}
          <div>
            {field("Funções (slugs, separe por vírgula)", "roles", {
              placeholder: d.freeRoles ? "livre: qualquer função" : "garcom, cozinheiro",
              disabled: d.freeRoles,
            })}
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={d.stores.length === 0 || suggest.isPending}
                onClick={fillSuggestedRoles}
              >
                {suggest.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Sugerir pelas vagas das lojas"}
              </Button>
              <label className="flex items-center gap-2 text-[13px]">
                <Switch
                  checked={d.freeRoles}
                  onCheckedChange={(freeRoles) => setD({ ...d, freeRoles })}
                  aria-label="Livre (qualquer função)"
                />
                <span>Livre (qualquer função)</span>
              </label>
            </div>
            {suggestion && (
              <p className="mt-1.5 text-[12px] text-[#64748B]" role="status">
                {suggestion.explanation}
                {suggestion.roles.length > 0 && (
                  <> {suggestion.roles.map((r) => `${r.label} (${r.vacancies})`).join(", ")}.</>
                )}
              </p>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {field("Vagas-meta", "targetVacancies", { inputMode: "numeric" })}
            {field("Convites/vaga", "invitesPerVacancy", { inputMode: "numeric" })}
            {field("Raio (km)", "radiusKm", { inputMode: "numeric" })}
          </div>
          <div>
            <Label htmlFor="c-backgroundJustification">Justificativa de antecedentes (opcional)</Label>
            <textarea
              id="c-backgroundJustification"
              className="min-h-[72px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm"
              value={d.backgroundJustification}
              onChange={(e) => setD({ ...d, backgroundJustification: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {field("Início", "startsAt", { type: "date" })}
            {field("Fim", "endsAt", { type: "date" })}
          </div>
          {field("Teto de inscrições pelo link (opcional)", "enrollmentCap", { inputMode: "numeric" })}
          {field("Folga de convites em % (opcional)", "slackPercent", { inputMode: "numeric", placeholder: "vazio = padrão da configuração" })}
          <p className="-mt-2 text-[12px] text-[#64748B]">
            Só vale com a pré-seleção nova ligada: convites = vagas-meta + folga (ex.: 12 vagas + 50% = 18 convites; 30 vagas + 100% = 60).
          </p>
          {field("Nota de corte do ciclo (opcional)", "minRating", { inputMode: "decimal", placeholder: "vazio = a da configuração; 0 = sem corte" })}
          <p className="-mt-2 text-[12px] text-[#64748B]">
            Média mínima de avaliações (ex.: 4,5). Quem tem menos de 3 avaliações não é cortado.
          </p>
          <label className="flex items-center justify-between text-[13px]">
            <span>Link público aberto</span>
            <Switch checked={d.linkOpen} onCheckedChange={(linkOpen) => setD({ ...d, linkOpen })} />
          </label>
          {editing && (
            <label className="flex items-center justify-between text-[13px]">
              <span>Ciclo ativo</span>
              <Switch checked={d.active} onCheckedChange={(active) => setD({ ...d, active })} />
            </label>
          )}
          {errors.length > 0 && (
            <ul className="list-disc pl-5 text-[12.5px] text-[#DC2626]">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} disabled={errors.length > 0 || pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
