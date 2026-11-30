"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveVipStandbyConfig, useVipStandbyConfig } from "@/modules/admin/application/use-freela-vip";
import { formatDate } from "@/modules/admin/application/freela-vip-presentation";
import { validateInactivityDays, vipStandbyConfigStatus } from "@/modules/admin/application/vip-standby-presentation";
import { QueryError } from "./query-error";

/** Dias sem serviço para o aviso na tela de integrantes. Só aviso: ninguém sai da lista sozinho. */
export function StandbyConfigTab() {
  const { data, isLoading, isError, refetch } = useVipStandbyConfig();
  const save = useSaveVipStandbyConfig();
  const [days, setDays] = useState("30");
  const seeded = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!data) return;
    const stamp = data.updatedAt ?? "padrao";
    if (seeded.current === stamp) return;
    seeded.current = stamp;
    setDays(String(data.inactivityNoticeDays));
  }, [data]);

  if (isLoading) return <div className="py-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>;
  if (isError || !data) return <QueryError message="Não foi possível carregar o aviso de inatividade." onRetry={() => refetch()} />;

  const draft = validateInactivityDays(days);

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#64748B]">
        <Badge variant={data.enabled ? "success" : "muted"}>{data.enabled ? "Ligado" : "Desligado"}</Badge>
        <span>{vipStandbyConfigStatus(data)}{data.persisted ? ` Salvo em ${formatDate(data.updatedAt)}.` : ""}</span>
      </div>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <h3 className="mb-1 text-[14px] font-semibold">Aviso “sem serviço há N dias”</h3>
        <p className="mb-3 text-[12.5px] text-[#64748B]">
          Na lista de integrantes de cada grupo, a pessoa que está há {draft.value ?? "N"} dias ou mais sem concluir um serviço
          ganha um aviso, com a conta e a data usada. É só um aviso para a equipe olhar: não existe saída automática por falta de serviço.
        </p>
        <Label htmlFor="sb-days">Dias sem serviço</Label>
        <Input id="sb-days" inputMode="numeric" className="max-w-[160px]" value={days} onChange={(e) => setDays(e.target.value)} />
        {draft.error && <p className="mt-1 text-[12.5px] text-[#B91C1C]">{draft.error}</p>}
      </section>
      <div>
        <Button disabled={draft.value === null || save.isPending} onClick={() => draft.value !== null && save.mutate({ inactivityNoticeDays: draft.value })}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Salvar"}
        </Button>
      </div>
    </div>
  );
}
