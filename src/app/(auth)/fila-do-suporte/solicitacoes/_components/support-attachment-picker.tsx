"use client";

import { useRef } from "react";
import { ImageIcon, Loader2, Paperclip, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SupportAttachmentRules } from "@/modules/admin/infrastructure/support-requests-api";
import type { SupportAttachmentUploads } from "@/modules/admin/application/use-support-attachment-uploads";
import {
  formatFileSize,
  maxPerMessageHint,
  requestFullNotice,
} from "@/modules/admin/application/support-attachments-presentation";

/**
 * "Anexar foto" na caixa de resposta (`04-suporte-anexos.md`, 4.11). Só aparece com as regras da API
 * (`attachmentRules`); sem elas, nada muda na tela. Cada foto escolhida vira um cartãozinho com a
 * miniatura local, "Enviando…" e depois o tamanho, e um "×" para tirar. Falhou: a frase da API e
 * "Tentar de novo". No celular, os cartõezinhos ficam um embaixo do outro.
 */
export function SupportAttachmentPicker({
  rules,
  uploads,
  disabled,
}: {
  rules: SupportAttachmentRules | null;
  uploads: SupportAttachmentUploads;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { items, notice } = uploads;
  if (!rules && items.length === 0) return null;

  return (
    <div className="mt-3" data-testid="support-attachment-picker">
      {rules && (
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <input
            ref={inputRef}
            type="file"
            accept={rules.contentTypes.join(",")}
            multiple
            className="hidden"
            data-testid="support-attachment-input"
            onChange={(event) => {
              const files = event.target.files ? Array.from(event.target.files) : [];
              // Limpa a escolha: escolher o mesmo arquivo de novo também dispara.
              event.target.value = "";
              uploads.add(files);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={disabled || uploads.slotsLeft === 0}
            onClick={() => inputRef.current?.click()}
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            Anexar foto
          </Button>
          <p className="text-xs text-[#737373]">
            {uploads.requestFull ? requestFullNotice(rules) : maxPerMessageHint(rules)}
          </p>
        </div>
      )}

      {notice && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {notice}
        </p>
      )}

      {items.length > 0 && (
        <ul aria-label="Fotos da resposta" className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {items.map((item, index) => {
            const name = `Foto ${index + 1}`;
            const working = item.status === "preparing" || item.status === "uploading";
            return (
              <li
                key={item.localId}
                className="flex min-w-0 items-center gap-2 rounded-md border border-[#e5e5e5] bg-[#f7f7f7] p-2 sm:max-w-[18rem]"
              >
                {item.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:), sem servidor
                  <img
                    src={item.previewUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-white text-[#737373]">
                    {working ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                )}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-[#1d1d1b]">{name}</p>
                  {working && <p className="text-[#737373]">Enviando…</p>}
                  {item.status === "done" && item.sizeBytes !== null && (
                    <p className="text-[#737373]">{formatFileSize(item.sizeBytes)}</p>
                  )}
                  {item.status === "error" && (
                    <>
                      <p role="alert" className="break-words text-red-700">
                        {item.error}
                      </p>
                      <button
                        type="button"
                        className="mt-1 inline-flex min-h-8 items-center gap-1 font-semibold text-[#1d1d1b] underline"
                        onClick={() => uploads.retry(item.localId)}
                        disabled={disabled}
                      >
                        <RotateCw className="h-3 w-3" aria-hidden="true" />
                        Tentar de novo
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Tirar ${name.toLowerCase()}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-[#737373] hover:bg-white hover:text-[#1d1d1b]"
                  onClick={() => uploads.remove(item.localId)}
                  disabled={disabled}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
