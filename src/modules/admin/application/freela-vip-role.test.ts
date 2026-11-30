import { describe, expect, it } from "vitest";
import { VIP_PERMISSIONS_ANY, vipRoleFromPermissions } from "./freela-vip-role";

const has = (granted: string[]) => (p: string) => granted.includes(p);

describe("vipRoleFromPermissions", () => {
  it("VIP_ADMIN administra, vê PII, não vê antecedentes", () => {
    expect(vipRoleFromPermissions(has(["VIP_ADMIN"]))).toEqual({
      canAdmin: true, canBackground: false, readOnly: false, canApprove: false, canView: true,
    });
  });
  it("VIP_READONLY só lê", () => {
    expect(vipRoleFromPermissions(has(["VIP_READONLY"]))).toEqual({
      canAdmin: false, canBackground: false, readOnly: true, canApprove: false, canView: true,
    });
  });
  it("VIP_BACKGROUND sozinho vê a área e o bloco de antecedentes, sem administrar", () => {
    expect(vipRoleFromPermissions(has(["VIP_BACKGROUND"]))).toEqual({
      canAdmin: false, canBackground: true, readOnly: true, canApprove: false, canView: true,
    });
  });
  it("ADMIN + BACKGROUND = tudo; nenhuma = não vê", () => {
    expect(vipRoleFromPermissions(has(["VIP_ADMIN", "VIP_BACKGROUND"]))).toEqual({
      canAdmin: true, canBackground: true, readOnly: false, canApprove: false, canView: true,
    });
    expect(vipRoleFromPermissions(has([]))).toEqual({
      canAdmin: false, canBackground: false, readOnly: true, canApprove: false, canView: false,
    });
  });
  it("VIP_APPROVE entra na área e aprova, sem administrar nem ver antecedentes", () => {
    expect(vipRoleFromPermissions(has(["VIP_APPROVE"]))).toEqual({
      canAdmin: false, canBackground: false, readOnly: true, canApprove: true, canView: true,
    });
  });
  it("lista de permissões da área", () => {
    expect([...VIP_PERMISSIONS_ANY]).toEqual(["VIP_ADMIN", "VIP_READONLY", "VIP_BACKGROUND", "VIP_APPROVE"]);
  });
});
