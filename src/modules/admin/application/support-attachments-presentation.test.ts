import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import {
  attachmentLabel,
  attachmentSlotsLeft,
  formatFileSize,
  isAcceptedType,
  isReplyAttachmentRefused,
  isRequestFull,
  isSupportAttachmentInvalid,
  maxPerMessageHint,
  newSupportClientId,
  replySendKey,
  requestFullNotice,
  supportAttachmentOpenErrorMessage,
  supportAttachmentUploadErrorMessage,
  tooLargeNotice,
  tooManyForRequestNotice,
  tooManyPickedNotice,
} from "./support-attachments-presentation";
import { supportAttachment, supportAttachmentRules } from "./support-requests.test-fixtures";

function apiError(status: number, code?: string, message?: string) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, ...(message ? { message } : {}) } } : {},
  });
}

describe("anexos do suporte: textos", () => {
  it("tamanho em KB abaixo de 1 MB e em MB com uma casa, com vírgula", () => {
    expect(formatFileSize(245_760)).toBe("240 KB");
    expect(formatFileSize(200)).toBe("1 KB");
    expect(formatFileSize(1_258_291)).toBe("1,2 MB");
    expect(formatFileSize(5_242_880)).toBe("5 MB");
    expect(formatFileSize(1_048_500)).toBe("1 MB");
  });

  it("rótulo do anexo: Foto N · tamanho; tipo desconhecido vira Arquivo", () => {
    expect(attachmentLabel(supportAttachment(), 0)).toBe("Foto 1 · 240 KB");
    expect(attachmentLabel(supportAttachment({ sizeBytes: 1_258_291 }), 1)).toBe(
      "Foto 2 · 1,2 MB",
    );
    expect(attachmentLabel(supportAttachment({ kind: "PDF" }), 2)).toBe("Arquivo 3 · 240 KB");
  });

  it("os limites dos textos vêm das regras da API", () => {
    expect(maxPerMessageHint(supportAttachmentRules())).toBe("Até 3 fotos por mensagem.");
    expect(maxPerMessageHint(supportAttachmentRules({ maxPerMessage: 1 }))).toBe(
      "Até 1 foto por mensagem.",
    );
    expect(tooManyPickedNotice(supportAttachmentRules({ maxPerMessage: 2 }))).toBe(
      "Até 2 fotos por mensagem. As outras ficaram de fora.",
    );
    expect(tooLargeNotice(supportAttachmentRules())).toBe(
      "Arquivo muito grande. O limite é 5 MB.",
    );
    expect(tooLargeNotice(supportAttachmentRules({ maxFileBytes: 512_000 }))).toBe(
      "Arquivo muito grande. O limite é 500 KB.",
    );
    expect(tooManyForRequestNotice(supportAttachmentRules())).toBe(
      "Esta solicitação aceita até 20 arquivos. As outras ficaram de fora.",
    );
    expect(requestFullNotice(supportAttachmentRules({ maxPerRequest: 8 }))).toBe(
      "Esta solicitação já tem 8 arquivos. Abra uma nova para enviar mais.",
    );
  });
});

describe("anexos do suporte: regras da tela", () => {
  it("vagas: o teto por mensagem, limitado ao que falta para o teto da solicitação", () => {
    const rules = supportAttachmentRules();
    expect(attachmentSlotsLeft(rules, 0, 0)).toBe(3);
    expect(attachmentSlotsLeft(rules, 0, 2)).toBe(1);
    expect(attachmentSlotsLeft(rules, 0, 3)).toBe(0);
    expect(attachmentSlotsLeft(rules, 19, 0)).toBe(1);
    expect(attachmentSlotsLeft(rules, 20, 0)).toBe(0);
    expect(attachmentSlotsLeft(rules, 25, 0)).toBe(0);
    expect(isRequestFull(rules, 19)).toBe(false);
    expect(isRequestFull(rules, 20)).toBe(true);
  });

  it("tipo aceito só se está na lista da API; tipo vazio nunca", () => {
    const rules = supportAttachmentRules({ contentTypes: ["image/png"] });
    expect(isAcceptedType("image/png", rules)).toBe(true);
    expect(isAcceptedType("image/jpeg", rules)).toBe(false);
    expect(isAcceptedType("image/svg+xml", supportAttachmentRules())).toBe(false);
    expect(isAcceptedType("", supportAttachmentRules())).toBe(false);
  });

  it("id do envio: uuid v4, dentro da regra da API, diferente a cada chamada", () => {
    const a = newSupportClientId();
    const b = newSupportClientId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).toMatch(/^[A-Za-z0-9._:-]{8,64}$/);
    expect(a).not.toBe(b);
  });

  it("chave do id da resposta: muda com o texto ou com a lista de anexos", () => {
    const base = replySendKey("Segue o print.", ["att-1"]);
    expect(replySendKey("Segue o print.", ["att-1"])).toBe(base);
    expect(replySendKey("Segue o print!", ["att-1"])).not.toBe(base);
    expect(replySendKey("Segue o print.", ["att-1", "att-2"])).not.toBe(base);
    expect(replySendKey("Segue o print.", [])).not.toBe(base);
  });
});

describe("anexos do suporte: erros", () => {
  it("falha ao subir: a frase da API; sem frase, o texto padrão", () => {
    expect(
      supportAttachmentUploadErrorMessage(
        apiError(413, "SUPPORT_ATTACHMENT_TOO_LARGE", "Arquivo muito grande. O limite é 5 MB."),
      ),
    ).toBe("Arquivo muito grande. O limite é 5 MB.");
    expect(supportAttachmentUploadErrorMessage(new Error("Network Error"))).toBe(
      "Não foi possível enviar a foto. Tente de novo.",
    );
  });

  it("envio descartado pela API: só o 422 SUPPORT_ATTACHMENT_INVALID", () => {
    expect(isSupportAttachmentInvalid(apiError(422, "SUPPORT_ATTACHMENT_INVALID"))).toBe(true);
    expect(isSupportAttachmentInvalid(apiError(503, "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE"))).toBe(
      false,
    );
  });

  it("resposta recusada por causa das fotos: 422 INVALID ou DISABLED; o teto da solicitação não", () => {
    expect(isReplyAttachmentRefused(apiError(422, "SUPPORT_ATTACHMENT_INVALID"))).toBe(true);
    expect(isReplyAttachmentRefused(apiError(422, "SUPPORT_ATTACHMENTS_DISABLED"))).toBe(true);
    expect(isReplyAttachmentRefused(apiError(422, "SUPPORT_ATTACHMENT_LIMIT"))).toBe(false);
    expect(isReplyAttachmentRefused(apiError(409, "SUPPORT_REQUEST_CLOSED"))).toBe(false);
  });

  it("abrir: qualquer 404 = não está mais disponível; outro erro = a frase da API ou o padrão", () => {
    expect(supportAttachmentOpenErrorMessage(apiError(404, "SUPPORT_ATTACHMENT_NOT_FOUND"))).toBe(
      "Este arquivo não está mais disponível.",
    );
    expect(supportAttachmentOpenErrorMessage(apiError(404, "FEATURE_DISABLED"))).toBe(
      "Este arquivo não está mais disponível.",
    );
    expect(
      supportAttachmentOpenErrorMessage(
        apiError(503, "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE", "Tente de novo daqui a pouco."),
      ),
    ).toBe("Tente de novo daqui a pouco.");
    expect(supportAttachmentOpenErrorMessage(new Error("Network Error"))).toBe(
      "Não foi possível abrir o arquivo. Tente de novo.",
    );
  });
});
