"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlatformParameter } from "@/modules/admin/infrastructure/platform-parameters-api";
import { usePlatformParameters } from "@/modules/admin/application/use-platform-parameters";
import {
  PARAMETER_SUBJECTS,
  parameterSubjectOf,
  parameterSubjectTitle,
  type ParameterSubjectId,
} from "@/modules/admin/application/platform-parameters-presentation";
import { normalizeText } from "@/modules/admin/application/search-text";
import { useAuth } from "@/modules/auth/application/use-auth";
import { useRotationSummary } from "@/modules/admin/application/use-rotation";
import { situationLine } from "@/modules/admin/application/rotation-presentation";
import { EditDialog, HistoryDialog } from "./parameter-dialogs";
import { ParameterRow } from "./parameter-row";
import { SUPER_ADMIN_ONLY_HINT } from "./super-admin-hint";
import { useGroupParam } from "./use-group-param";

/**
 * Cabeçalho do grupo do rodízio: a situação da chave (só leitura), a frase-resumo que a API manda
 * (o front não calcula o aviso) e o atalho para a página. Só é montado quando a API devolveu as
 * chaves `rotation.*`; com `OFF` elas nem vêm e este bloco não existe.
 */
function RotationGroupHeader() {
  const summary = useRotationSummary();
  const data = summary.data;
  return (
    <div data-testid="rotation-group-header" className="mt-1 space-y-1 text-xs text-[#737373]">
      {data && <p>{situationLine(data.mode)}</p>}
      {data?.sentence && <p className="text-[#1d1d1b]">{data.sentence}</p>}
      <Link href="/rodizio" className="inline-block font-medium text-[#1d1d1b] underline underline-offset-2">
        Ver relatório do rodízio
      </Link>
    </div>
  );
}

/** Todas as regras do grupo têm a mesma ajuda: ela aparece uma vez, no topo do grupo. */
function commonHelp(params: PlatformParameter[]): string | null {
  if (params.length < 2) return null;
  const first = params[0].help;
  return first && params.every((p) => p.help === first) ? first : null;
}

function groupSummary(params: PlatformParameter[]): string {
  const n = params.length;
  const count = `${n} ${n === 1 ? "regra" : "regras"}`;
  const on = params.filter((p) => p.inEffect).length;
  if (on === n) return `${count} · em vigor`;
  if (on === 0) return `${count} · guardadas, regra desligada`;
  return `${count} · ${on} em vigor`;
}

/**
 * Aba "Regras": números que o suporte ajusta sem versão nova do site ou do app, agrupados por
 * assunto. Qualquer admin vê; só super-admin altera (a API também recusa). Mudar pede motivo e vale
 * para as próximas vagas abertas.
 */
export function ParametersPanel() {
  const { isSuperAdmin } = useAuth();
  const query = usePlatformParameters();
  const [editing, setEditing] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useGroupParam();
  const params = query.data ?? [];
  const historyParam = params.find((p) => p.key === history);

  const q = normalizeText(search);
  const matches = (p: PlatformParameter) =>
    normalizeText(`${p.label}\n${p.help}\n${parameterSubjectTitle(parameterSubjectOf(p.key))}`).includes(q);

  const renderRow = (param: PlatformParameter, helpHere: boolean, tag?: string) => (
    <ParameterRow
      key={param.key}
      param={param}
      canEdit={isSuperAdmin}
      showHelp={helpHere}
      groupTag={tag}
      onEdit={setEditing}
      onHistory={setHistory}
    />
  );

  return (
    <div className="mb-6 rounded-xl border border-[#e5e5e5] bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-[#1d1d1b]">Regras</h2>
      <p className="mt-1 text-xs text-[#737373]">Valem para as próximas vagas abertas. Mudar pede motivo.</p>
      {!isSuperAdmin && (
        <p className="mt-3 rounded-lg bg-[#f7f7f7] px-3 py-2 text-xs text-[#525252]">Só leitura. {SUPER_ADMIN_ONLY_HINT}</p>
      )}

      {query.isLoading ? (
        <div role="status" aria-label="Carregando regras" className="mt-4 space-y-2">
          {PARAMETER_SUBJECTS.slice(0, 7).map((s) => (
            <div key={s.id} className="h-11 animate-pulse rounded-lg bg-[#f0f0f0]" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-red-600">Não foi possível atualizar agora.</span>
          <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={() => query.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" aria-hidden />
            <Input
              type="search"
              aria-label="Buscar regra"
              className="pl-9"
              placeholder="Buscar regra"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {q ? (
            (() => {
              const found = params.filter(matches);
              return found.length === 0 ? (
                <div className="mt-4 text-sm text-[#525252]">
                  <p>Nenhuma regra com “{search.trim()}”.</p>
                  <Button variant="outline" size="sm" className="mt-2 min-h-11 sm:min-h-0" onClick={() => setSearch("")}>
                    Limpar busca
                  </Button>
                </div>
              ) : (
                <div className="mt-3">
                  {found.map((p) => renderRow(p, true, parameterSubjectTitle(parameterSubjectOf(p.key))))}
                </div>
              );
            })()
          ) : (
            <div className="mt-3 divide-y divide-[#f0f0f0]">
              {PARAMETER_SUBJECTS.map((subject) => {
                const list = params.filter((p) => parameterSubjectOf(p.key) === subject.id);
                if (list.length === 0) return null;
                const open = openId === subject.id;
                const help = commonHelp(list);
                return (
                  <section key={subject.id}>
                    <h3 className="m-0">
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={`regras-${subject.id}`}
                        onClick={() => setOpenId(open ? null : subject.id)}
                        className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm sm:min-h-0"
                      >
                        {open ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                        <span className="font-semibold text-[#1d1d1b]">{subject.title}</span>
                        <span className="text-xs font-normal text-[#737373]">{groupSummary(list)}</span>
                      </button>
                    </h3>
                    {open && (
                      <div id={`regras-${subject.id}`}>
                        {(subject.id as ParameterSubjectId) === "rodizio" && <RotationGroupHeader />}
                        {help && <p className="mt-1 text-xs text-[#737373]">{help}</p>}
                        {list.map((p) => renderRow(p, !help))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {editing && <EditDialog paramKey={editing} params={params} onClose={() => setEditing(null)} />}
      {historyParam && <HistoryDialog param={historyParam} onClose={() => setHistory(null)} />}
    </div>
  );
}
