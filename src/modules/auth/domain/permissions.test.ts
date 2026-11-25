import { describe, expect, it } from "vitest";
import {
  ADMIN_PERMISSIONS,
  ADMIN_PERMISSION_LABELS,
  RECORDS_PERMISSION,
  adminPermissionLabel,
} from "./permissions";

describe("permissões do painel — risco trabalhista F4 (A3)", () => {
  it("RECORDS tem o rótulo 'Registros de prova'", () => {
    expect(RECORDS_PERMISSION).toBe("RECORDS");
    expect(ADMIN_PERMISSION_LABELS.RECORDS).toBe("Registros de prova");
  });

  it("RECORDS fica fora do fallback da tela de admins (só existe com a chave, pela API)", () => {
    expect((ADMIN_PERMISSIONS as readonly string[]).includes("RECORDS")).toBe(false);
  });

  it("ORIENTATION usa o vocabulário neutro, sem 'aula'", () => {
    expect(ADMIN_PERMISSION_LABELS.ORIENTATION).toBe("Orientação de uso");
    expect(ADMIN_PERMISSION_LABELS.ORIENTATION).not.toMatch(/aula/i);
  });

  it("o rótulo do catálogo da API vence o fallback", () => {
    const catalog = [
      { key: "ORIENTATION", label: "Orientação de uso" },
      { key: "RECORDS", label: "Registros de prova (API)" },
    ];
    expect(adminPermissionLabel("RECORDS", catalog)).toBe("Registros de prova (API)");
  });

  it("código desconhecido não quebra: volta a própria chave", () => {
    expect(adminPermissionLabel("AREA_NOVA_DA_API", [])).toBe("AREA_NOVA_DA_API");
    expect(adminPermissionLabel("AREA_NOVA_DA_API", null)).toBe("AREA_NOVA_DA_API");
  });

  it("sem catálogo, o fallback local", () => {
    expect(adminPermissionLabel("COMPANIES")).toBe("Empresas");
  });
});
