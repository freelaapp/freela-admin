import { describe, expect, it } from "vitest";
import type { RecordSection } from "@/modules/admin/infrastructure/hiring-record-api";
import {
  RECORD_SECTION_ORDER,
  actorLabel,
  civilDay,
  contractBodyForPrint,
  exportLine,
  formatCnpj,
  itemMeta,
  legalHoldBadge,
  orderedSections,
  printedHeader,
  rpaCalc,
  rpaLines,
  sectionHeading,
} from "./ficha-presentation";

const section = (key: string, items = 0): RecordSection => ({
  key,
  number: null,
  title: null,
  empty: items === 0,
  items: Array.from({ length: items }, (_, i) => ({
    at: "2026-11-22T13:02:00.000Z",
    actor: { kind: "SYSTEM", id: null, name: null },
    channel: null,
    ip: null,
    text: `item ${i}`,
    data: {},
  })),
  note: null,
});

describe("ficha-presentation (A4)", () => {
  it("as 12 seções na ordem do §5.2, mesmo que a API mande fora de ordem ou falte alguma", () => {
    const out = orderedSections([section("MESSAGES", 2), section("OFFER", 1)]);
    expect(out.map((s) => s.key)).toEqual(RECORD_SECTION_ORDER.map((s) => s.key));
    expect(out).toHaveLength(12);
    expect(out[0].items).toHaveLength(1);
    expect(out[9].items).toHaveLength(2);
    expect(out[11]).toMatchObject({ key: "TERMS_ROTATION", empty: true, number: 12, title: "Termos e limite" });
  });

  it("seção de API mais nova vai depois das 12, sem quebrar", () => {
    const out = orderedSections([section("NOVA_SECAO", 1)]);
    expect(out).toHaveLength(13);
    expect(out[12].key).toBe("NOVA_SECAO");
  });

  it("título com a contagem: '4 Convites e respostas (14)'", () => {
    const [, , , invitations] = orderedSections([section("INVITATIONS", 14)]);
    expect(sectionHeading(invitations)).toBe("4 Convites e respostas (14)");
  });

  it("quem, quando (Brasília), canal e IP", () => {
    expect(
      itemMeta({
        at: "2026-11-22T13:02:00.000Z",
        actor: { kind: "CONTRACTOR", id: "u1", name: "Carla Mendes" },
        channel: "SITE",
        ip: "200.1.2.3",
        text: "x",
        data: {},
      }),
    ).toBe("22/11 10h02 · Carla Mendes (empresa) · site · IP 200.1.2.3");
    expect(actorLabel({ kind: "SYSTEM", id: null, name: null })).toBe("Sistema");
  });

  it("o cabeçalho impresso: 'gerada em … por …'", () => {
    expect(printedHeader({ generatedAt: "2026-11-24T17:05:00.000Z", generatedByName: "Ana Lima" })).toBe(
      "Ficha da contratação · gerada em 24/11/2026 14h05 por Ana Lima",
    );
  });

  it("dia civil sem fuso e CNPJ com máscara", () => {
    expect(civilDay("2031-11-29")).toBe("29/11/2031");
    expect(formatCnpj("12345678000190")).toBe("12.345.678/0001-90");
    expect(formatCnpj("123")).toBe("123");
  });

  it("selo da retenção e linha de exportação", () => {
    expect(
      legalHoldBadge({ reference: "0001234", createdAt: "2027-03-10T15:00:00.000Z", createdByName: "Ana Lima" }),
    ).toBe("Guardada por processo: 0001234 · desde 10/03/2027 · por Ana Lima");
    expect(exportLine({ format: "PRINT", adminName: "Ana Lima", createdAt: "2026-11-24T17:05:00.000Z" })).toBe(
      "Imprimiu (PDF) · Ana Lima · 24/11/2026 14h05",
    );
  });

  it("a conta do RPA, com o líquido", () => {
    const rpa = {
      grossInCents: 12000,
      inssInCents: 1320,
      inssProvisionInCents: 0,
      irInCents: 0,
      issInCents: 600,
      netInCents: 10080,
      documentId: "d1",
      number: "42",
    };
    expect(rpaLines(rpa).map((l) => l.value)).toEqual(["R$ 120,00", "− R$ 13,20", "− R$ 0,00", "− R$ 6,00", "R$ 100,80"]);
    expect(rpaCalc(rpa)).toBe(
      "Conta: R$ 120,00 − R$ 13,20 (INSS) − R$ 0,00 (IR) − R$ 6,00 (ISS) = R$ 100,80. Fonte: documento fiscal da vaga nº 42.",
    );
  });

  it("o corpo do contrato para a impressão sai sem <style>, <script> nem on*", () => {
    const html =
      '<html><head><style>body{color:red}</style><script>alert(1)</script></head><body><h1 onclick="x()">Contrato</h1><p>Texto</p><a href="javascript:alert(1)">x</a></body></html>';
    const body = contractBodyForPrint(html) ?? "";
    expect(body).toContain("<h1>Contrato</h1>");
    expect(body).toContain("<p>Texto</p>");
    expect(body).not.toMatch(/style|script|onclick|javascript:/i);
    expect(contractBodyForPrint(null)).toBeNull();
  });
});
