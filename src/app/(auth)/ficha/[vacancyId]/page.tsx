"use client";

import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useParams } from "next/navigation";
import { ChevronDown, ChevronRight, FileDown, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LegalHoldsPanel } from "@/components/admin/records/legal-hold-dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { HiringRecord, PrintedRecord, RecordSection } from "@/modules/admin/infrastructure/hiring-record-api";
import {
  useDownloadHiringRecordCsv,
  useHiringRecord,
  usePrintHiringRecord,
} from "@/modules/admin/application/use-hiring-record";
import {
  RECORD_DISABLED_TEXT,
  RECORD_EMPTY_TEXT,
  RECORD_ERROR_TEXT,
  RECORD_FORBIDDEN_TEXT,
  RECORD_NOT_FOUND_TEXT,
  actorLabel,
  channelLabel,
  contractBodyForPrint,
  exportLine,
  insuranceLine,
  itemDataPairs,
  itemWhen,
  orderedSections,
  printedHeader,
  recordCompanyLine,
  recordShiftLine,
  rpaCalc,
  rpaLines,
  sectionHeading,
} from "@/modules/admin/application/ficha-presentation";
import { withNoScriptPolicy } from "@/modules/admin/application/vacancy-documents-open";
import { exportErrorText } from "@/modules/admin/application/records-export-presentation";

const BLOCK = "rounded-lg border border-[#e5e5e5] bg-white p-4 print:border-0 print:p-0";
const MUTED = "text-xs text-[#737373]";

/**
 * Ficha da contratação (risco trabalhista F4, 6.3; A4; `ux-f3-f4.md` §5.3). Página própria, porque é
 * longa, imprimível e tem link. Só com `RECORDS` (sem ela a API responde 403 e a página diz que o
 * usuário não tem acesso). Abrir a ficha grava `VIEW` na trilha da API.
 *
 * Impressão (Q13): "Imprimir (PDF)" grava `PRINT` na API, preenche o cabeçalho "gerada em … por …" e
 * chama `window.print()`. O CSS de impressão abre todas as seções (o corpo recolhido continua no DOM,
 * só escondido na tela), não corta item no meio e põe, depois das 12 seções, o contrato, a conta do RPA
 * e o seguro, cada um começando em página nova.
 */
export default function FichaPage() {
  const params = useParams<{ vacancyId: string }>();
  const vacancyId = params?.vacancyId ?? null;
  const query = useHiringRecord(vacancyId);

  if (!vacancyId) return <p className="text-sm text-[#737373]">{RECORD_NOT_FOUND_TEXT}</p>;

  if (query.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Carregando a ficha">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-full" />
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" data-testid="ficha-skeleton" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    const e = apiErrorOf(query.error);
    const text =
      e.status === 403
        ? (e.message ?? RECORD_FORBIDDEN_TEXT)
        : e.status === 404
          ? RECORD_NOT_FOUND_TEXT
          : RECORD_ERROR_TEXT;
    return (
      <div className="space-y-3" role="alert">
        <h1 className="text-2xl font-bold text-[#1d1d1b]">Ficha da contratação</h1>
        <p className="text-sm text-red-700">{text}</p>
        {e.status !== 403 && e.status !== 404 && (
          <Button variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        )}
      </div>
    );
  }

  const result = query.data;
  if (!result) return null;
  if (result.disabled) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-[#1d1d1b]">Ficha da contratação</h1>
        <p className="text-sm text-[#737373]">{RECORD_DISABLED_TEXT}</p>
      </div>
    );
  }
  return <FichaView vacancyId={vacancyId} record={result.record} />;
}

function FichaView({ vacancyId, record }: { vacancyId: string; record: HiringRecord }) {
  const sections = useMemo(() => orderedSections(record.sections), [record.sections]);
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set());
  const [printed, setPrinted] = useState<PrintedRecord | null>(null);
  const print = usePrintHiringRecord(vacancyId);
  const csv = useDownloadHiringRecordCsv(vacancyId);
  const contractBody = useMemo(
    () => contractBodyForPrint(record.attachments.contractHtml),
    [record.attachments.contractHtml],
  );
  const allOpen = sections.every((s) => openKeys.has(s.key));

  const toggle = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const onPrint = () => {
    print.mutate(undefined, {
      onSuccess: (p) => {
        // O cabeçalho "gerada em … por …" precisa estar no DOM ANTES de a janela de impressão abrir.
        flushSync(() => setPrinted(p));
        window.print();
      },
      onError: (err) => toast.error(exportErrorText(apiErrorOf(err))),
    });
  };

  const onCsv = () => {
    csv.mutate(undefined, {
      onSuccess: () => toast.success("CSV baixado."),
      onError: (err) => toast.error(exportErrorText(apiErrorOf(err))),
    });
  };

  const openContract = () => {
    if (!record.attachments.contractHtml) return;
    const url = URL.createObjectURL(
      new Blob([withNoScriptPolicy(record.attachments.contractHtml)], { type: "text/html;charset=utf-8" }),
    );
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="space-y-4 print:space-y-3" data-testid="ficha">
      {printed && (
        <p className="text-xs text-[#737373] print:text-sm print:text-black" data-testid="ficha-printed-header">
          {printedHeader(printed)}
        </p>
      )}

      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[#1d1d1b]" style={{ fontFamily: "var(--font-display)" }}>
          Ficha da contratação
        </h1>
        <p className="text-sm font-medium text-[#1d1d1b]">{recordCompanyLine(record)}</p>
        <p className="text-sm text-[#525252]">{recordShiftLine(record)}</p>
        {record.vacancy.contractor.fromVault && (
          <p className={MUTED}>Dados da empresa lidos do cofre de registros (conta excluída).</p>
        )}
        {record.retention?.text && (
          <p className="text-sm text-[#1d1d1b]" data-testid="ficha-retention">
            {record.retention.text}
          </p>
        )}
      </header>

      <LegalHoldsPanel subjectType="VACANCY" subjectId={vacancyId} holds={record.legalHolds} />

      {record.legacyNotice && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="ficha-legacy">
          {record.legacyNotice}
        </p>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => setOpenKeys(allOpen ? new Set() : new Set(sections.map((s) => s.key)))}
        >
          {allOpen ? "Fechar tudo" : "Abrir tudo"}
        </Button>
        <Button className="min-h-11" onClick={onPrint} disabled={print.isPending}>
          {print.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Printer className="mr-2 h-4 w-4" aria-hidden />
          )}
          Imprimir (PDF)
        </Button>
        <Button variant="outline" className="min-h-11" onClick={onCsv} disabled={csv.isPending}>
          {csv.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <FileDown className="mr-2 h-4 w-4" aria-hidden />
          )}
          Baixar CSV
        </Button>
      </div>

      <div className="space-y-2">
        {sections.map((section) => (
          <SectionBlock
            key={section.key}
            section={section}
            open={openKeys.has(section.key)}
            onToggle={() => toggle(section.key)}
          />
        ))}
      </div>

      {/* Anexos (Q13). Na tela: a conta do RPA, o seguro e o botão do contrato. Na impressão: os três,
          cada um começando em página nova, depois das 12 seções. */}
      <section className={`${BLOCK} space-y-3 print:hidden`} aria-labelledby="ficha-anexos">
        <h2 id="ficha-anexos" className="text-sm font-semibold text-[#1d1d1b]">
          Anexos da impressão
        </h2>
        {record.attachments.contractHtml ? (
          <Button variant="outline" size="sm" onClick={openContract}>
            Abrir o contrato
          </Button>
        ) : (
          <p className={MUTED}>Contrato: {RECORD_EMPTY_TEXT}</p>
        )}
        <RpaBlock rpa={record.attachments.rpa} />
        <p className="text-sm text-[#1d1d1b]">
          {insuranceLine(record.attachments.insurance) ?? `Seguro: ${RECORD_EMPTY_TEXT}`}
        </p>
      </section>

      <div className="hidden print:block">
        <section className="break-before-page" aria-label="Contrato">
          <h2 className="mb-2 text-base font-semibold">Contrato</h2>
          {contractBody ? (
            <div className="ficha-contract" dangerouslySetInnerHTML={{ __html: contractBody }} />
          ) : (
            <p>{RECORD_EMPTY_TEXT}</p>
          )}
        </section>
        <section className="break-before-page" aria-label="Recibo e retenções">
          <h2 className="mb-2 text-base font-semibold">Recibo (RPA) e retenções</h2>
          <RpaBlock rpa={record.attachments.rpa} />
        </section>
        <section className="break-before-page" aria-label="Seguro">
          <h2 className="mb-2 text-base font-semibold">Seguro</h2>
          <p>{insuranceLine(record.attachments.insurance) ?? RECORD_EMPTY_TEXT}</p>
        </section>
      </div>

      <section className={`${BLOCK} print:hidden`} aria-labelledby="ficha-exports">
        <h2 id="ficha-exports" className="mb-2 text-sm font-semibold text-[#1d1d1b]">
          Exportações
        </h2>
        {record.exports.length === 0 ? (
          <p className={MUTED}>{RECORD_EMPTY_TEXT}</p>
        ) : (
          <ul className="space-y-1 text-sm text-[#1d1d1b]">
            {record.exports.map((e, i) => (
              <li key={`${e.createdAt}-${i}`}>{exportLine(e)}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SectionBlock({
  section,
  open,
  onToggle,
}: {
  section: RecordSection;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = `ficha-secao-${section.key}`;
  return (
    <section className={BLOCK} data-testid={`ficha-section-${section.key}`}>
      <h2 className="text-sm font-semibold text-[#1d1d1b]">
        <button
          type="button"
          className="flex w-full items-center gap-2 text-left"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          {open ? (
            <ChevronDown className="h-4 w-4 shrink-0 print:hidden" aria-hidden />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 print:hidden" aria-hidden />
          )}
          {sectionHeading(section)}
        </button>
      </h2>
      {/* O corpo recolhido continua no DOM: a impressão abre tudo. */}
      <div id={bodyId} className={open ? "mt-2" : "mt-2 hidden print:block"}>
        {section.note && <p className={`${MUTED} mb-1`}>{section.note}</p>}
        {section.items.length === 0 ? (
          <p className={MUTED}>{RECORD_EMPTY_TEXT}</p>
        ) : (
          <ol className="space-y-2">
            {section.items.map((item, i) => {
              const ch = channelLabel(item.channel);
              const pairs = itemDataPairs(item);
              return (
                <li key={`${item.at}-${i}`} className="break-inside-avoid border-l-2 border-[#eca826]/40 pl-3">
                  <p className={MUTED}>
                    <time dateTime={item.at}>{itemWhen(item.at)}</time>
                    {" · "}
                    {actorLabel(item.actor)}
                    {ch ? ` · ${ch}` : ""}
                    {item.ip ? ` · IP ${item.ip}` : ""}
                  </p>
                  <p className="text-sm text-[#1d1d1b]">{item.text}</p>
                  {pairs.length > 0 && (
                    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-[#525252]">
                      {pairs.map((p) => (
                        <div key={p.key} className="contents">
                          <dt className="font-medium">{p.key}</dt>
                          <dd className="break-all">{p.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

function RpaBlock({ rpa }: { rpa: HiringRecord["attachments"]["rpa"] }) {
  if (!rpa) return <p className={MUTED}>Recibo (RPA): {RECORD_EMPTY_TEXT}</p>;
  return (
    <div className="space-y-1 text-sm text-[#1d1d1b]">
      <dl className="grid grid-cols-[1fr_auto] gap-x-4">
        {rpaLines(rpa).map((l) => (
          <div key={l.label} className="contents">
            <dt>{l.label}</dt>
            <dd className="text-right tabular-nums">{l.value}</dd>
          </div>
        ))}
      </dl>
      <p className={MUTED}>{rpaCalc(rpa)}</p>
    </div>
  );
}
