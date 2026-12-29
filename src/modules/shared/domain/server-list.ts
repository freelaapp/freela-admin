/** Formato único das listas do Admin (contrato das listas, 2.1). Datas em ISO UTC, dinheiro em centavos. */
import { z } from "zod";

export interface AdminListTotal {
  value: number;
  /** true = número guardado há até 5 min. A tela escreve "cerca de". */
  approx: boolean;
}

export interface AdminListPage<Row> {
  data: Row[];
  page: { limit: number; nextCursor: string | null };
  /** Só na primeira página (pedido sem cursor). Nas seguintes, null. */
  total: AdminListTotal | null;
}

/** Fila de caso com `paged`/`cursor`: vem ao lado de `data`. Ausentes = API antiga. */
export interface QueuePageEnvelope {
  page?: { limit: number; nextCursor: string | null };
  total?: AdminListTotal | null;
}

/** Validação da borda: `adminListPageSchema(linhaSchema).parse(res.data)`. */
export function adminListPageSchema<Row extends z.ZodTypeAny>(rowSchema: Row) {
  return z.object({
    data: z.array(rowSchema),
    page: z.object({ limit: z.number().int(), nextCursor: z.string().nullable() }),
    total: z.object({ value: z.number().int().nonnegative(), approx: z.boolean() }).nullable(),
  });
}
