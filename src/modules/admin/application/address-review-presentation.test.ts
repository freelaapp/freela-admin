import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import * as P from "./address-review-presentation";
import type {
  ContractorLocationView,
  ContractorUpcomingVacancies,
  LocationIssuesSummary,
  PinContractorLocationResult,
  UpcomingVacancyItem,
} from "@/modules/admin/infrastructure/address-review-api";

const {
  distanceMeters,
  isFeatureDisabledError,
  levelLabel,
  levelTone,
  pageRangeText,
  parseLatLng,
  pinErrorText,
  pinReason,
  pinResultView,
  pinStart,
  saveLocationResult,
  summaryCards,
  upcomingStatsLines,
  addressLine,
  vacanciesStillWithout,
} = P;

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data,
  });
}

const loc = (over: Partial<ContractorLocationView>): ContractorLocationView => ({
  latitude: -23.55,
  longitude: -46.63,
  precision: "CITY",
  level: "CITY",
  label: "Só a cidade",
  exact: false,
  checked: false,
  basis: null,
  ...over,
});
const EXACT = loc({ precision: "ADDRESS", level: "ADDRESS_CHECKED", label: "Endereço exato (conferido)", exact: true, checked: true, basis: "CEP" });
const BAIRRO = loc({ precision: "APPROXIMATE", level: "APPROXIMATE", label: "Só o bairro" });
const CIDADE = loc({});
const NENHUM = loc({ latitude: null, longitude: null, level: "NONE", label: "Sem local no mapa" });

const vac = (over: Partial<UpcomingVacancyItem>): UpcomingVacancyItem => ({
  id: "v1",
  contractorId: "c1",
  companyName: "Bar do Zé",
  title: "Garçom",
  startTime: "2026-12-02T22:30:00.000Z",
  status: "CLOSED",
  filled: true,
  address: "Rua A, 10",
  place: { kind: "COMPANY_ADDRESS", label: "No endereço da empresa: endereço exato", ownAddress: false, autoStartPossible: true },
  ...over,
});

const upcoming = (items: UpcomingVacancyItem[]): ContractorUpcomingVacancies => {
  const ok = items.filter((i) => i.place.autoStartPossible).length;
  return {
    total: items.length,
    filled: items.filter((i) => i.filled).length,
    autoStartPossible: ok,
    withoutAutoStart: items.length - ok,
    nextStartAt: items[0]?.startTime ?? null,
    items,
    truncated: false,
  };
};

const NOW = new Date("2026-12-01T15:00:00.000Z"); // 12h00 em Brasília

describe("resumo do topo: todo número com o que é e a conta", () => {
  const summary: LocationIssuesSummary = {
    activeContractors: 390,
    contractorsWithoutExactAddress: 118,
    contractorsWithoutExactAddressByLevel: { NONE: 40, CITY: 50, APPROXIMATE: 28 },
    contractorsWithUpcomingVacancies: 7,
    contractorsWithUpcomingVacanciesWithoutExactAddress: 2,
    upcomingVacancies: 32,
    upcomingVacanciesWithoutAutoStart: 3,
    upcomingVacanciesFilled: 20,
    upcomingVacanciesFilledWithoutAutoStart: 1,
    upcomingVacanciesWithOwnAddressWithoutAutoStart: 1,
    upcomingVacanciesTruncated: false,
  };

  it("os quatro cartões com o valor e a conta", () => {
    const cards = summaryCards(summary);
    expect(cards.map((c) => [c.title, c.value])).toEqual([
      ["Empresas com vaga próxima e sem endereço exato", "2 de 7"],
      ["Vagas próximas sem início automático", "3 de 32"],
      ["Empresas sem endereço exato no mapa", "118 de 390"],
      ["Vagas com endereço próprio sem endereço exato", "1"],
    ]);
    expect(cards[1].detail).toContain("Já com freelancer escolhido: 1 de 20.");
    expect(cards[2].detail).toContain("Conta: 40 sem local no mapa + 50 só a cidade + 28 só o bairro = 118.");
  });

  it("a fonte diz de onde vem e a régua da vaga próxima", () => {
    const text = P.summarySource("2026-12-01T15:00:00.000Z", NOW);
    expect(text).toContain("cadastro das empresas ativas e das vagas, lido na hora (hoje às 12h)");
    expect(text).toContain("“Vaga próxima” = vaga aberta ou já com freelancer escolhido, com início a partir de agora e ainda não iniciada.");
  });

  it("paginação", () => {
    expect(pageRangeText(1, 30, 118, 4)).toMatch(/^Mostrando 1–30 de 118 empresas · página 1 de 4\./);
    expect(pageRangeText(4, 30, 118, 4)).toMatch(/^Mostrando 91–118 de 118/);
    expect(pageRangeText(1, 30, 0, 1)).toBe("Nenhuma empresa ativa sem endereço exato no mapa.");
  });
});

describe("linha da empresa", () => {
  it("vagas próximas: a conta e a próxima vaga em Brasília", () => {
    const lines = upcomingStatsLines(
      { total: 3, filled: 2, autoStartPossible: 0, withoutAutoStart: 3, nextStartAt: "2026-12-01T22:30:00.000Z" },
      NOW,
    );
    expect(lines.headline).toBe("Vagas próximas sem início automático: 3 de 3");
    expect(lines.detail).toContain("3 = vagas desta empresa a partir de agora, ainda não iniciadas (2 já com freelancer escolhido)");
    expect(lines.detail).toContain("Próxima vaga: hoje às 19h30.");
  });

  it("sem vaga próxima", () => {
    expect(upcomingStatsLines({ total: 0, filled: 0, autoStartPossible: 0, withoutAutoStart: 0, nextStartAt: null })).toEqual({
      headline: "Sem vaga próxima",
      detail: null,
    });
  });

  it("endereço: tira o '-' das lojas de rede e diz quando está em branco", () => {
    expect(
      addressLine({ cep: "-", street: "Rua A", number: "10", neighborhood: "Centro", city: "-", uf: "SP", complement: null }),
    ).toBe("Rua A, 10 · Centro · SP");
    expect(
      addressLine({ cep: null, street: "-", number: "-", neighborhood: null, city: null, uf: null, complement: null }),
    ).toBe("Endereço em branco no cadastro");
  });

  it("selo: exato verde, bairro âmbar, cidade e sem local vermelho; rótulo da API ou o nosso", () => {
    expect(levelTone(EXACT)).toBe("ok");
    expect(levelTone(BAIRRO)).toBe("warn");
    expect(levelTone(CIDADE)).toBe("bad");
    expect(levelTone(NENHUM)).toBe("bad");
    expect(levelLabel({ level: "NONE", label: "" })).toBe("Sem local no mapa");
  });
});

describe("resultado do Editar Empresa", () => {
  it("mudou e achou o exato: 'Achamos o endereço exato no mapa', antes/depois, sem próximo passo", () => {
    const view = saveLocationResult({ before: CIDADE, after: EXACT, changed: true, upcomingVacancies: upcoming([vac({})]) });
    expect(view).toMatchObject({
      tone: "ok",
      headline: "Achamos o endereço exato no mapa",
      before: "Antes: Só a cidade",
      after: "Depois: Endereço exato (conferido)",
      nextStep: null,
      vacancies: "Vagas próximas que o sistema consegue iniciar sozinho: 1 de 1",
    });
  });

  it("mudou para o bairro / a cidade / nada: o texto certo e o próximo passo", () => {
    expect(saveLocationResult({ before: CIDADE, after: BAIRRO, changed: true, upcomingVacancies: null }).headline).toBe(
      "Só achamos o bairro",
    );
    expect(saveLocationResult({ before: NENHUM, after: CIDADE, changed: true, upcomingVacancies: null }).headline).toBe(
      "Só achamos a cidade",
    );
    expect(saveLocationResult({ before: CIDADE, after: NENHUM, changed: true, upcomingVacancies: null }).headline).toBe(
      "Não achamos o endereço no mapa",
    );
    expect(saveLocationResult({ before: CIDADE, after: BAIRRO, changed: true, upcomingVacancies: null }).nextStep).toContain(
      "Confira o CEP e o número da empresa, ou fixe o local no mapa.",
    );
  });

  it("não mudou: não diz que achou nada; sem o exato, o próximo passo aparece mesmo assim", () => {
    const view = saveLocationResult({ before: CIDADE, after: CIDADE, changed: false, upcomingVacancies: null });
    expect(view.headline).toBe("O local no mapa não mudou: Só a cidade");
    expect(view.nextStep).not.toBeNull();
    expect(view.tone).toBe("warn");
    const same = saveLocationResult({ before: EXACT, after: EXACT, changed: false, upcomingVacancies: null });
    expect(same.nextStep).toBeNull();
  });

  it("vagas: nulo (leitura falhou) e zero", () => {
    expect(saveLocationResult({ before: CIDADE, after: EXACT, changed: true, upcomingVacancies: null }).vacancies).toBe(
      "Não deu para ler as vagas próximas agora. O local já foi salvo; toque em Atualizar na lista.",
    );
    expect(saveLocationResult({ before: CIDADE, after: EXACT, changed: true, upcomingVacancies: upcoming([]) }).vacancies).toBe(
      "Esta empresa não tem vaga próxima.",
    );
  });

  it("lista só as vagas que seguem sem início automático", () => {
    const sem = vac({ id: "v2", place: { kind: "OWN_CITY", label: "Endereço próprio da vaga: só a cidade", ownAddress: true, autoStartPossible: false } });
    expect(vacanciesStillWithout(upcoming([vac({}), sem])).map((v) => v.id)).toEqual(["v2"]);
    expect(vacanciesStillWithout(null)).toEqual([]);
  });
});

describe("Fixar no mapa", () => {
  it("motivo: de 5 a 500 letras, sem os espaços das pontas", () => {
    expect(pinReason("  abcd ")).toEqual({ reason: "abcd", valid: false });
    expect(pinReason("  Liguei  ")).toEqual({ reason: "Liguei", valid: true });
    expect(pinReason("x".repeat(501)).valid).toBe(false);
  });

  it("latitude e longitude coladas", () => {
    expect(parseLatLng("-23.55052, -46.63331")).toEqual({ latitude: -23.55052, longitude: -46.63331 });
    expect(parseLatLng("-23.55052 -46.63331")).toEqual({ latitude: -23.55052, longitude: -46.63331 });
    expect(parseLatLng("-23,5505; -46,6333")).toEqual({ latitude: -23.5505, longitude: -46.6333 });
    expect(parseLatLng("Rua A, 10")).toBeNull();
    expect(parseLatLng("-123.5, -46.6")).toBeNull();
    expect(parseLatLng("")).toBeNull();
  });

  it("distância em linha reta (1 grau de latitude ≈ 111,2 km)", () => {
    const d = distanceMeters({ latitude: -23, longitude: -46.6 }, { latitude: -24, longitude: -46.6 });
    expect(Math.round(d / 100) / 10).toBe(111.2);
    expect(distanceMeters({ latitude: -23, longitude: -46 }, { latitude: -23, longitude: -46 })).toBe(0);
  });

  it("onde o pino começa: no local de hoje (zoom pelo nível) ou na região padrão sem local", () => {
    expect(pinStart(BAIRRO)).toMatchObject({ point: { latitude: -23.55, longitude: -46.63 }, hasOld: true, zoom: 15 });
    expect(pinStart(CIDADE).zoom).toBe(13);
    expect(pinStart(BAIRRO).note).toContain("O pino começa no local de hoje (Só o bairro), que não é o endereço exato.");
    const none = pinStart(NENHUM);
    expect(none).toMatchObject({ point: P.PIN_DEFAULT_CENTER, hasOld: false, zoom: 10 });
    expect(none.note).toContain("A empresa ainda não tem local no mapa.");
  });

  it("resultado: antes/depois, distância, registro de quem fixou e as vagas", () => {
    const result: PinContractorLocationResult = {
      contractorId: "c1",
      before: BAIRRO,
      after: loc({ precision: "ADDRESS", level: "ADDRESS_PINNED", label: "Endereço exato (fixado no mapa pelo Admin)", exact: true, checked: true, basis: "MANUAL" }),
      review: {
        id: "r1",
        verdict: "MOVED",
        movedMeters: 850,
        actorAdminId: "adm-1",
        reason: "Liguei para a empresa",
        createdAt: "2026-12-01T15:10:00.000Z",
      },
      upcomingVacancies: upcoming([
        vac({}),
        vac({ id: "v2", place: { kind: "OTHER_STREET", label: "outra rua", ownAddress: true, autoStartPossible: false } }),
      ]),
    };
    const view = pinResultView(result, "Bruna", NOW);
    expect(view).toMatchObject({
      headline: "Local fixado: endereço exato.",
      before: "Antes: Só o bairro",
      after: "Depois: Endereço exato (fixado no mapa pelo Admin)",
      moved: "Distância do local de antes até o novo: 850 m (em linha reta).",
      record: "Registrado: fixado por Bruna hoje às 12h10. Motivo: “Liguei para a empresa”.",
      vacancies: "Vagas próximas que agora podem iniciar sozinhas: 1 de 2",
    });
    expect(view.vacanciesDetail).toContain("As outras 1 têm endereço próprio não exato (ou em outra rua)");
    expect(pinResultView({ ...result, review: { ...result.review, movedMeters: null } }, "Bruna", NOW).moved).toBe(
      "A empresa não tinha local no mapa antes.",
    );
    expect(pinResultView({ ...result, upcomingVacancies: null }, "Bruna", NOW).vacancies).toContain(
      "Não deu para ler as vagas próximas agora. O local já foi fixado",
    );
  });

  it("erros em português pelo código (o 400 de validação vem em inglês)", () => {
    expect(pinErrorText(axiosError(400, { error: { code: "PIN_REASON_REQUIRED", message: "x" } }))).toMatchObject({ field: "reason", stop: false });
    expect(pinErrorText(axiosError(400, { message: ["reason must be longer than or equal to 5 characters"] }))).toMatchObject({
      field: "reason",
      text: P.PIN_REASON_ERROR,
    });
    expect(pinErrorText(axiosError(403, { error: { code: "FORBIDDEN_ROLE", message: "x" } }))).toMatchObject({
      stop: true,
      text: expect.stringContaining("Só administrador ativo (ADMIN ou SUPER_ADMIN)"),
    });
    expect(pinErrorText(axiosError(403, { error: { code: "FORBIDDEN", message: "Forbidden resource" } })).text).toContain(
      "permissão de Empresas",
    );
    expect(pinErrorText(axiosError(404, { error: { code: "FEATURE_DISABLED" } }))).toMatchObject({ stop: true });
    expect(pinErrorText(axiosError(404, { error: { code: "CONTRACTOR_NOT_FOUND" } })).text).toContain("Não achamos esta empresa");
    // 422: a frase pronta da API (com a cidade e a distância).
    expect(
      pinErrorText(axiosError(422, { error: { code: "PIN_FAR_FROM_CITY", message: "Esse local fica a 62,3 km do centro de Campinas/SP", distanceKm: 62.3 } })),
    ).toEqual({ text: "Esse local fica a 62,3 km do centro de Campinas/SP", stop: false, field: null });
    expect(pinErrorText(axiosError(422, { error: { code: "PIN_FAR_FROM_CITY", distanceKm: 62.3 } })).text).toContain("62,3 km do centro");
    expect(pinErrorText(axiosError(422, { error: { code: "CONTRACTOR_CITY_UNKNOWN" } }))).toMatchObject({ stop: true });
    expect(pinErrorText(axiosError(422, { error: { code: "PIN_OUTSIDE_BRAZIL" } })).text).toContain("fora do Brasil");
    expect(pinErrorText(new Error("rede")).text).toContain("Nada foi gravado");
  });

  it("lista 404 = função desligada", () => {
    expect(isFeatureDisabledError(axiosError(404, { error: { code: "FEATURE_DISABLED" } }))).toBe(true);
    expect(isFeatureDisabledError(axiosError(500, {}))).toBe(false);
  });
});

describe("palavras proibidas nos textos da tela", () => {
  it("nenhum texto exportado usa as palavras de vínculo de emprego nem 'ponto'", () => {
    const texts = Object.values(P)
      .flatMap((v) => (typeof v === "string" ? [v] : typeof v === "object" && v ? Object.values(v) : []))
      .filter((v): v is string => typeof v === "string");
    texts.push(
      ...summaryCards({
        activeContractors: 1,
        contractorsWithoutExactAddress: 1,
        contractorsWithoutExactAddressByLevel: { NONE: 1, CITY: 0, APPROXIMATE: 0 },
        contractorsWithUpcomingVacancies: 1,
        contractorsWithUpcomingVacanciesWithoutExactAddress: 1,
        upcomingVacancies: 1,
        upcomingVacanciesWithoutAutoStart: 1,
        upcomingVacanciesFilled: 1,
        upcomingVacanciesFilledWithoutAutoStart: 1,
        upcomingVacanciesWithOwnAddressWithoutAutoStart: 1,
        upcomingVacanciesTruncated: false,
      }).flatMap((c) => [c.title, c.detail]),
      pinStart(NENHUM).note,
      pinStart(BAIRRO).note,
    );
    expect(texts.length).toBeGreaterThan(10);
    for (const t of texts) {
      expect(t).not.toMatch(/\b(demiss|multa|subordina|salári|patrão|ponto|jornada|rastre)/i);
    }
  });
});
