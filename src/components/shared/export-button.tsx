"use client";

/** "Baixar planilha": um diálogo diz o que vai sair antes, e arquivo cortado não é salvo. */
import { useEffect, useId, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { blobText, downloadBlob, rethrowBlobError } from "@/lib/download-blob";
import { apiErrorOf, type ApiError } from "@/modules/admin/infrastructure/api-error";
import { failureText, formatCount, type ListNoun } from "@/modules/shared/domain/server-list-texts";

export interface ExportButtonProps {
  /** Baixa o arquivo. Passar `timeout: 0` e o `signal` no pedido (e `responseType: "blob"`). */
  download: (signal: AbortSignal) => Promise<{ blob: Blob; filename: string }>;
  noun: ListNoun;
  total: { value: number; approx: boolean } | null;
  activeFilters: { label: string; value: string }[];
  /** "nome, telefone, e-mail e cidade": escrito em cada tela, conferido com as colunas do arquivo. */
  personalData: string;
  /** Aviso de transição, antes de baixar. */
  warning?: string;
  /** false enquanto a rota não grava o registro: esconde a frase "Fica registrado". */
  recorded: boolean;
  /**
   * A lista está trocando de filtro: o total na mão ainda é o anterior. Toda tela ligada ao
   * `useServerTable` passa `updating={table.isFiltering}`.
   */
  updating?: boolean;
}

/** A última linha que a API escreve quando a exportação falha no meio. */
const INCOMPLETE = "ERRO: exportação incompleta";

/** Anel escuro: o âmbar do `Button` não passa no contraste. */
const BUTTON_FOCUS = "focus-visible:ring-[#1d1d1b] focus-visible:ring-offset-2";

const TEXTS = {
  incomplete: "O arquivo saiu incompleto e não foi salvo. Tente de novo.",
  running: "Já há uma exportação em andamento. Tente de novo em um minuto.",
  offline: "Não conseguimos gerar a planilha. Confira a conexão e tente de novo.",
  server: "O servidor não conseguiu gerar a planilha. Tente de novo em alguns minutos.",
  failed: "Não conseguimos gerar a planilha. Tente de novo em alguns minutos.",
};

/** Só a falha sem resposta manda olhar a conexão. */
function exportFailureText({ status, code }: ApiError, noun: ListNoun) {
  if (code === "EXPORT_RUNNING") return TEXTS.running;
  if (status === null) return TEXTS.offline;
  if (status === 403) return failureText("forbidden", noun);
  return status >= 500 ? TEXTS.server : TEXTS.failed;
}

export function ExportButton({ download, noun, total, activeFilters, personalData, warning, recorded, updating = false }: ExportButtonProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const nothing = !updating && total?.value === 0;

  useEffect(() => {
    if (open) title.current?.focus();
  }, [open]);
  useEffect(() => () => running.current?.abort(), []);

  const close = () => {
    running.current?.abort();
    running.current = null;
    setOpen(false);
    setStatus("idle");
    setError(null);
    trigger.current?.focus();
  };

  const start = async () => {
    const controller = new AbortController();
    running.current = controller;
    setStatus("running");
    setError(null);
    try {
      const { blob, filename } = await download(controller.signal);
      const end = await blobText(blob.slice(-300));
      if (controller.signal.aborted) return;
      if (end.includes(INCOMPLETE)) {
        setError(TEXTS.incomplete);
        setStatus("idle");
        return;
      }
      downloadBlob(blob, filename);
      setStatus("done");
    } catch (failure) {
      // Pedido em Blob: o corpo do erro também chega como Blob.
      const read = await rethrowBlobError(failure).catch(apiErrorOf);
      if (controller.signal.aborted) return;
      setError(exportFailureText(read, noun));
      setStatus("idle");
    }
  };

  return (
    <div className="flex flex-col items-end">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        disabled={nothing || (updating && !open)}
        onClick={() => setOpen(true)}
        className={`h-11 md:h-9 ${BUTTON_FOCUS}`}
      >
        <Download aria-hidden className="h-4 w-4" />
        Baixar planilha
      </Button>
      {nothing && <p className="mt-1 text-xs text-[#525252]">Não há linhas para baixar com esses filtros.</p>}

      {/* Clique fora não cancela uma planilha que está sendo gerada. */}
      <Dialog open={open} onOpenChange={() => status !== "running" && close()}>
        <DialogContent
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            // Planilha sendo gerada: só o botão "Cancelar" interrompe.
            if (status === "running") e.preventDefault();
            else close();
          }}
        >
          <h2 ref={title} id={titleId} tabIndex={-1} className="text-lg font-bold text-[#1d1d1b]" style={{ fontFamily: "var(--font-display)" }}>
            Baixar planilha
          </h2>
          <div className="mt-3 max-h-[55vh] space-y-2 overflow-y-auto text-sm text-[#525252]">
            {updating && <p>Atualizando a lista…</p>}
            {!updating && total && (
              <p>
                {total.value === 1 ? "Vai sair" : "Vão sair"} {total.approx ? "cerca de " : ""}
                {formatCount(total.value)} {total.value === 1 ? noun.one : noun.many}.
              </p>
            )}
            <p>
              {activeFilters.length
                ? `Filtros: ${activeFilters.map((f) => `${f.label} ${f.value}`).join(" · ")}`
                : "Sem filtros: vai a base inteira."}
            </p>
            <p>O arquivo leva dados pessoais: {personalData}.</p>
            {recorded && <p>Fica registrado quem baixou, quando e com quais filtros.</p>}
            {warning && <p className="text-[#8a5300]">{warning}</p>}
          </div>
          <div role="status" className="mt-3 text-sm text-[#1d1d1b]">
            {status === "running" && (
              <p className="flex items-center gap-2">
                <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                Gerando o arquivo… Pode levar alguns minutos. Não feche esta aba.
              </p>
            )}
            {status === "done" && <p>Planilha baixada.</p>}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
              {status === "done" ? "Fechar" : "Cancelar"}
            </Button>
            {status !== "done" && (
              <Button type="button" variant="secondary" onClick={() => void start()} disabled={status === "running" || updating} className={`h-11 md:h-9 ${BUTTON_FOCUS}`}>
                Baixar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
