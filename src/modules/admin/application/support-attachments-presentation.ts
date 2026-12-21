import { apiErrorOf } from "../infrastructure/api-error";
import type {
  SupportAttachment,
  SupportAttachmentRules,
} from "../infrastructure/support-requests-api";

/**
 * Textos e contas dos anexos das solicitações (`04-suporte-anexos.md`, 4.11), no Admin. Puro (sem
 * React). Os limites vêm sempre de `attachmentRules`, que a API manda: nada de número fixo aqui.
 */

/** Tipo fora da lista que a API aceita (o mesmo texto da recusa 415 da API). */
export const SUPPORT_ATTACHMENT_TYPE_REFUSED =
  "Este tipo de arquivo não é aceito. Envie uma foto ou um print.";

/** A tela não conseguiu ler a imagem para regravar em JPEG: o original não é enviado. */
export const SUPPORT_ATTACHMENT_UNREADABLE =
  "Não foi possível usar esta imagem. Tire um print ou escolha outra.";

/** O link de um anexo deu 404: não existe mais, foi descartado ou os anexos foram desligados. */
export const SUPPORT_ATTACHMENT_GONE = "Este arquivo não está mais disponível.";

/** Foto escolhida e resposta sem texto: a API não aceita mensagem só com arquivo. */
export const SUPPORT_ATTACHMENT_NEEDS_TEXT = "Escreva uma frase explicando a foto.";

/** Alguma foto falhou ao subir: o "Enviar" espera o atendente tentar de novo ou tirar a foto. */
export const SUPPORT_ATTACHMENT_FAILED_HINT = "Tente de novo ou tire a foto que não subiu.";

/** O navegador barrou a aba nova (bloqueador de janelas). */
export const SUPPORT_ATTACHMENT_TAB_BLOCKED =
  "O navegador bloqueou a nova aba. Permita janelas deste site e tente de novo.";

const UPLOAD_FALLBACK = "Não foi possível enviar a foto. Tente de novo.";
const OPEN_FALLBACK = "Não foi possível abrir o arquivo. Tente de novo.";

const KIB = 1024;
const MIB = 1024 * 1024;
const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "240 KB", "1,2 MB", "5 MB". Abaixo de 1 KB vale "1 KB" (nunca "0 KB"). */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < MIB) {
    const kb = Math.max(1, Math.round(bytes / KIB));
    if (kb < 1024) return `${kb} KB`;
  }
  return `${oneDecimal.format(bytes / MIB)} MB`;
}

/** "Foto 1 · 240 KB". Tipo que a tela ainda não conhece (o PDF, depois) vira "Arquivo". */
export function attachmentLabel(
  attachment: Pick<SupportAttachment, "kind" | "sizeBytes">,
  index: number,
): string {
  const noun = attachment.kind === "IMAGE" ? "Foto" : "Arquivo";
  return `${noun} ${index + 1} · ${formatFileSize(attachment.sizeBytes)}`;
}

/** "Até 3 fotos por mensagem." (o número vem da API). */
export function maxPerMessageHint(rules: Pick<SupportAttachmentRules, "maxPerMessage">): string {
  const n = rules.maxPerMessage;
  return `Até ${n} ${n === 1 ? "foto" : "fotos"} por mensagem.`;
}

/** Escolheu mais do que cabe: as que passaram do teto ficaram de fora. */
export function tooManyPickedNotice(rules: Pick<SupportAttachmentRules, "maxPerMessage">): string {
  return `${maxPerMessageHint(rules)} As outras ficaram de fora.`;
}

/** Escolheu mais do que falta para o teto da solicitação. */
export function tooManyForRequestNotice(
  rules: Pick<SupportAttachmentRules, "maxPerRequest">,
): string {
  return `Esta solicitação aceita até ${rules.maxPerRequest} arquivos. As outras ficaram de fora.`;
}

/** "Esta solicitação já tem 20 arquivos. Abra uma nova para enviar mais." */
export function requestFullNotice(rules: Pick<SupportAttachmentRules, "maxPerRequest">): string {
  return `Esta solicitação já tem ${rules.maxPerRequest} arquivos. Abra uma nova para enviar mais.`;
}

/**
 * Quantas fotos ainda cabem nesta resposta: o teto por mensagem, limitado ao que falta para o teto
 * da solicitação (`usedInRequest` = anexos que já estão na conversa), menos as já escolhidas.
 */
export function attachmentSlotsLeft(
  rules: Pick<SupportAttachmentRules, "maxPerMessage" | "maxPerRequest">,
  usedInRequest: number,
  selected: number,
): number {
  const forMessage = Math.min(rules.maxPerMessage, rules.maxPerRequest - usedInRequest);
  return Math.max(0, forMessage - selected);
}

/** A solicitação já chegou ao teto de arquivos. */
export function isRequestFull(
  rules: Pick<SupportAttachmentRules, "maxPerRequest">,
  usedInRequest: number,
): boolean {
  return usedInRequest >= rules.maxPerRequest;
}

/** O tipo do arquivo escolhido está na lista da API? Tipo vazio (desconhecido) não está. */
export function isAcceptedType(
  type: string,
  rules: Pick<SupportAttachmentRules, "contentTypes">,
): boolean {
  return !!type && rules.contentTypes.includes(type);
}

/** "Arquivo muito grande. O limite é 5 MB." */
export function tooLargeNotice(rules: Pick<SupportAttachmentRules, "maxFileBytes">): string {
  return `Arquivo muito grande. O limite é ${formatFileSize(rules.maxFileBytes)}.`;
}

/**
 * O aviso de um envio de foto que falhou: a frase da API (todas as recusas do contrato têm uma) ou
 * o texto padrão. Nunca passa pela regra de "solicitações desligadas": um 404 de anexo não muda a
 * tela da conversa.
 */
export function supportAttachmentUploadErrorMessage(error: unknown): string {
  return apiErrorOf(error).message ?? UPLOAD_FALLBACK;
}

/** A recusa diz que o arquivo não serve mais (descartado): tentar de novo com o mesmo id não adianta. */
export function isSupportAttachmentInvalid(error: unknown): boolean {
  return apiErrorOf(error).code === "SUPPORT_ATTACHMENT_INVALID";
}

/**
 * A resposta foi recusada por causa das fotos (alguma não pôde ser presa, ou os anexos foram
 * desligados): as fotos escolhidas não servem mais e saem da caixa; o texto fica.
 */
export function isReplyAttachmentRefused(error: unknown): boolean {
  const e = apiErrorOf(error);
  return (
    e.status === 422 &&
    (e.code === "SUPPORT_ATTACHMENT_INVALID" || e.code === "SUPPORT_ATTACHMENTS_DISABLED")
  );
}

/** O aviso de abrir um anexo que falhou: 404 = "não está mais disponível"; outro erro = a frase da API. */
export function supportAttachmentOpenErrorMessage(error: unknown): string {
  const e = apiErrorOf(error);
  if (e.status === 404) return SUPPORT_ATTACHMENT_GONE;
  return e.message ?? OPEN_FALLBACK;
}

/**
 * O id de um envio (uuid v4), da mensagem ou do anexo: se o mesmo id chegar de novo, a API não
 * duplica. Cabe na regra da API (8 a 64 letras, números e `. _ : -`).
 */
export function newSupportClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * A chave do id de envio da resposta: o mesmo texto com os mesmos anexos reusa o id (a API não
 * duplica); mudar o texto **ou** a lista de anexos é outra mensagem e ganha outro id.
 */
export function replySendKey(content: string, attachmentIds: readonly string[]): string {
  return `${content}\u0000${attachmentIds.join(",")}`;
}
