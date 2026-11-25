import { z } from "zod";

import { filenameFromDisposition, rethrowBlobError } from "@/lib/download-blob";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";

/**
 * Registro de convites e respostas (risco trabalhista F4, ajuste 4 + 6.3; A1). Rotas de
 * `/v1/bars-restaurants/admin`, só com `HIRING_RECORDS_ENABLED` na API (desligada: 404
 * `FEATURE_DISABLED`, antes da permissão).
 *
 * - `GET …/providers/:providerGlobalId/invitations` (`FREELANCERS`), filtro opcional `contractorId`;
 * - `GET …/contractors/:contractorId/invitations` (`COMPANIES`), filtro opcional `providerGlobalId`.
 *   `:contractorId` é o id da empresa de Empresas (`ContractorItem.id`), não o `userId` do dono;
 * - `POST …/invitations/export` (`RECORDS`): o CSV. O motivo vai no CORPO (a query fica no log do
 *   nginx) e o arquivo vem por blob com `Authorization`, nunca com o token na URL.
 *
 * A API valida o corpo com `forbidNonWhitelisted`: a rota do freelancer aceita `contractorId`, a da
 * empresa aceita `providerGlobalId`. Nada além disso vai no corpo.
 *
 * Resposta validada com Zod tolerante: campo a mais é ignorado, campo opcional ausente vira nulo.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

/** O motivo da exportação: 10 letras ou mais (`RECORDS_EXPORT_REASON_REQUIRED`). */
export const RECORDS_REASON_MIN = 10;

const nullableString = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const resultSchema = z
  .object({
    outcome: z.string(),
    label: z.string(),
    at: z.string(),
    channel: nullableString,
    hoursBefore: z
      .number()
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    points: z.number().optional().default(0),
  })
  .passthrough();

const itemSchema = z
  .object({
    key: z.string(),
    type: z.string(),
    typeLabel: z.string(),
    sentAt: nullableString,
    deadlineAt: nullableString,
    channel: nullableString,
    vacancy: z
      .object({ id: z.string(), title: nullableString, startTime: nullableString })
      .passthrough(),
    contractor: z.object({ id: z.string(), name: z.string() }).passthrough(),
    provider: z
      .object({ providerGlobalId: nullableString, name: z.string() })
      .passthrough(),
    result: resultSchema.nullable().optional().transform((v) => v ?? null),
  })
  .passthrough();

const summarySchema = z
  .object({
    invitations: z.number(),
    accepted: z.number(),
    declined: z.number(),
    noResponse: z.number(),
    withdrawnAfterAccept: z.number().optional().default(0),
    pending: z.number().optional().default(0),
    closed: z.number().optional().default(0),
    period: z.object({ from: z.string(), to: z.string() }).passthrough(),
    firstRecordAt: nullableString,
    text: z.string(),
    source: z.string(),
  })
  .passthrough();

const listSchema = z
  .object({
    summary: summarySchema,
    items: z.array(z.unknown()).default([]),
    page: z.number().optional().default(1),
    pageSize: z.number().optional().default(50),
    total: z.number().optional().default(0),
  })
  .passthrough();

export type InvitationItem = z.output<typeof itemSchema>;
export type InvitationSummary = z.output<typeof summarySchema>;
export interface InvitationList {
  summary: InvitationSummary;
  items: InvitationItem[];
  page: number;
  pageSize: number;
  total: number;
}

/** Com a chave desligada a tela mostra só "O registro de convites ainda não está ligado." */
export type InvitationsResult = { disabled: true } | { disabled: false; list: InvitationList };

export type InvitationsSubject =
  | { kind: "provider"; providerGlobalId: string }
  | { kind: "contractor"; contractorId: string };

export interface InvitationsQuery {
  /** Dia de Brasília, AAAA-MM-DD. */
  from: string;
  to: string;
  /** Na rota do freelancer: só com esta empresa. */
  contractorId?: string | null;
  /** Na rota da empresa: só com este freelancer. */
  providerGlobalId?: string | null;
  page?: number;
  pageSize?: number;
}

export interface InvitationsExportBody {
  from: string;
  to: string;
  contractorId?: string | null;
  providerGlobalId?: string | null;
  reason?: string | null;
  legalHoldId?: string | null;
}

export interface DownloadedFile {
  blob: Blob;
  filename: string;
}

function basePath(subject: InvitationsSubject): string {
  return subject.kind === "provider"
    ? `/providers/${encodeURIComponent(subject.providerGlobalId)}/invitations`
    : `/contractors/${encodeURIComponent(subject.contractorId)}/invitations`;
}

/** Só o filtro que a rota aceita (a outra chave daria 400 com `forbidNonWhitelisted`). */
function filterOf(
  subject: InvitationsSubject,
  q: { contractorId?: string | null; providerGlobalId?: string | null },
): Record<string, string> {
  if (subject.kind === "provider") return q.contractorId ? { contractorId: q.contractorId } : {};
  return q.providerGlobalId ? { providerGlobalId: q.providerGlobalId } : {};
}

/** 404 com `FEATURE_DISABLED` = chave desligada (404 de outra coisa continua erro). */
export function isFeatureDisabled(err: unknown): boolean {
  const e = apiErrorOf(err);
  return e.status === 404 && e.code === "FEATURE_DISABLED";
}

/** Item malformado é descartado (com aviso) sem derrubar a lista. */
function parseItems(raw: unknown[]): InvitationItem[] {
  const out: InvitationItem[] = [];
  for (const it of raw) {
    const parsed = itemSchema.safeParse(it);
    if (parsed.success) out.push(parsed.data);
    else console.warn("[invitations] item inválido descartado", parsed.error.issues);
  }
  return out;
}

export async function getInvitations(
  subject: InvitationsSubject,
  query: InvitationsQuery,
): Promise<InvitationsResult> {
  try {
    const res = await adminApi.get(basePath(subject), {
      params: {
        from: query.from,
        to: query.to,
        ...filterOf(subject, query),
        page: query.page ?? 1,
        pageSize: query.pageSize ?? 50,
      },
    });
    const data = listSchema.parse(res.data?.data);
    return {
      disabled: false,
      list: {
        summary: data.summary,
        items: parseItems(data.items),
        page: data.page,
        pageSize: data.pageSize,
        total: data.total,
      },
    };
  } catch (err) {
    if (isFeatureDisabled(err)) return { disabled: true };
    throw err;
  }
}

/**
 * CSV dos convites (`RECORDS`), com motivo ou retenção no corpo. O erro (422
 * `RECORDS_EXPORT_REASON_REQUIRED`, `RECORDS_EXPORT_TOO_LARGE`, `RECORDS_PERIOD_INVALID`) volta com o
 * corpo JSON já lido (a resposta pedida como blob chega como Blob).
 */
export async function exportInvitations(
  subject: InvitationsSubject,
  body: InvitationsExportBody,
): Promise<DownloadedFile> {
  const payload = {
    from: body.from,
    to: body.to,
    ...filterOf(subject, body),
    reason: body.reason?.trim() ? body.reason.trim() : null,
    legalHoldId: body.legalHoldId || null,
  };
  try {
    const res = await adminApi.post(`${basePath(subject)}/export`, payload, {
      responseType: "blob",
    });
    const fallback =
      subject.kind === "provider"
        ? `convites-freelancer-${body.from}-a-${body.to}.csv`
        : `convites-empresa-${body.from}-a-${body.to}.csv`;
    return {
      blob: res.data as Blob,
      filename: filenameFromDisposition(res.headers?.["content-disposition"], fallback),
    };
  } catch (err) {
    return rethrowBlobError(err);
  }
}
