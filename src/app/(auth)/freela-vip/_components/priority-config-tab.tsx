"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveVipPriorityConfig, useVipPriorityConfig } from "@/modules/admin/application/use-freela-vip";
import {
  PRIORITY_WINDOW_MAX,
  RELEASE_BEFORE_START_MAX,
  validateMinutes,
  vipPriorityConfigStatus,
  vipPriorityExplanation,
} from "@/modules/admin/application/vip-priority-presentation";
import { formatDate } from "@/modules/admin/application/freela-vip-presentation";
import { QueryError } from "./query-error";

/** Os dois tempos da janela VIP das vagas das lojas Premium (valem na próxima vaga publicada). */
export function PriorityConfigTab() {
  const { data, isLoading, isError, refetch } = useVipPriorityConfig();
  const save = useSaveVipPriorityConfig();
  const [windowMin, setWindowMin] = useState("30");
  const [beforeMin, setBeforeMin] = useState("60");
  const seeded = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!data) return;
    const stamp = data.updatedAt ?? "padrao";
    if (seeded.current === stamp) return;
    seeded.current = stamp;
    setWindowMin(String(data.priorityWindowMinutes));
    setBeforeMin(String(data.releaseBeforeStartMinutes));
  }, [data]);

  if (isLoading) return <div className="py-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>;
  if (isError || !data) return <QueryError message="Não foi possível carregar os tempos da janela." onRetry={() => refetch()} />;

  const w = validateMinutes(windowMin, PRIORITY_WINDOW_MAX);
  const b = validateMinutes(beforeMin, RELEASE_BEFORE_START_MAX);
  const valid = w.value !== null && b.value !== null;

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#64748B]">
        <Badge variant={data.enabled ? "success" : "muted"}>{data.enabled ? "Ligado" : "Desligado"}</Badge>
        <span>{vipPriorityConfigStatus(data)}{data.persisted ? ` Salvo em ${formatDate(data.updatedAt)}.` : ""}</span>
      </div>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <h3 className="mb-1 text-[14px] font-semibold">Janela do grupo VIP</h3>
        <p className="mb-3 text-[12.5px] text-[#64748B]">{vipPriorityExplanation(w.value, b.value)}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pr-window">Minutos só no grupo VIP</Label>
            <Input id="pr-window" inputMode="numeric" value={windowMin} onChange={(e) => setWindowMin(e.target.value)} />
            <p className="mt-1 text-[12px] text-[#64748B]">Padrão: 30. Com 0, a vaga vai para todos na hora.</p>
            {w.error && <p className="mt-1 text-[12.5px] text-[#B91C1C]">{w.error}</p>}
          </div>
          <div>
            <Label htmlFor="pr-before">Sai para todos, no máximo, minutos antes do início</Label>
            <Input id="pr-before" inputMode="numeric" value={beforeMin} onChange={(e) => setBeforeMin(e.target.value)} />
            <p className="mt-1 text-[12px] text-[#64748B]">Padrão: 60.</p>
            {b.error && <p className="mt-1 text-[12.5px] text-[#B91C1C]">{b.error}</p>}
          </div>
        </div>
        <p className="mt-3 text-[12px] text-[#64748B]">
          Vale para as vagas publicadas depois de salvar; a vaga já publicada mantém o prazo com que nasceu. Para soltar uma vaga antes
          do prazo, use o botão “Liberar para todos agora” na ficha da vaga (Vagas).
        </p>
      </section>
      <div>
        <Button
          disabled={!valid || save.isPending}
          onClick={() => valid && save.mutate({ priorityWindowMinutes: w.value as number, releaseBeforeStartMinutes: b.value as number })}
        >
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Salvar"}
        </Button>
      </div>
    </div>
  );
}
