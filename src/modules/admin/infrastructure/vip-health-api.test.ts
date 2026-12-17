import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => h }));

import {
  addDefaultPhones,
  callNearest,
  getVipOverview,
  groupSummarySchema,
  overviewSchema,
  parseVipDetail,
  readVipGroup,
  startResendAll,
  stopResendAll,
  unwrapEnvelope,
} from "./vip-health-api";
import { sampleDetailBody, sampleGroup, sampleOverview } from "./vip-health.fixtures";

const axiosErr = (status: number) => Object.assign(new Error("x"), { isAxiosError: true, response: { status, data: {} } });

describe("contrato do Freela VIP (Zod)", () => {
  beforeEach(() => {
    h.get.mockReset();
    h.post.mockReset();
  });

  it("aceita o exemplo do contrato e um código de ação novo (string, não enum)", () => {
    expect(overviewSchema.safeParse(sampleOverview()).success).toBe(true);
    const novo = sampleGroup({ nextAction: { code: "ALGO_NOVO", label: "Fazer algo", also: [] } });
    expect(groupSummarySchema.safeParse(novo).success).toBe(true);
  });

  it("campos da pausa são opcionais: com e sem eles o resumo passa (API antiga e nova)", () => {
    const antiga = groupSummarySchema.parse(sampleGroup());
    expect(antiga.paused).toBeUndefined();
    expect(antiga.stores[0].premium).toBeUndefined();
    const nova = groupSummarySchema.parse(
      sampleGroup({
        paused: true,
        pausedSince: "2026-12-14T23:05:00.000Z",
        stores: [{ contractorUserId: "u1", name: "A", city: null, premium: false }],
        nextAction: { code: "PAUSED", label: "Pausado: loja fora do Premium", also: [] },
      }),
    );
    expect(nova.paused).toBe(true);
    expect(nova.pausedSince).toBe("2026-12-14T23:05:00.000Z");
    expect(nova.stores[0].premium).toBe(false);
    expect(groupSummarySchema.safeParse(sampleGroup({ paused: false, pausedSince: null })).success).toBe(true);
    expect(groupSummarySchema.safeParse({ ...sampleGroup(), paused: "sim" }).success).toBe(false);
  });

  it("rejeita corpo fora do contrato", () => {
    expect(overviewSchema.safeParse({ groups: [{ groupId: 1 }] }).success).toBe(false);
  });

  it("desembrulha { data } e aceita o corpo puro", () => {
    const o = sampleOverview();
    expect(unwrapEnvelope({ data: o })).toBe(o);
    expect(unwrapEnvelope(o)).toBe(o);
  });

  it("overview: 404 vira { available: false } sem lançar", async () => {
    h.get.mockRejectedValue(axiosErr(404));
    await expect(getVipOverview()).resolves.toEqual({ available: false, reason: "not-found" });
  });

  it("overview: corpo fora do contrato vira { available: false }", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.get.mockResolvedValue({ data: { data: { groups: "nada" } } });
    await expect(getVipOverview()).resolves.toEqual({ available: false, reason: "schema" });
  });

  it("overview: 500 continua erro de verdade", async () => {
    h.get.mockRejectedValue(axiosErr(500));
    await expect(getVipOverview()).rejects.toBeDefined();
  });

  it("overview: corpo válido volta com available: true", async () => {
    h.get.mockResolvedValue({ data: { data: sampleOverview() } });
    const r = await getVipOverview();
    expect(r.available && r.overview.groups[0].groupName).toBe("VIP Spoleto");
  });

  it("detalhe: 'members' como lista (contagens recalculadas) ou como contagens + lista separada", () => {
    const a = parseVipDetail(sampleDetailBody());
    expect(a.members).toHaveLength(1);
    expect(a.summary.members.inGroup).toBe(1);
    const { members, ...rest } = sampleDetailBody();
    const b = parseVipDetail({ ...rest, members: { inGroup: 5, invited: 0, left: 0, removePending: 0, removed: 0 }, memberList: members });
    expect(b.summary.members.inGroup).toBe(5);
    expect(b.members[0].phoneMasked).toBe("(11) 9****-1234");
  });

  it("callNearest nunca manda lista vazia (vazio = a leva inteira na API)", async () => {
    await expect(callNearest("u1", [])).rejects.toThrow();
    expect(h.post).not.toHaveBeenCalled();
    h.post.mockResolvedValue({ data: { data: { invited: 1, skipped: [] } } });
    await expect(callNearest("u1", ["p1"])).resolves.toEqual({ invited: 1, skipped: [] });
    expect(h.post).toHaveBeenCalledWith("/u1/call-nearest", { providerGlobalIds: ["p1"] });
  });
});

describe("readVipGroup (D2: só lê o grupo)", () => {
  beforeEach(() => h.post.mockReset());

  it("chama /group-sync, nunca a rota antiga /sync que coloca gente no grupo", async () => {
    h.post.mockResolvedValue({ data: { data: sampleGroup() } });
    const out = await readVipGroup("loja-1");
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.post).toHaveBeenCalledWith("/loja-1/group-sync");
    expect(out?.groupId).toBe(sampleGroup().groupId);
  });
});

describe("addDefaultPhones (coloca no grupo os números padrão que faltam)", () => {
  beforeEach(() => h.post.mockReset());

  it("chama /default-phones (a apply-details antiga só promove quem já está no grupo)", async () => {
    h.post.mockResolvedValue({ data: { data: { added: 2, notAdded: ["(11) 9****-1234"], error: null } } });
    await expect(addDefaultPhones("loja-1")).resolves.toEqual({ added: 2, notAdded: ["(11) 9****-1234"], error: null });
    expect(h.post).toHaveBeenCalledWith("/loja-1/default-phones");
  });

  it("aceita resposta sem `error` (API anterior ao ajuste)", async () => {
    h.post.mockResolvedValue({ data: { added: 0, notAdded: [] } });
    await expect(addDefaultPhones("loja-1")).resolves.toMatchObject({ added: 0, notAdded: [] });
  });
});

describe("reenvio do convite para todos", () => {
  const resendAll = { running: null, eligible: 5, tooRecent: 1, maxedOut: 0, blocked: 2, leftToday: 20, dailyCap: 20, perHour: 6, minDays: 3, maxInvites: 3, daysNeeded: 1, waitingTomorrow: false };

  it("detalhe: lê `resendAll`; sem o campo (API antiga) ou fora do contrato vira null e o resto abre", () => {
    expect(parseVipDetail({ ...sampleDetailBody(), resendAll }).resendAll?.eligible).toBe(5);
    expect(parseVipDetail(sampleDetailBody()).resendAll).toBeNull();
    expect(parseVipDetail({ ...sampleDetailBody(), resendAll: { eligible: "x" } }).resendAll).toBeNull();
  });

  it("liga com POST sem corpo e para com DELETE", async () => {
    h.post.mockResolvedValue({ data: { data: { sentNow: 6, remaining: 12, daysNeeded: 2 } } });
    await expect(startResendAll("loja-1")).resolves.toEqual({ sentNow: 6, remaining: 12, daysNeeded: 2 });
    expect(h.post).toHaveBeenCalledWith("/loja-1/invites/resend-all");
    h.delete.mockResolvedValue({ data: { data: { stopped: true } } });
    await stopResendAll("loja-1");
    expect(h.delete).toHaveBeenCalledWith("/loja-1/invites/resend-all");
  });
});

describe("adesão ao VIP no detalhe", () => {
  const adhesion = {
    people: { value: 0.5, numerator: 3, denominator: 6, how: "como", source: "fonte" },
    help: { posted: "a", applied: "b", approved: "c", worked: "d" },
    source: "fonte",
  };
  const mine = { since: "2026-12-01T00:00:00Z", until: null, posted: 10, applied: 4, approved: 2, worked: 1 };
  const withMember = (a: unknown) => ({ ...sampleDetailBody(), adhesion, members: [{ ...sampleDetailBody().members[0], adhesion: a }] });

  it("lê o resumo do grupo e os números de cada pessoa (null = ainda não vista)", () => {
    const d = parseVipDetail(withMember(mine));
    expect(d.adhesion?.people.numerator).toBe(3);
    expect(d.members[0].adhesion).toEqual(mine);
    expect(parseVipDetail(withMember(null)).members[0].adhesion).toBeNull();
  });

  it("API antiga: sem os campos, nada de adesão e a lista abre igual", () => {
    const d = parseVipDetail(sampleDetailBody());
    expect(d.adhesion).toBeNull();
    expect(d.members[0].adhesion).toBeUndefined();
  });

  it("número da pessoa fora do contrato não derruba a lista", () => {
    const d = parseVipDetail(withMember({ posted: "muitas" }));
    expect(d.members).toHaveLength(1);
    expect(d.members[0].adhesion).toBeUndefined();
  });
});
