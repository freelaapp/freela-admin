import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Resolver vários casos de Punição de uma vez: a lista (`GET /options`) e o envio
 * (`POST /decisions`), em `/v1/bars-restaurants/admin/cases-batch`. Com `CASES_BATCH_ENABLED`
 * desligada (ou com a API de antes) tudo responde 404.
 */
const batchApi = createAuthedClient("/v1/bars-restaurants/admin/cases-batch");

/** Faltas que ninguém contestou; suspensos esperando conversa. */
export type CaseBatchKind = "NO_CONTEST" | "TALK_WAITED";

/** A suspensão do 1º turno não tem data: entra no lote depois destes dias. A API aceita de 3 a 30. */
export const BATCH_TALK_DAYS = 3;
/** A API lê até aqui: com este total, pode haver mais. Só para a API que não manda `hasMore`. */
const TOTAL_CAP = 100;

const itemSchema = z.object({
  caseId: z.string().min(1),
  version: z.number(),
  signalId: z.string().min(1),
  personName: z.string().nullable(),
  companyName: z.string().nullable(),
  vacancyTitle: z.string().nullable(),
  whenLabel: z.string().nullable(),
  /** Frase pronta: "O prazo acabou há 5 dias". */
  waited: z.string(),
});

/** Os textos do efeito vêm prontos da API, como na decisão de um caso só. */
const choiceSchema = z.object({
  choice: z.enum(["POINTS_ONLY", "WARNING", "LIFT_SUSPENSION"]),
  label: z.string().min(1),
  effects: z.object({
    money: z.string().min(1),
    penalty: z.string().min(1),
    notice: z.string().min(1),
    undo: z.string().min(1),
  }),
});

const optionsSchema = z.object({
  total: z.number(),
  hasMore: z.boolean().optional().catch(undefined),
  items: z.array(z.unknown()),
  choices: z
    .array(z.unknown())
    // Escolha que esta tela não conhece, ou sem dizer o que acontece, não se oferece.
    .transform((all) =>
      all.flatMap((raw) => {
        const parsed = choiceSchema.safeParse(raw);
        return parsed.success ? [parsed.data] : [];
      }),
    )
    .refine((all) => all.length > 0),
});

const resultSchema = z.object({
  caseId: z.string(),
  ok: z.boolean(),
  code: z.string().nullable().catch(null),
  message: z.string().min(1),
});

export type CaseBatchItem = z.infer<typeof itemSchema>;
export type CaseBatchChoice = z.infer<typeof choiceSchema>;
export type CaseBatchResult = z.infer<typeof resultSchema>;

export interface CaseBatchOptions {
  total: number;
  /** A leitura parou no limite. Em faltas, o total pode vir abaixo dele: a API ainda tira quem está no prazo. */
  hasMore: boolean;
  items: CaseBatchItem[];
  /** Linhas que não deu para ler: a tela diz quantas são. */
  unreadable: number;
  choices: CaseBatchChoice[];
}

/** Os dias só valem para os suspensos. */
const scope = (kind: CaseBatchKind) =>
  kind === "TALK_WAITED" ? { kind, days: BATCH_TALK_DAYS } : { kind };

export async function getCaseBatchOptions(
  kind: CaseBatchKind,
  signal?: AbortSignal,
): Promise<CaseBatchOptions> {
  const res = await batchApi.get("/options", { params: scope(kind), signal });
  const body = optionsSchema.parse(res.data?.data);
  const items = body.items.flatMap((raw) => {
    const parsed = itemSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    total: body.total,
    hasMore: body.hasMore ?? body.total >= TOTAL_CAP,
    items,
    unreadable: body.items.length - items.length,
    choices: body.choices,
  };
}

export interface CaseBatchOrder {
  kind: CaseBatchKind;
  choice: CaseBatchChoice["choice"];
  note: string;
}

/**
 * De 1 a 20 casos por pedido. A API respondeu 200: resultado ilegível é deixado de fora, e quem chama
 * trata o caso sem resultado como "não se sabe se valeu".
 */
export async function decideCaseBatch(
  { kind, choice, note }: CaseBatchOrder,
  items: { item: CaseBatchItem; decisionId: string }[],
): Promise<CaseBatchResult[]> {
  const body = {
    ...scope(kind),
    choice,
    note,
    items: items.map(({ item, decisionId }) => ({
      caseId: item.caseId,
      expectedVersion: item.version,
      signalId: item.signalId,
      clientDecisionId: decisionId,
    })),
  };
  // Cada caso é decidido e conferido antes do seguinte: os 30 s de sempre ficam curtos.
  const res = await batchApi.post("/decisions", body, { timeout: 60_000 });
  const results: unknown = res.data?.data?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((raw) => {
    const parsed = resultSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
}
