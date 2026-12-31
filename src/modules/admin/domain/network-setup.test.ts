import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  buildBlocks,
  defaultUnitName,
  duplicateNameCnpjs,
  isNoResponse,
  describeFailure,
  feeCellText,
  nominalFeePercent,
  formatYmdWithWeekday,
  missingUnitFields,
  parseApiFields,
  parseCnpjs,
  parseWaiverDays,
  humanizeIssueMessage,
  ownerContactMissing,
  suggestNetworkName,
  grantRowKind,
  grantRowNote,
  grantSummaryText,
  preselectStoreIds,
  readApiFailure,
  waiverBadgeLabel,
  waiverRangeText,
  waiverUntilDate,
} from "./network-setup";

function axiosFailure(status: number, data: unknown) {
  return new AxiosError("falhou", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data,
    statusText: "",
    headers: {},
    config: {} as InternalAxiosRequestConfig,
  } as AxiosResponse);
}

describe("parseCnpjs", () => {
  it("aceita um por linha, com e sem máscara, e tira os repetidos", () => {
    const r = parseCnpjs("11.222.333/0001-81\n11222333000181\n  44.555.666/0001-00  \n\n");
    expect(r.cnpjs).toEqual(["11222333000181", "44555666000100"]);
    expect(r.duplicates).toEqual(["11222333000181"]);
    expect(r.invalid).toEqual([]);
    expect(r.exceeded).toBe(0);
  });

  it("separa também por vírgula e ponto e vírgula, e aceita CRLF", () => {
    const r = parseCnpjs("11222333000181;44555666000100,55666777000122\r\n66777888000133");
    expect(r.cnpjs).toHaveLength(4);
  });

  it("separa as linhas que não têm 14 dígitos e ignora as sem dígito", () => {
    const r = parseCnpjs("CNPJ\n1122233300018\n11222333000181\nloja 2");
    expect(r.cnpjs).toEqual(["11222333000181"]);
    expect(r.invalid).toEqual(["1122233300018", "loja 2"]);
  });

  it("corta no teto de 50 e conta o que sobrou", () => {
    const lines = Array.from({ length: 53 }, (_, i) => String(10000000000000 + i));
    const r = parseCnpjs(lines.join("\n"));
    expect(r.cnpjs).toHaveLength(50);
    expect(r.exceeded).toBe(3);
  });

  it("texto vazio não devolve nada", () => {
    expect(parseCnpjs("  \n ")).toEqual({ cnpjs: [], invalid: [], duplicates: [], exceeded: 0 });
  });
});

describe("waiverUntilDate (hoje em Brasília + dias - 1)", () => {
  it("7 dias a partir de 01/12 termina em 07/12", () => {
    expect(waiverUntilDate(7, new Date("2026-12-01T15:00:00Z"))).toBe("2026-12-07");
  });

  it("1 dia termina hoje", () => {
    expect(waiverUntilDate(1, new Date("2026-12-01T15:00:00Z"))).toBe("2026-12-01");
  });

  it("23:30 em Brasília ainda é hoje (02:30Z do dia seguinte)", () => {
    expect(waiverUntilDate(7, new Date("2026-12-02T02:30:00Z"))).toBe("2026-12-07");
  });

  it("virada: 23:59 BRT é hoje; 00:00 BRT é o dia novo", () => {
    expect(waiverUntilDate(1, new Date("2026-12-02T02:59:59Z"))).toBe("2026-12-01");
    expect(waiverUntilDate(1, new Date("2026-12-02T03:00:00Z"))).toBe("2026-12-02");
  });

  it("00:30 UTC ainda é o dia anterior em Brasília", () => {
    expect(waiverUntilDate(1, new Date("2026-12-01T00:30:00Z"))).toBe("2026-11-30");
  });

  it("atravessa mês e ano", () => {
    expect(waiverUntilDate(31, new Date("2026-12-15T12:00:00Z"))).toBe("2027-01-14");
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("recusa dias fora de 1 a 31", () => {
    expect(() => waiverUntilDate(0)).toThrow();
    expect(() => waiverUntilDate(32)).toThrow();
    expect(() => waiverUntilDate(2.5)).toThrow();
  });
});

describe("textos da semana sem taxa", () => {
  it("diz até quando vale e quando a taxa volta", () => {
    expect(formatYmdWithWeekday("2026-12-07")).toBe("seg, 07/12");
    expect(waiverRangeText("2026-12-07")).toBe(
      "Sem taxa em turnos até seg, 07/12; volta à taxa do plano em ter, 08/12.",
    );
  });

  it("selo e célula de taxa", () => {
    expect(waiverBadgeLabel({ untilDate: "2026-12-07" })).toBe("Sem taxa · turnos até 07/12");
    expect(waiverBadgeLabel(null)).toBeNull();
    expect(feeCellText({ nominalPercent: 20, effectivePercent: 0, feeWaiver: { untilDate: "2026-12-07" } })).toBe(
      "0% em turnos até 07/12 · depois: 20%",
    );
    expect(feeCellText({ nominalPercent: 20, effectivePercent: 20 })).toBe("20%");
    expect(feeCellText({ nominalPercent: 15 })).toBe("15%");
  });

  it("valida os dias digitados", () => {
    expect(parseWaiverDays("7")).toBe(7);
    expect(parseWaiverDays("31")).toBe(31);
    expect(parseWaiverDays("0")).toBeNull();
    expect(parseWaiverDays("32")).toBeNull();
    expect(parseWaiverDays("2,5")).toBeNull();
    expect(parseWaiverDays("")).toBeNull();
  });
});

describe("buildBlocks", () => {
  it("monta blocos de 5 e o resto no último", () => {
    const sizes = buildBlocks(Array.from({ length: 12 }, (_, i) => i)).map((b) => b.length);
    expect(sizes).toEqual([5, 5, 2]);
  });

  it("exatamente 5 é um bloco; vazio não gera bloco", () => {
    expect(buildBlocks([1, 2, 3, 4, 5])).toHaveLength(1);
    expect(buildBlocks([])).toEqual([]);
  });

  it("mantém a ordem", () => {
    expect(buildBlocks([1, 2, 3, 4, 5, 6])).toEqual([[1, 2, 3, 4, 5], [6]]);
  });
});

describe("preselectStoreIds", () => {
  it("marca todas menos a matriz", () => {
    const stores = [
      { storeId: "m", isMatriz: true, isActive: true },
      { storeId: "a", isMatriz: false, isActive: true },
      { storeId: "b", isMatriz: false, isActive: true },
    ];
    expect(preselectStoreIds(stores)).toEqual(["a", "b"]);
  });

  it("deixa de fora loja inativa", () => {
    expect(
      preselectStoreIds([
        { storeId: "a", isMatriz: false, isActive: false },
        { storeId: "b", isMatriz: false },
      ]),
    ).toEqual(["b"]);
  });

  it("não pré-marca quem perderia dias, matriz de plano sem taxa nem loja de plano a 0%", () => {
    const stores = [
      { storeId: "novo", isMatriz: false, isActive: true, planCode: "FREE" },
      { storeId: "ganha", isMatriz: false, isActive: true, planCode: "FREE", feeWaiver: { untilDate: "2026-12-05" } },
      { storeId: "perde", isMatriz: false, isActive: true, planCode: "FREE", feeWaiver: { untilDate: "2026-12-20" } },
      { storeId: "zero", isMatriz: false, isActive: true, planCode: "ENTERPRISE" },
    ];
    expect(preselectStoreIds(stores, "2026-12-07")).toEqual(["novo", "ganha"]);
    expect(grantRowKind(stores[2], "2026-12-07")).toBe("shortens");
    expect(grantRowKind(stores[3], "2026-12-07")).toBe("planZero");
    expect(grantRowNote(stores[2], "2026-12-07")).toEqual({ text: "até 20/12 → encurta para 07/12", tone: "warn" });
    expect(grantRowNote(stores[1], "2026-12-07")).toEqual({ text: "até 05/12 → passa a 07/12", tone: "info" });
    expect(grantRowNote(stores[0], "2026-12-07")).toEqual({ text: "Grátis · 20%", tone: "info" });
    expect(grantRowNote(stores[3], "2026-12-07")?.text).toBe("Premium · já sem taxa pelo plano");
  });

  it("resumo diz quem ganha e quem perde dias", () => {
    const stores = [
      { storeId: "a", isMatriz: false, planCode: "FREE" },
      { storeId: "b", isMatriz: false, planCode: "FREE", feeWaiver: { untilDate: "2026-12-05" } },
      { storeId: "c", isMatriz: false, planCode: "FREE", feeWaiver: { untilDate: "2026-12-20" } },
    ];
    expect(grantSummaryText(stores, new Set(["a", "b", "c"]), "2026-12-07")).toBe(
      "3 loja(s) ficam sem taxa em turnos até seg, 07/12. 1 já tinha(m) semana sem taxa e passa(m) a essa data. 1 perde(m) dias: ia(m) até 20/12.",
    );
  });

  it("rede só com a matriz não marca ninguém", () => {
    expect(preselectStoreIds([{ storeId: "m", isMatriz: true }])).toEqual([]);
  });
});

describe("erros com os dois formatos de fields", () => {
  it("lista de nomes (rotas de rede)", () => {
    expect(parseApiFields(["zipCode", "street"])).toEqual({
      names: ["zipCode", "street"],
      messages: { zipCode: [], street: [] },
    });
  });

  it("mapa campo -> mensagens (rotas de isenção)", () => {
    expect(parseApiFields({ note: ["Motivo muito curto"], days: "Fora do intervalo" })).toEqual({
      names: ["note", "days"],
      messages: { note: ["Motivo muito curto"], days: ["Fora do intervalo"] },
    });
  });

  it("ausente ou de outro tipo vira vazio", () => {
    expect(parseApiFields(undefined)).toEqual({ names: [], messages: {} });
    expect(parseApiFields(42)).toEqual({ names: [], messages: {} });
  });

  it("lê o corpo embrulhado em { error } com lista", () => {
    const f = readApiFailure(
      axiosFailure(422, { error: { code: "UNIT_FIELDS_REQUIRED", message: "Faltou algo.", fields: ["zipCode"] } }),
      "x",
    );
    expect(f).toMatchObject({ status: 422, code: "UNIT_FIELDS_REQUIRED", fields: ["zipCode"] });
    expect(describeFailure(f)).toBe("Faltou algo. Corrija: CEP.");
  });

  it("lê o corpo com mapa", () => {
    const f = readApiFailure(
      axiosFailure(422, { error: { code: "FEE_WAIVER_NOTE_INVALID", message: "Motivo inválido.", fields: { note: ["Mínimo de 3 letras"] } } }),
      "x",
    );
    expect(f.fields).toEqual(["note"]);
    expect(describeFailure(f)).toBe("Motivo inválido. Motivo: Mínimo de 3 letras");
  });

  it("sem corpo usa a mensagem de reserva", () => {
    const f = readApiFailure(new Error("rede"), "Erro ao salvar.");
    expect(f).toMatchObject({ status: null, code: null, message: "Erro ao salvar.", fields: [] });
  });
});

describe("erro de lote com ids de loja", () => {
  it("troca os ids pelos nomes", () => {
    const f = readApiFailure(
      axiosFailure(422, { error: { code: "STORE_WITHOUT_SUBSCRIPTION", message: "Loja sem assinatura.", fields: { storeIds: ["id1", "id2"] } } }),
      "x",
    );
    expect(describeFailure(f, new Map([["id1", "Açaí Exemplo – Vila Nova"]]))).toBe(
      "Loja sem assinatura. Lojas: Açaí Exemplo – Vila Nova.",
    );
  });
});

describe("nome e campos da loja", () => {
  it("sugere 'rede – bairro' mesmo com nome fantasia da Receita (D7)", () => {
    expect(defaultUnitName({ tradeName: "ACAI EXEMPLO", networkName: "Açaí Exemplo", neighborhood: "Centro" })).toBe(
      "Açaí Exemplo – Centro",
    );
    expect(defaultUnitName({ tradeName: null, networkName: "Açaí Exemplo", neighborhood: "Centro" })).toBe(
      "Açaí Exemplo – Centro",
    );
    expect(defaultUnitName({ tradeName: " ", networkName: "Açaí Exemplo" })).toBe("Açaí Exemplo");
  });

  it("aponta o que falta para criar", () => {
    const draft = { name: "A", zipCode: "0334", street: "", number: "1", complement: "", neighborhood: "B", city: "C", uf: "S" };
    expect(missingUnitFields(draft)).toEqual(["zipCode", "street", "uf"]);
    expect(missingUnitFields({ ...draft, zipCode: "03345-001", street: "Rua", uf: "SP" })).toEqual([]);
  });
});

describe("nome repetido e erro sem resposta", () => {
  it("acha nomes iguais ignorando caixa e espaços; vazio não conta", () => {
    const dup = duplicateNameCnpjs([
      { cnpj: "1", name: "Açaí Exemplo Vila Nova" },
      { cnpj: "2", name: "  açaí exemplo  vila nova " },
      { cnpj: "3", name: "Açaí Exemplo Jardim Sul" },
      { cnpj: "4", name: "" },
      { cnpj: "5", name: " " },
    ]);
    expect([...dup].sort()).toEqual(["1", "2"]);
  });

  it("nome repetido ignora acento", () => {
    const dup = duplicateNameCnpjs([
      { cnpj: "1", name: "ACAI EXEMPLO" },
      { cnpj: "2", name: "Açaí Exemplo" },
    ]);
    expect([...dup].sort()).toEqual(["1", "2"]);
  });

  it("timeout/rede caída (sem status) é 'sem resposta'", () => {
    expect(isNoResponse(readApiFailure(new Error("timeout"), "x"))).toBe(true);
    expect(isNoResponse(readApiFailure(axiosFailure(422, { error: { code: "X", message: "m" } }), "x"))).toBe(false);
  });
});

describe("matriz e conferência", () => {
  it("sugere o nome da rede sem o sufixo da unidade", () => {
    expect(suggestNetworkName("Açaí Exemplo - Centro")).toBe("Açaí Exemplo");
    expect(suggestNetworkName("Açaí Exemplo")).toBe("Açaí Exemplo");
  });
  it("aponta contato do dono que falta", () => {
    expect(ownerContactMissing({ email: "a@b.com", phone: "11999990000" })).toEqual([]);
    expect(ownerContactMissing({ email: " ", phone: null })).toEqual(["e-mail", "celular"]);
  });
  it("troca nomes de campo em inglês na mensagem", () => {
    expect(humanizeIssueMessage("A Receita não tem o endereço completo (zipCode, number). Complete.")).toBe(
      "A Receita não tem o endereço completo (CEP, número). Complete.",
    );
  });
});

describe("empresa da tabela nova: nenhuma taxa sai da tabela antiga", () => {
  const nova = {
    priceTable: "nova_v2",
    display: { name: "Premium 15", feeLabel: "Sem taxa dentro da cota; acima dela, R$ 14,90 por contratação efetivada" },
  };

  it("sem porcentagem nominal, qualquer que seja a família", () => {
    expect(nominalFeePercent("ENTERPRISE", nova)).toBeNull();
    expect(nominalFeePercent("FREE", { priceTable: "nova_v2" })).toBeNull();
    expect(nominalFeePercent("FREE")).toBe(20);
    expect(nominalFeePercent("FREE", { priceTable: "legada_2025" })).toBe(20);
  });

  it("a semana sem taxa não vale: não pré-marca e diz o motivo", () => {
    const stores = [
      { storeId: "antiga", isMatriz: false, planCode: "FREE" },
      { storeId: "nova", isMatriz: false, planCode: "FREE", ...nova },
      { storeId: "nova-sem-nome", isMatriz: false, planCode: "ENTERPRISE", priceTable: "nova_v2" },
    ];
    expect(preselectStoreIds(stores, "2026-12-07")).toEqual(["antiga"]);
    expect(grantRowKind(stores[1], "2026-12-07")).toBe("newTable");
    expect(grantRowNote(stores[1], "2026-12-07")).toEqual({
      text: "Premium 15 · tabela nova: a semana sem taxa não vale",
      tone: "info",
    });
    expect(grantRowNote(stores[2], "2026-12-07")?.text).toBe("tabela nova: a semana sem taxa não vale");
  });

  it("a célula de taxa mostra a frase da API, sem '%'", () => {
    expect(feeCellText({ nominalPercent: 20, effectivePercent: 20, ...nova })).toBe(nova.display.feeLabel);
    expect(feeCellText({ nominalPercent: 0, priceTable: "nova_v2" })).toBe("Tabela nova");
  });
});
