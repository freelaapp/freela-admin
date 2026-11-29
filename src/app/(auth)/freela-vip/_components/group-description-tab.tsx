"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useSaveVipDescriptionTemplate,
  useVipDescriptionTemplate,
} from "@/modules/admin/application/use-vip-groups";
import { QueryError } from "./query-error";

const MAX = 2048;

/**
 * Modelo da descrição que cada grupo VIP recebe ao ser criado (Freela VIP v2). Variáveis:
 * {rede} nome da loja, {cidade}, {regras_url} link das regras e {suporte} telefone de suporte.
 * Linha que fica sem valor (sem link, sem telefone) some sozinha. Vazio volta ao modelo padrão.
 */
export function GroupDescriptionTab() {
  const { data, isLoading, isError, refetch } = useVipDescriptionTemplate();
  const save = useSaveVipDescriptionTemplate();
  const [draft, setDraft] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="py-8 text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      </div>
    );
  }
  if (isError || !data) return <QueryError message="Não foi possível carregar o modelo." onRetry={() => refetch()} />;

  const value = draft ?? data.template;
  const dirty = value !== data.template;
  const variables = data.variables ?? ["{rede}", "{cidade}", "{regras_url}", "{suporte}"];

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[14px] font-semibold">Descrição dos grupos VIP</h3>
        <Badge variant="secondary">{data.isDefault ? "padrão" : "personalizada"}</Badge>
      </div>
      <p className="text-[12.5px] text-[#64748B]">
        Este texto vai nas informações de todo grupo VIP novo. Variáveis: {variables.join(" ")}. Para grupos já criados,
        use “Aplicar descrição e admins” na tela da loja. Não prometa ganho nem fale em obrigação: o grupo é só um aviso
        antecipado das vagas.
      </p>
      <textarea
        aria-label="Modelo da descrição do grupo VIP"
        className="min-h-[220px] w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm"
        maxLength={MAX}
        value={value}
        onChange={(e) => setDraft(e.target.value)}
      />
      <p className="text-right text-[12px] text-[#94A3B8]">{value.length}/{MAX}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!dirty || !value.trim() || save.isPending}
          onClick={() => save.mutate(value, { onSuccess: () => setDraft(null) })}
        >
          Salvar
        </Button>
        <Button size="sm" variant="outline" disabled={!dirty} onClick={() => setDraft(null)}>
          Desfazer
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={data.isDefault || save.isPending}
          onClick={() => {
            if (window.confirm("Voltar ao modelo padrão? O texto personalizado será perdido.")) {
              save.mutate("", { onSuccess: () => setDraft(null) });
            }
          }}
        >
          Voltar ao padrão
        </Button>
      </div>
    </section>
  );
}
