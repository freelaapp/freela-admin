"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { shrinkImageToJpeg } from "@/lib/shrink-image";
import {
  type SupportAttachment,
  type SupportAttachmentRules,
  uploadSupportAttachment,
} from "../infrastructure/support-requests-api";
import {
  SUPPORT_ATTACHMENT_TYPE_REFUSED,
  SUPPORT_ATTACHMENT_UNREADABLE,
  attachmentSlotsLeft,
  isAcceptedType,
  isRequestFull,
  isSupportAttachmentInvalid,
  newSupportClientId,
  requestFullNotice,
  supportAttachmentUploadErrorMessage,
  tooLargeNotice,
  tooManyForRequestNotice,
  tooManyPickedNotice,
} from "./support-attachments-presentation";

/** Uma foto escolhida para a resposta, do preparo até o `id` da API. */
export interface PendingSupportAttachment {
  /**
   * Também é o `clientAttachmentId` do envio: tentar de novo reusa o mesmo (a API não duplica).
   * Só muda quando a API diz que o envio foi descartado (422 `SUPPORT_ATTACHMENT_INVALID`).
   */
  localId: string;
  /** `preparing` = regravando em JPEG; `uploading` = subindo; `done` = a API devolveu o `id`. */
  status: "preparing" | "uploading" | "done" | "error";
  /** Miniatura local (endereço `blob:` do JPEG regravado); nulo enquanto prepara. */
  previewUrl: string | null;
  sizeBytes: number | null;
  attachment: SupportAttachment | null;
  /** A frase da falha, no estado `error`. */
  error: string | null;
  /** A API descartou este envio: tentar de novo usa outro `clientAttachmentId`. */
  needsNewId: boolean;
}

export interface SupportAttachmentUploads {
  items: PendingSupportAttachment[];
  /** Alguma foto ainda preparando ou subindo: o "Enviar" fica desligado. */
  busy: boolean;
  /** Alguma foto falhou: o "Enviar" espera tentar de novo ou tirar a foto. */
  failed: boolean;
  /** Os `id` das fotos que já subiram, na ordem em que foram escolhidas. */
  attachmentIds: string[];
  /** Quantas fotos ainda cabem nesta resposta (0 sem as regras). */
  slotsLeft: number;
  /** A solicitação já chegou ao teto de arquivos. */
  requestFull: boolean;
  /** O último aviso da escolha (tipo recusado, grande demais, foto a mais); nulo sem aviso. */
  notice: string | null;
  add: (files: Iterable<File>) => void;
  remove: (localId: string) => void;
  retry: (localId: string) => void;
  /** Tira todas as fotos (depois de enviar, ou quando a API recusou as fotos da resposta). */
  clear: () => void;
}

function createPreview(blob: Blob): string | null {
  return typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
    ? URL.createObjectURL(blob)
    : null;
}

function revokePreview(url: string | null) {
  if (url && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(url);
  }
}

/**
 * As fotos que o atendente escolhe para a resposta (`04-suporte-anexos.md`, 4.11). Para cada uma:
 * confere o tipo do original pela lista da API, regrava em JPEG (lado maior até 2.000), confere o
 * tamanho do JPEG pelo teto da API e sobe com um `clientAttachmentId` próprio. O original nunca é
 * enviado. `rules` nulo (anexos desligados) = nada pode ser escolhido.
 */
export function useSupportAttachmentUploads(
  rules: SupportAttachmentRules | null,
  usedInRequest: number,
): SupportAttachmentUploads {
  const [items, setItems] = useState<PendingSupportAttachment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // Espelho síncrono da lista: duas escolhas seguidas contam as vagas certas, e um envio que termina
  // depois de a foto ser tirada não a traz de volta.
  const itemsRef = useRef<PendingSupportAttachment[]>([]);
  // O JPEG regravado de cada foto, para "Tentar de novo" sem regravar.
  const blobsRef = useRef(new Map<string, Blob>());

  const commit = useCallback((next: PendingSupportAttachment[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  /** Muda uma foto que ainda está na lista; `false` se ela já foi tirada. */
  const patch = useCallback(
    (localId: string, change: Partial<PendingSupportAttachment>) => {
      const current = itemsRef.current;
      if (!current.some((i) => i.localId === localId)) return false;
      commit(current.map((i) => (i.localId === localId ? { ...i, ...change } : i)));
      return true;
    },
    [commit],
  );

  const remove = useCallback(
    (localId: string) => {
      const current = itemsRef.current;
      const gone = current.find((i) => i.localId === localId);
      if (!gone) return;
      revokePreview(gone.previewUrl);
      blobsRef.current.delete(localId);
      commit(current.filter((i) => i.localId !== localId));
    },
    [commit],
  );

  const upload = useCallback(
    async (localId: string, blob: Blob) => {
      try {
        const attachment = await uploadSupportAttachment(blob, localId);
        patch(localId, { status: "done", attachment, error: null, sizeBytes: attachment.sizeBytes });
      } catch (err) {
        patch(localId, {
          status: "error",
          error: supportAttachmentUploadErrorMessage(err),
          needsNewId: isSupportAttachmentInvalid(err),
        });
      }
    },
    [patch],
  );

  const prepare = useCallback(
    async (localId: string, file: File, limits: SupportAttachmentRules) => {
      let blob: Blob;
      try {
        blob = await shrinkImageToJpeg(file);
      } catch {
        remove(localId);
        setNotice(SUPPORT_ATTACHMENT_UNREADABLE);
        return;
      }
      if (!isAcceptedType(blob.type, limits)) {
        remove(localId);
        setNotice(SUPPORT_ATTACHMENT_UNREADABLE);
        return;
      }
      if (blob.size > limits.maxFileBytes) {
        remove(localId);
        setNotice(tooLargeNotice(limits));
        return;
      }
      const previewUrl = createPreview(blob);
      if (!patch(localId, { status: "uploading", previewUrl, sizeBytes: blob.size })) {
        revokePreview(previewUrl);
        return;
      }
      blobsRef.current.set(localId, blob);
      await upload(localId, blob);
    },
    [patch, remove, upload],
  );

  const add = useCallback(
    (files: Iterable<File>) => {
      if (!rules) return;
      const picked = Array.from(files);
      if (picked.length === 0) return;
      if (isRequestFull(rules, usedInRequest)) {
        setNotice(requestFullNotice(rules));
        return;
      }
      const slots = attachmentSlotsLeft(rules, usedInRequest, itemsRef.current.length);
      // O que barrou: o teto da solicitação (quando falta menos que o teto da mensagem) ou o da
      // mensagem.
      const requestBound = rules.maxPerRequest - usedInRequest < rules.maxPerMessage;
      let nextNotice =
        picked.length > slots
          ? requestBound
            ? tooManyForRequestNotice(rules)
            : tooManyPickedNotice(rules)
          : null;
      const accepted: File[] = [];
      for (const file of picked.slice(0, slots)) {
        if (isAcceptedType(file.type, rules)) accepted.push(file);
        else nextNotice = SUPPORT_ATTACHMENT_TYPE_REFUSED;
      }
      setNotice(nextNotice);
      if (accepted.length === 0) return;
      const fresh: PendingSupportAttachment[] = accepted.map(() => ({
        localId: newSupportClientId(),
        status: "preparing",
        previewUrl: null,
        sizeBytes: null,
        attachment: null,
        error: null,
        needsNewId: false,
      }));
      commit([...itemsRef.current, ...fresh]);
      fresh.forEach((item, index) => void prepare(item.localId, accepted[index], rules));
    },
    [commit, prepare, rules, usedInRequest],
  );

  const retry = useCallback(
    (localId: string) => {
      const item = itemsRef.current.find((i) => i.localId === localId);
      const blob = blobsRef.current.get(localId);
      if (!item || item.status !== "error" || !blob) return;
      // Envio descartado pela API: o mesmo id seria recusado de novo; o arquivo sobe com outro id.
      const nextId = item.needsNewId ? newSupportClientId() : localId;
      if (nextId !== localId) {
        blobsRef.current.delete(localId);
        blobsRef.current.set(nextId, blob);
      }
      patch(localId, { localId: nextId, status: "uploading", error: null, needsNewId: false });
      void upload(nextId, blob);
    },
    [patch, upload],
  );

  const clear = useCallback(() => {
    for (const item of itemsRef.current) revokePreview(item.previewUrl);
    blobsRef.current.clear();
    commit([]);
    setNotice(null);
  }, [commit]);

  // Saiu da tela: as miniaturas locais são liberadas.
  useEffect(
    () => () => {
      for (const item of itemsRef.current) revokePreview(item.previewUrl);
    },
    [],
  );

  return {
    items,
    busy: items.some((i) => i.status === "preparing" || i.status === "uploading"),
    failed: items.some((i) => i.status === "error"),
    attachmentIds: items.flatMap((i) =>
      i.status === "done" && i.attachment ? [i.attachment.id] : [],
    ),
    slotsLeft: rules ? attachmentSlotsLeft(rules, usedInRequest, items.length) : 0,
    requestFull: rules ? isRequestFull(rules, usedInRequest) : false,
    notice,
    add,
    remove,
    retry,
    clear,
  };
}
