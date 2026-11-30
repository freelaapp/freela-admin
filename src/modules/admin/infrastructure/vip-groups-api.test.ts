import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, put, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post, put, delete: del }),
}));

import {
  addVipGroupMember,
  applyVipGroupDetails,
  deleteVipGroup,
  ensureVipGroup,
  getVipDescriptionTemplate,
  saveVipDescriptionTemplate,
  getVipGroupDetail,
  getVipGroups,
  markVipMemberRemovedOnWhatsapp,
  removeVipGroupMember,
  searchVipGroupProviders,
  syncVipGroup,
} from "./vip-groups-api";

describe("vip-groups-api", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    del.mockReset();
  });

  it("lista lojas com filtro aparado e devolve [] sem data", async () => {
    get.mockResolvedValueOnce({ data: { data: [{ contractorUserId: "loja-1" }] } });
    await expect(getVipGroups("  coco ")).resolves.toEqual([{ contractorUserId: "loja-1" }]);
    expect(get).toHaveBeenCalledWith("", { params: { search: "coco" } });

    get.mockResolvedValueOnce({ data: {} });
    await expect(getVipGroups()).resolves.toEqual([]);
    expect(get).toHaveBeenLastCalledWith("", { params: {} });
  });

  it("busca freelas", async () => {
    get.mockResolvedValueOnce({ data: { data: [{ providerGlobalId: "pg-1" }] } });
    await expect(searchVipGroupProviders("ana")).resolves.toEqual([{ providerGlobalId: "pg-1" }]);
    expect(get).toHaveBeenCalledWith("/providers", { params: { search: "ana" } });
  });

  it("detalhe, criar grupo e sincronizar", async () => {
    get.mockResolvedValueOnce({ data: { data: { contractorUserId: "loja-1", members: [] } } });
    post.mockResolvedValueOnce({ data: { data: { status: "ACTIVE" }, details: { warnings: [] } } });
    post.mockResolvedValueOnce({ data: { data: { attempted: 1, added: 1, failed: 0 } } });

    await expect(getVipGroupDetail("loja-1")).resolves.toEqual({ contractorUserId: "loja-1", members: [] });
    await expect(ensureVipGroup("loja-1")).resolves.toEqual({
      group: { status: "ACTIVE" },
      details: { warnings: [] },
    });
    await expect(syncVipGroup("loja-1")).resolves.toEqual({ attempted: 1, added: 1, failed: 0 });

    expect(get).toHaveBeenCalledWith("/loja-1/members");
    expect(post).toHaveBeenNthCalledWith(1, "/loja-1/ensure", { adminPhones: [] });
    expect(post).toHaveBeenNthCalledWith(2, "/loja-1/sync");
  });

  it("adicionar, remover e marcar feito", async () => {
    post.mockResolvedValue({ data: { data: { id: "m1" } } });
    del.mockResolvedValue({ data: { data: { id: "m1" } } });

    await addVipGroupMember("loja-1", "pg-1");
    await removeVipGroupMember("loja-1", "pg-1");
    await markVipMemberRemovedOnWhatsapp("loja-1", "pg-1");

    expect(post).toHaveBeenNthCalledWith(1, "/loja-1/members", { providerGlobalId: "pg-1" });
    expect(del).toHaveBeenCalledWith("/loja-1/members/pg-1");
    expect(post).toHaveBeenNthCalledWith(2, "/loja-1/members/pg-1/removed-on-whatsapp");
  });

  it("criar grupo sem details (API antiga) devolve details null; manda admins extras", async () => {
    post.mockResolvedValueOnce({ data: { data: { status: "ACTIVE" } } });
    await expect(ensureVipGroup("loja-1", ["11988887777"])).resolves.toEqual({
      group: { status: "ACTIVE" },
      details: null,
    });
    expect(post).toHaveBeenCalledWith("/loja-1/ensure", { adminPhones: ["11988887777"] });
  });

  it("aplicar descrição e admins de novo", async () => {
    post.mockResolvedValueOnce({ data: { data: { warnings: ["x"] } } });
    await expect(applyVipGroupDetails("loja-1")).resolves.toEqual({ warnings: ["x"] });
    expect(post).toHaveBeenCalledWith("/loja-1/apply-details", { adminPhones: [] });
  });

  it("excluir grupo manda o nome digitado no corpo do DELETE", async () => {
    del.mockResolvedValueOnce({ data: { data: { removedMembers: 2, botLeft: true, warning: null } } });
    await expect(deleteVipGroup("loja-1", "VIP Loja")).resolves.toEqual({
      removedMembers: 2,
      botLeft: true,
      warning: null,
    });
    expect(del).toHaveBeenCalledWith("/loja-1", { data: { confirmName: "VIP Loja" } });
  });

  it("modelo da descrição: ler e salvar", async () => {
    get.mockResolvedValueOnce({ data: { data: { template: "t", isDefault: true } } });
    put.mockResolvedValueOnce({ data: { data: { template: "novo", isDefault: false } } });
    await expect(getVipDescriptionTemplate()).resolves.toEqual({ template: "t", isDefault: true });
    await expect(saveVipDescriptionTemplate("novo")).resolves.toEqual({ template: "novo", isDefault: false });
    expect(get).toHaveBeenCalledWith("/description-template");
    expect(put).toHaveBeenCalledWith("/description-template", { template: "novo" });
  });
});
