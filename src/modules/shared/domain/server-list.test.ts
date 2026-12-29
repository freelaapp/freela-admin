import { describe, expect, it } from "vitest";
import { z } from "zod";

import { adminListPageSchema } from "./server-list";

const schema = adminListPageSchema(z.object({ id: z.string() }));
const page = { data: [{ id: "1" }], page: { limit: 50, nextCursor: null }, total: { value: 1, approx: false } };

describe("adminListPageSchema", () => {
  it("aceita a página com total e a página seguinte com total nulo", () => {
    expect(schema.parse(page)).toEqual(page);
    expect(schema.parse({ ...page, total: null }).total).toBeNull();
  });

  it("recusa resposta fora do formato", () => {
    expect(schema.safeParse({ data: [{ id: 1 }], page: page.page, total: null }).success).toBe(false);
    expect(schema.safeParse({ data: [] }).success).toBe(false);
  });
});
