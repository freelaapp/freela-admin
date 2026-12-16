"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, HelpCircle, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useVipGroupMutations } from "@/modules/admin/application/use-vip-groups";
import { useVipHealthMutations } from "@/modules/admin/application/use-vip-health";
import { vipGroupStoreRows } from "@/modules/admin/application/vip-groups-presentation";
import { formatBrasilia, historyActionLabel } from "@/modules/admin/application/vip-health-presentation";
import type { GroupSummary, VipGroupConfig, VipHistoryItem, VipOverview } from "@/modules/admin/infrastructure/vip-health-api";
import { DeleteVipGroupDialog } from "../delete-vip-group-dialog";
import { ManageGroupStoresDialog } from "../manage-group-stores-dialog";
import { PrimaryActionButton, type PrimaryActionContext } from "./primary-action-button";

// ---------------------------------------------------------------- Lojas

export function StoresSection({
  summary,
  freeStores,
  canAdmin,
}: {
  summary: GroupSummary;
  freeStores: VipOverview["premiumStoresWithoutGroup"];
  canAdmin: boolean;
}) {
  const router = useRouter();
  const { addStore, removeStore } = useVipGroupMutations(summary.contractorUserId);
  const [managing, setManaging] = useState(false);
  const rows = vipGroupStoreRows(summary.stores.map((s) => s.contractorUserId), summary.stores.map((s) => ({ contractorUserId: s.contractorUserId, storeName: s.name })));
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-white">
        {summary.stores.map((s) => (
          <li key={s.contractorUserId} className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
            <span className="font-medium text-[#0F172A]">
              {s.name}
              {s.contractorUserId === summary.contractorUserId && <span className="ml-2 text-[12px] font-normal text-[#64748B]">loja principal</span>}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-[#64748B]">
              {s.premium === false && <Badge variant="muted">fora do Premium</Badge>}
              {s.city ?? "cidade não informada"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[12.5px] text-[#64748B]">{summary.vacancies30d.value} vagas em 30 dias no grupo todo. {summary.vacancies30d.how}</p>
      {canAdmin && (
        <Button variant="outline" className="h-11 w-full sm:w-auto sm:self-start md:h-9" onClick={() => setManaging(true)}>Mudar lojas do grupo</Button>
      )}
      {managing && (
        <ManageGroupStoresDialog
          stores={rows}
          freeStores={freeStores.map((s) => ({ id: s.contractorUserId, name: s.storeName }))}
          isAdding={addStore.isPending}
          isRemoving={removeStore.isPending}
          onClose={() => setManaging(false)}
          onAdd={(id) => addStore.mutate(id)}
          onRemove={(id) =>
            removeStore.mutate(id, {
              onSuccess: (group) => {
                // A loja da URL saiu do grupo: a página passa para a nova loja principal (sem voltar para a lista).
                if (id === summary.contractorUserId) {
                  setManaging(false);
                  router.replace(`/freela-vip/grupos/${group.contractorUserId}`);
                }
              },
            })
          }
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- WhatsApp

function Check3({ ok, label }: { ok: boolean | null; label: string }) {
  if (ok === true) return <span className="inline-flex items-center gap-1 text-green-700"><Check className="h-4 w-4" aria-hidden /><span className="sr-only">Certo:</span>{label}</span>;
  if (ok === false) return <span className="inline-flex items-center gap-1 text-red-700"><X className="h-4 w-4" aria-hidden /><span className="sr-only">Com problema:</span>{label}</span>;
  return <span className="inline-flex items-center gap-1 text-[#64748B]"><HelpCircle className="h-4 w-4" aria-hidden /><span className="sr-only">Não conferido:</span>{label}</span>;
}

/** Lista de conferência do WhatsApp: cada item com ✓/✗ e a correção ao lado. */
export function WhatsappSection({
  summary,
  whatsappConnected,
  ctx,
}: {
  summary: GroupSummary;
  whatsappConnected: boolean | null;
  ctx: PrimaryActionContext;
}) {
  const router = useRouter();
  const { isSuperAdmin } = useAuth();
  const { deleteGroup } = useVipGroupMutations(summary.contractorUserId);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const wa = summary.wa;
  const missing = wa.defaultPhonesMissing;
  const groupOk = summary.status === "ACTIVE" ? wa.groupExists : false;
  const row = "flex flex-col gap-2 border-b border-[#F1F5F9] py-3 text-[13px] last:border-0 sm:flex-row sm:items-center sm:justify-between";

  return (
    <div className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white px-4">
      <div className={row}>
        <Check3 ok={whatsappConnected} label={whatsappConnected === null ? "WhatsApp principal: não deu para conferir" : `WhatsApp principal ${whatsappConnected ? "conectado" : "desconectado"}`} />
        {whatsappConnected === false && <PrimaryActionButton code="RECONNECT_WHATSAPP" label="Reconectar o WhatsApp (QR)" ctx={ctx} className="w-full sm:w-auto" />}
        {whatsappConnected === null && <PrimaryActionButton code="CHECK_WHATSAPP" label="Conferir de novo" ctx={ctx} className="w-full sm:w-auto" />}
      </div>
      <div className={row}>
        <div className="flex flex-col gap-1">
          <Check3 ok={groupOk} label={groupOk ? `Grupo criado: "${summary.groupName}"` : "Grupo criado"} />
          {summary.lastError && (
            <details className="text-[12px] text-red-700">
              <summary className="cursor-pointer">Último erro: ver a mensagem original</summary>
              <p className="mt-1 break-words">{summary.lastError}</p>
            </details>
          )}
        </div>
        {!groupOk && <PrimaryActionButton code="RETRY_GROUP" label="Tentar criar de novo" ctx={ctx} className="w-full sm:w-auto" />}
        {groupOk && wa.inviteLink && (
          <Button
            variant="outline"
            className="h-11 w-full sm:w-auto md:h-9"
            onClick={async () => {
              await navigator.clipboard?.writeText(wa.inviteLink ?? "");
              setCopied(true);
            }}
          >
            <Copy className="mr-1 h-4 w-4" aria-hidden /> {copied ? "Link copiado" : "Copiar o link do grupo"}
          </Button>
        )}
      </div>
      <div className={row}>
        <Check3 ok={wa.botInGroup === false ? false : wa.botIsAdmin} label={wa.botInGroup === false ? "O número principal não está no grupo" : wa.botIsAdmin === false ? "O número principal está no grupo, mas não é admin" : "Número principal é admin do grupo"} />
        {wa.botInGroup === false && <p className="text-[12.5px] text-[#475569]">Peça a um admin do grupo que adicione o número principal de volta.</p>}
        {wa.botInGroup !== false && wa.botIsAdmin === false && <PrimaryActionButton code="APPLY_DETAILS" label="Aplicar descrição e admins" ctx={ctx} className="w-full sm:w-auto" />}
      </div>
      <div className={row}>
        <Check3 ok={missing === null ? null : missing === 0} label={missing === null ? "Números padrão: não conferido" : missing === 0 ? "Números padrão dentro do grupo" : `Números padrão: ${missing} fora do grupo`} />
        {missing !== null && missing > 0 && <PrimaryActionButton code="ADD_DEFAULT_PHONES" label={`Adicionar os ${missing} que faltam`} ctx={ctx} className="w-full sm:w-auto" />}
      </div>
      <div className={row}>
        <span className="text-[#475569]" aria-live="polite">Última leitura do grupo: {wa.lastSyncAt ? formatBrasilia(wa.lastSyncAt) : "nunca"}</span>
        <div className="flex flex-col gap-1">
          <PrimaryActionButton code="SYNC_GROUP" label="Sincronizar o grupo" ctx={ctx} className="w-full sm:w-auto" />
          <p className="text-[12px] text-[#94A3B8]">Lê quem está no grupo agora e atualiza quem entrou e quem saiu. Ninguém recebe mensagem.</p>
        </div>
      </div>
      {ctx.canAdmin && (
        <div className={row}>
          <PrimaryActionButton code="APPLY_DETAILS" label="Aplicar descrição e admins" ctx={ctx} className="w-full sm:w-auto" />
          {isSuperAdmin && (
            <Button variant="outline" className="h-11 w-full text-red-600 hover:text-red-700 sm:w-auto md:h-9" onClick={() => setDeleting(true)}>Excluir o grupo</Button>
          )}
        </div>
      )}
      {deleting && (
        <DeleteVipGroupDialog
          groupName={summary.groupName}
          storeNames={summary.stores.map((s) => s.name)}
          isPending={deleteGroup.isPending}
          onClose={() => setDeleting(false)}
          onConfirm={(typed) => deleteGroup.mutate(typed, { onSuccess: () => { setDeleting(false); router.push("/freela-vip"); } })}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Configuração

const RADIUS_SHORTCUTS = [5, 10, 15, 20];

function parseNum(v: string): number | null {
  const n = Number(v.replace(",", "."));
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
}

/** Valida o formulário; devolve o texto do erro ou `null`. */
export function validateConfig(f: { radiusKm: string; minRating: string; minCompletedServices: string; target: string; dailyCap: string }): string | null {
  const radius = parseNum(f.radiusKm);
  const rating = parseNum(f.minRating);
  const services = parseNum(f.minCompletedServices);
  const target = parseNum(f.target);
  const cap = parseNum(f.dailyCap);
  if (radius === null || radius < 1) return "O raio precisa ser de 1 km ou mais.";
  if (rating === null || rating < 0 || rating > 5) return "A nota mínima vai de 0 a 5.";
  if (services === null || services < 0 || !Number.isInteger(services)) return "O mínimo de serviços precisa ser um número inteiro.";
  if (target === null || target < 1 || !Number.isInteger(target)) return "A meta de membros precisa ser de 1 ou mais.";
  if (cap === null || cap < 1 || !Number.isInteger(cap)) return "O teto de convites por dia precisa ser de 1 ou mais.";
  return null;
}

export function ConfigSection({
  contractorUserId,
  config,
  canAdmin,
  vipWindowText,
  autoRemoveOn,
}: {
  contractorUserId: string;
  config: VipGroupConfig;
  canAdmin: boolean;
  vipWindowText: string;
  /** Saída automática ligada: subir a nota mínima tira gente do grupo. */
  autoRemoveOn: boolean;
}) {
  const { saveConfig } = useVipHealthMutations(contractorUserId);
  const [f, setF] = useState({
    radiusKm: String(config.radiusKm),
    roles: config.roles.join(", "),
    minRating: String(config.minRating),
    minCompletedServices: String(config.minCompletedServices),
    target: String(config.target),
    dailyCap: String(config.dailyCap),
  });
  const error = validateConfig(f);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const field = "h-11 md:h-9";

  const submit = () => {
    if (error) return;
    saveConfig.mutate({
      radiusKm: Number(f.radiusKm.replace(",", ".")),
      roles: f.roles.split(",").map((r) => r.trim()).filter(Boolean),
      minRating: Number(f.minRating.replace(",", ".")),
      minCompletedServices: Number(f.minCompletedServices),
      target: Number(f.target),
      dailyCap: Number(f.dailyCap),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <form className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="sm:col-span-2">
          <Label htmlFor="cfg-radius">Raio (km)</Label>
          <Input id="cfg-radius" inputMode="decimal" className={field} value={f.radiusKm} onChange={set("radiusKm")} disabled={!canAdmin} />
          {canAdmin && (
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Atalhos de raio">
              {RADIUS_SHORTCUTS.map((km) => (
                <Button key={km} type="button" size="sm" className="h-11 md:h-8" variant={f.radiusKm === String(km) ? "default" : "outline"} onClick={() => setF((p) => ({ ...p, radiusKm: String(km) }))}>
                  {km} km
                </Button>
              ))}
            </div>
          )}
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="cfg-roles">Funções (separadas por vírgula)</Label>
          <Input id="cfg-roles" className={field} value={f.roles} onChange={set("roles")} disabled={!canAdmin} />
          <p className="mt-1 text-[12px] text-[#94A3B8]">Sem escolher, vale as funções das vagas das lojas nos últimos 90 dias.</p>
        </div>
        <div>
          <Label htmlFor="cfg-rating">Nota mínima</Label>
          <Input id="cfg-rating" inputMode="decimal" className={field} value={f.minRating} onChange={set("minRating")} disabled={!canAdmin} />
          {autoRemoveOn && (
            <p className="mt-1 text-[12px] text-amber-800">Com a saída automática ligada, quem já está no grupo com a média abaixo desta nota sai em até 10 minutos depois de salvar.</p>
          )}
        </div>
        <div>
          <Label htmlFor="cfg-services">Serviços feitos, no mínimo</Label>
          <Input id="cfg-services" inputMode="numeric" className={field} value={f.minCompletedServices} onChange={set("minCompletedServices")} disabled={!canAdmin} />
        </div>
        <div>
          <Label htmlFor="cfg-target">Meta de membros</Label>
          <Input id="cfg-target" inputMode="numeric" className={field} value={f.target} onChange={set("target")} disabled={!canAdmin} />
        </div>
        <div>
          <Label htmlFor="cfg-cap">Teto de convites por dia</Label>
          <Input id="cfg-cap" inputMode="numeric" className={field} value={f.dailyCap} onChange={set("dailyCap")} disabled={!canAdmin} />
          <p className="mt-1 text-[12px] text-[#94A3B8]">Limite diário para o WhatsApp não bloquear o número principal.</p>
        </div>
        {canAdmin && (
          <div className="flex flex-col gap-1 sm:col-span-2">
            {error && <p role="alert" className="text-[12.5px] text-red-700">{error}</p>}
            <Button type="submit" className="h-11 w-full sm:w-auto sm:self-start md:h-9" disabled={!!error || saveConfig.isPending}>Salvar configuração</Button>
          </div>
        )}
      </form>
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-[13px] text-[#475569]">
        <p><strong className="text-[#0F172A]">Divulgação das vagas:</strong> {vipWindowText}</p>
        <p className="mt-1">Vale para todos os grupos. <Link href="/freela-vip/config" className="inline-flex min-h-11 items-center font-medium text-[#b7791f] hover:underline md:min-h-0">Mudar para todos os grupos</Link></p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Histórico

export function HistorySection({ history }: { history: VipHistoryItem[] }) {
  if (history.length === 0) {
    return <p className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-center text-[13px] text-[#94A3B8]">Nada registrado ainda neste grupo.</p>;
  }
  return (
    <ul className="flex flex-col divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-white">
      {history.map((h, i) => (
        <li key={`${h.at}-${i}`} className="flex flex-col gap-0.5 px-3 py-3 text-[13px]">
          <span className="font-medium text-[#0F172A]">{historyActionLabel(h.action)}{h.personName ? `: ${h.personName}` : ""}</span>
          <span className="text-[12px] text-[#64748B]">{h.adminEmailMasked ?? "sistema"} · {formatBrasilia(h.at)}</span>
          {h.note && <span className="text-[#475569]">{h.note}</span>}
        </li>
      ))}
    </ul>
  );
}
