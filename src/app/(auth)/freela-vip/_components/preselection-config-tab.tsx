"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useSaveVipPreselectionConfig, useVipPreselectionConfig } from "@/modules/admin/application/use-freela-vip";
import { formatDate } from "@/modules/admin/application/freela-vip-presentation";
import {
  DEFAULT_RATING_CUT,
  formatRatingCut,
  PRESELECTION_INDICATORS,
  RATING_CUT_MIN_RATINGS,
  validatePreselectionDraft,
} from "@/modules/admin/application/freela-vip-preselection";
import { QueryError } from "./query-error";

/** Pesos dos 6 indicadores, folga padrão, nº padrão de vagas (X) e nota de corte da pré-seleção nova — sem deploy. */
export function PreselectionConfigTab() {
  const { data, isLoading, isError, refetch } = useVipPreselectionConfig();
  const save = useSaveVipPreselectionConfig();
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [slack, setSlack] = useState("50");
  const [members, setMembers] = useState("30");
  const [minRating, setMinRating] = useState(formatRatingCut(DEFAULT_RATING_CUT));
  const seeded = useRef<string | null | undefined>(undefined);

  // Só re-semeia quando a configuração salva muda; refetch não apaga o que o admin está digitando.
  useEffect(() => {
    if (!data) return;
    const stamp = data.updatedAt ?? "padrao";
    if (seeded.current === stamp) return;
    seeded.current = stamp;
    setWeights(Object.fromEntries(PRESELECTION_INDICATORS.map((i) => [i.key, String(data.weights[i.key] ?? 0)])));
    setSlack(String(data.defaultSlackPercent));
    setMembers(String(data.defaultTargetMembers));
    setMinRating(formatRatingCut(data.minAverageRating));
  }, [data]);

  if (isLoading) return <div className="py-8 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>;
  if (isError || !data) return <QueryError message="Não foi possível carregar a configuração da pré-seleção." onRetry={() => refetch()} />;

  // API antiga (sem o campo): a seção some e o campo não vai no PUT (a API recusaria campo desconhecido).
  const hasRatingCut = data.minAverageRating !== undefined;
  const draft = validatePreselectionDraft({ weights, slack, members, ...(hasRatingCut ? { minRating } : {}) });
  const sum = PRESELECTION_INDICATORS.reduce((a, i) => a + (Number.isFinite(Number(weights[i.key])) ? Number(weights[i.key]) : 0), 0);

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#64748B]">
        <Badge variant={data.enabled ? "success" : "muted"}>{data.enabled ? "Pré-seleção nova ligada" : "Pré-seleção nova desligada"}</Badge>
        <span>
          {data.persisted ? `Salva em ${formatDate(data.updatedAt)}.` : "Usando os valores padrão (nada salvo ainda)."}
          {data.enabled ? "" : " Pode editar agora: vale quando a chave for ligada."}
        </span>
      </div>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <h3 className="mb-1 text-[14px] font-semibold">Pesos dos indicadores (soma {sum})</h3>
        <p className="mb-3 text-[12.5px] text-[#64748B]">
          A nota de 0 a 100 = soma (parte atingida de cada indicador × peso) ÷ soma dos pesos × 100. Os pesos não precisam somar 100.
          Peso 0 tira o indicador da conta. Não há como incluir recusa de convite, aceite ou tempo de uso: não entram na seleção.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PRESELECTION_INDICATORS.map((i) => (
            <div key={i.key}>
              <Label htmlFor={`pw-${i.key}`}>{i.label}</Label>
              <Input id={`pw-${i.key}`} inputMode="numeric" value={weights[i.key] ?? ""} onChange={(e) => setWeights({ ...weights, [i.key]: e.target.value })} />
              <p className="mt-0.5 text-[11.5px] text-[#94A3B8]">{i.hint}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <h3 className="mb-1 text-[14px] font-semibold">Convites</h3>
        <p className="mb-3 text-[12.5px] text-[#64748B]">Convites = vagas do grupo + folga. Exemplo com os valores abaixo: {draft.example}.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><Label htmlFor="pc-members">Vagas por grupo (padrão)</Label><Input id="pc-members" inputMode="numeric" value={members} onChange={(e) => setMembers(e.target.value)} /></div>
          <div><Label htmlFor="pc-slack">Folga de convites (%)</Label><Input id="pc-slack" inputMode="numeric" value={slack} onChange={(e) => setSlack(e.target.value)} /></div>
        </div>
        <p className="mt-2 text-[12px] text-[#64748B]">Para convidar o dobro das vagas (ex.: 30 vagas e 60 convites), use folga de 100%. Cada ciclo pode ter a sua folga.</p>
      </section>
      {hasRatingCut && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <h3 className="mb-1 text-[14px] font-semibold">Nota de corte</h3>
          <p className="mb-3 text-[12.5px] text-[#64748B]">
            Quem tem média de avaliações abaixo da nota de corte sai da pré-seleção. Quem tem menos de {RATING_CUT_MIN_RATINGS} avaliações
            não é cortado (novato segue na lista). Deixe vazio para não cortar ninguém. Cada ciclo pode ter a sua nota.
          </p>
          <div className="max-w-[12rem]">
            <Label htmlFor="pc-min-rating">Média mínima (0 a 5)</Label>
            <Input id="pc-min-rating" inputMode="decimal" placeholder="vazio = sem corte" value={minRating} onChange={(e) => setMinRating(e.target.value)} />
          </div>
        </section>
      )}
      {draft.errors.length > 0 && <ul className="list-disc pl-5 text-[12.5px] text-[#B91C1C]">{draft.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div>
        <Button disabled={draft.errors.length > 0 || save.isPending} onClick={() => draft.value && save.mutate(draft.value)}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Salvar"}
        </Button>
      </div>
    </div>
  );
}
