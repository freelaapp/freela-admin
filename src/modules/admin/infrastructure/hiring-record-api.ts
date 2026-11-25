import { z } from "zod";

import { filenameFromDisposition, rethrowBlobError } from "@/lib/download-blob";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { isFeatureDisabled, type DownloadedFile } from "./invitations-api";

/**
 * Ficha da contratação, exportações e retenção por processo (risco trabalhista F4, 6.3; A4–A6). Tudo
 * só com `HIRING_RECORDS_ENABLED` na API (desligada: 404 `FEATURE_DISABLED`, antes da permissão) e com
 * a permissão `RECORDS` ("Registros de prova"; sem ela, 403 com "Seu usuário não tem acesso à área
 * "Registros de prova".").
 *
 * - `GET  /v1/bars-restaurants/admin/vacancies/:id/record` — a ficha (a API grava `VIEW` na trilha);
 * - `POST /v1/bars-restaurants/admin/vacancies/:id/record/print` — grava `PRINT` e devolve quem e quando;
 * - `GET  /v1/bars-restaurants/admin/vacancies/:id/record/export.csv` — o CSV da vaga (sem motivo);
 * - `POST /v1/bars-restaurants/admin/providers/:providerGlobalId/records/export` e
 *   `POST /v1/bars-restaurants/admin/contractors/:contractorId/records/export` — exportação por
 *   freelancer e por empresa, com motivo (10 letras ou mais) ou retenção aberta NO CORPO.
 *   As três rotas de CSV são da T17 (E4, `2c016d48`), conferidas no código real em 25/11 (rotas, corpo
 *   com `forbidNonWhitelisted`, os 422 e o nome do arquivo).
 * - `GET  /v1/admins/legal-holds?subjectType=&subjectId=` (`RECORDS`), `POST /v1/admins/legal-holds` e
 *   `POST /v1/admins/legal-holds/:id/close` (só super-admin: 403 `SUPER_ADMIN_REQUIRED`).
 *
 * Os arquivos vêm por blob com `Authorization`, nunca com o token na URL. Respostas validadas com Zod
 * tolerante (campo a mais é ignorado).
 */
const brAdminApi = createAuthedClient("/v1/bars-restaurants/admin");
const adminsApi = createAuthedClient("/v1/admins");

const nullableString = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? null);
const nullableNumber = z
  .number()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const actorSchema = z
  .object({
    kind: z.string().optional().default("SYSTEM"),
    id: nullableString,
    name: nullableString,
  })
  .passthrough();

const recordItemSchema = z
  .object({
    at: z.string(),
    actor: actorSchema.optional().default({ kind: "SYSTEM", id: null, name: null }),
    channel: nullableString,
    ip: nullableString,
    text: z.string(),
    data: z.record(z.unknown()).nullable().optional().transform((v) => v ?? {}),
  })
  .passthrough();

const sectionSchema = z
  .object({
    key: z.string(),
    number: z.number().optional(),
    title: z.string().optional(),
    empty: z.boolean().optional(),
    items: z.array(z.unknown()).optional().default([]),
    note: nullableString,
  })
  .passthrough();

const retentionSchema = z
  .object({
    until: z.string(),
    evidenceUntil: nullableString,
    fiscalUntil: nullableString,
    basis: z.string().optional().default(""),
    years: z.number().optional(),
    held: z.boolean().optional().default(false),
    text: z.string().optional().default(""),
  })
  .passthrough();

const rpaSchema = z
  .object({
    grossInCents: z.number(),
    inssInCents: z.number().optional().default(0),
    inssProvisionInCents: z.number().optional().default(0),
    irInCents: z.number().optional().default(0),
    issInCents: z.number().optional().default(0),
    netInCents: z.number(),
    documentId: nullableString,
    number: nullableString,
  })
  .passthrough();

const insuranceSchema = z
  .object({
    status: nullableString,
    policy: nullableString,
    coveredFrom: nullableString,
    coveredTo: nullableString,
  })
  .passthrough();

const legalHoldSchema = z
  .object({
    id: z.string(),
    subjectType: nullableString,
    subjectId: nullableString,
    kind: z.string(),
    reference: z.string(),
    reason: z.string().optional().default(""),
    createdAt: z.string(),
    createdByName: z.string().nullable().optional().transform((v) => v ?? "—"),
    closedAt: nullableString,
    closedByName: nullableString,
    closeReason: nullableString,
    version: z.number().optional().default(1),
  })
  .passthrough();

const exportRowSchema = z
  .object({
    format: z.string(),
    adminName: z.string().nullable().optional().transform((v) => v ?? "—"),
    createdAt: z.string(),
  })
  .passthrough();

const recordSchema = z
  .object({
    vacancy: z
      .object({
        id: z.string(),
        title: nullableString,
        startTime: nullableString,
        endTime: nullableString,
        valueInCents: nullableNumber,
        contractor: z
          .object({
            id: nullableString,
            name: nullableString,
            cnpj: nullableString,
            fromVault: z.boolean().optional().default(false),
          })
          .passthrough()
          .optional()
          .default({ id: null, name: null, cnpj: null, fromVault: false }),
      })
      .passthrough(),
    retention: retentionSchema.nullable().optional().transform((v) => v ?? null),
    legacyNotice: nullableString,
    sections: z.array(z.unknown()).optional().default([]),
    attachments: z
      .object({
        contractHtml: nullableString,
        rpa: rpaSchema.nullable().optional().transform((v) => v ?? null),
        insurance: insuranceSchema.nullable().optional().transform((v) => v ?? null),
      })
      .passthrough()
      .optional()
      .default({ contractHtml: null, rpa: null, insurance: null }),
    legalHolds: z.array(z.unknown()).optional().default([]),
    exports: z.array(z.unknown()).optional().default([]),
  })
  .passthrough();

export type RecordActor = z.output<typeof actorSchema>;
export type RecordItem = z.output<typeof recordItemSchema>;
export interface RecordSection {
  key: string;
  number: number | null;
  title: string | null;
  empty: boolean;
  items: RecordItem[];
  note: string | null;
}
export type RecordRetention = z.output<typeof retentionSchema>;
export type RecordRpa = z.output<typeof rpaSchema>;
export type RecordInsurance = z.output<typeof insuranceSchema>;
export type LegalHold = z.output<typeof legalHoldSchema>;
export type RecordExportRow = z.output<typeof exportRowSchema>;

export interface HiringRecord {
  vacancy: z.output<typeof recordSchema>["vacancy"];
  retention: RecordRetention | null;
  legacyNotice: string | null;
  sections: RecordSection[];
  attachments: {
    contractHtml: string | null;
    rpa: RecordRpa | null;
    insurance: RecordInsurance | null;
  };
  legalHolds: LegalHold[];
  exports: RecordExportRow[];
}

export type HiringRecordResult = { disabled: true } | { disabled: false; record: HiringRecord };

/**
 * O nome que a API dá ao CSV (`recordFileName` da T17: `ficha-{vaga|freelancer|empresa}-{8 do id}-{dia}.csv`).
 * Usado quando o `Content-Disposition` não chega ao navegador: a API não o lista em
 * `Access-Control-Expose-Headers`, e o Admin roda em outra origem.
 */
export function recordFileFallback(kind: "vaga" | "freelancer" | "empresa", id: string, now: Date = new Date()): string {
  const short = id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8) || "id";
  const day = new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, "");
  return `ficha-${kind}-${short}-${day}.csv`;
}

function parseEach<S extends z.ZodTypeAny>(schema: S, raw: unknown[], what: string): z.output<S>[] {
  const out: z.output<S>[] = [];
  for (const it of raw) {
    const parsed = schema.safeParse(it);
    if (parsed.success) out.push(parsed.data as z.output<S>);
    else console.warn(`[hiring-record] ${what} inválido descartado`, parsed.error.issues);
  }
  return out;
}

function parseSection(raw: unknown): RecordSection | null {
  const parsed = sectionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const items = parseEach(recordItemSchema, parsed.data.items, "item da ficha");
  return {
    key: parsed.data.key,
    number: parsed.data.number ?? null,
    title: parsed.data.title ?? null,
    empty: parsed.data.empty ?? items.length === 0,
    items,
    note: parsed.data.note,
  };
}

export function parseHiringRecord(raw: unknown): HiringRecord {
  const data = recordSchema.parse(raw);
  return {
    vacancy: data.vacancy,
    retention: data.retention,
    legacyNotice: data.legacyNotice,
    sections: data.sections.map(parseSection).filter((s): s is RecordSection => s !== null),
    attachments: data.attachments,
    legalHolds: parseEach(legalHoldSchema, data.legalHolds, "retenção"),
    exports: parseEach(exportRowSchema, data.exports, "exportação"),
  };
}

export async function getHiringRecord(vacancyId: string): Promise<HiringRecordResult> {
  try {
    const res = await brAdminApi.get(`/vacancies/${encodeURIComponent(vacancyId)}/record`);
    return { disabled: false, record: parseHiringRecord(res.data?.data) };
  } catch (err) {
    if (isFeatureDisabled(err)) return { disabled: true };
    throw err;
  }
}

export interface PrintedRecord {
  exportId: string;
  generatedAt: string;
  generatedByName: string;
}

const printedSchema = z
  .object({
    exportId: z.string(),
    generatedAt: z.string(),
    generatedByName: z.string().nullable().optional().transform((v) => v ?? "—"),
  })
  .passthrough();

/** Registra a impressão na trilha ANTES do `window.print()` (sem registro, sem impressão). */
export async function printHiringRecord(vacancyId: string): Promise<PrintedRecord> {
  const res = await brAdminApi.post(`/vacancies/${encodeURIComponent(vacancyId)}/record/print`);
  return printedSchema.parse(res.data?.data);
}

/** CSV da ficha (escopo da vaga: a API não pede motivo). T17. */
export async function downloadHiringRecordCsv(vacancyId: string): Promise<DownloadedFile> {
  try {
    const res = await brAdminApi.get(`/vacancies/${encodeURIComponent(vacancyId)}/record/export.csv`, {
      responseType: "blob",
    });
    return {
      blob: res.data as Blob,
      filename: filenameFromDisposition(res.headers?.["content-disposition"], recordFileFallback("vaga", vacancyId)),
    };
  } catch (err) {
    return rethrowBlobError(err);
  }
}

export type RecordsSubject =
  | { kind: "provider"; providerGlobalId: string }
  | { kind: "contractor"; contractorId: string };

export interface RecordsExportBody {
  from: string;
  to: string;
  /** Rota do freelancer: "Só com {empresa}". */
  contractorId?: string | null;
  /** Rota da empresa: só com um freelancer. */
  providerGlobalId?: string | null;
  reason?: string | null;
  legalHoldId?: string | null;
}

/**
 * Exportação por freelancer ou por empresa (`RECORDS`). Corpo com as chaves que cada rota aceita
 * (`forbidNonWhitelisted`), igual ao da exportação de convites. 422: `RECORDS_EXPORT_REASON_REQUIRED`
 * (`fields.reason`), `RECORDS_EXPORT_TOO_LARGE` (`details: { vacancies, max }`), `RECORDS_PERIOD_INVALID` (também
 * sem `from`/`to`). T17.
 */
export async function exportRecords(
  subject: RecordsSubject,
  body: RecordsExportBody,
): Promise<DownloadedFile> {
  const path =
    subject.kind === "provider"
      ? `/providers/${encodeURIComponent(subject.providerGlobalId)}/records/export`
      : `/contractors/${encodeURIComponent(subject.contractorId)}/records/export`;
  const filter =
    subject.kind === "provider"
      ? body.contractorId
        ? { contractorId: body.contractorId }
        : {}
      : body.providerGlobalId
        ? { providerGlobalId: body.providerGlobalId }
        : {};
  const payload = {
    from: body.from,
    to: body.to,
    ...filter,
    reason: body.reason?.trim() ? body.reason.trim() : null,
    legalHoldId: body.legalHoldId || null,
  };
  try {
    const res = await brAdminApi.post(path, payload, { responseType: "blob" });
    const fallback =
      subject.kind === "provider"
        ? recordFileFallback("freelancer", subject.providerGlobalId)
        : recordFileFallback("empresa", subject.contractorId);
    return {
      blob: res.data as Blob,
      filename: filenameFromDisposition(res.headers?.["content-disposition"], fallback),
    };
  } catch (err) {
    return rethrowBlobError(err);
  }
}

// ─── Retenção por processo (A6) ──────────────────────────────────────────────

export type LegalHoldSubjectType = "VACANCY" | "PROVIDER" | "CONTRACTOR";
export type LegalHoldKind = "LAWSUIT" | "INSPECTION" | "OTHER";

/** Motivo da retenção e do encerramento: 10 letras ou mais (`LEGAL_HOLD_REASON_REQUIRED`). */
export const LEGAL_HOLD_REASON_MIN = 10;

/**
 * As retenções de uma vaga, freelancer (`providerGlobalId`) ou empresa (id da empresa de Empresas).
 * `null` = chave desligada (nada aparece).
 */
export async function listLegalHolds(
  subjectType: LegalHoldSubjectType,
  subjectId: string,
): Promise<LegalHold[] | null> {
  try {
    const res = await adminsApi.get("/legal-holds", { params: { subjectType, subjectId } });
    const items = res.data?.data?.items;
    return parseEach(legalHoldSchema, Array.isArray(items) ? items : [], "retenção");
  } catch (err) {
    if (isFeatureDisabled(err)) return null;
    throw err;
  }
}

export async function createLegalHold(body: {
  subjectType: LegalHoldSubjectType;
  subjectId: string;
  kind: LegalHoldKind;
  reference: string;
  reason: string;
}): Promise<LegalHold> {
  const res = await adminsApi.post("/legal-holds", {
    subjectType: body.subjectType,
    subjectId: body.subjectId,
    kind: body.kind,
    reference: body.reference.trim(),
    reason: body.reason.trim(),
  });
  return legalHoldSchema.parse(res.data?.data);
}

/** 409 `LEGAL_HOLD_CHANGED_MEANWHILE` quando `expectedVersion` não é mais a da linha. */
export async function closeLegalHold(
  id: string,
  body: { reason: string; expectedVersion: number },
): Promise<LegalHold> {
  const res = await adminsApi.post(`/legal-holds/${encodeURIComponent(id)}/close`, {
    reason: body.reason.trim(),
    expectedVersion: body.expectedVersion,
  });
  return legalHoldSchema.parse(res.data?.data);
}
