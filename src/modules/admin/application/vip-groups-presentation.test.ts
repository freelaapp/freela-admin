import { describe, expect, it } from "vitest";
import {
  VIP_EMPTY_LIST_WARNING,
  VIP_GROUP_STATUS_LABELS,
  VIP_WHATSAPP_STATE_LABELS,
  isValidAdminPhone,
  parseAdminPhonesInput,
  toggleStoreSelection,
  vipAddResultMessage,
  vipGroupStoresLabel,
  vipSelectionSummary,
  vipCreateResultMessage,
  vipDeleteNameMatches,
  vipDeleteExplainerItems,
  vipDistinctGroupRows,
  vipDeleteResultMessage,
  vipDeleteWarning,
  vipEmptyListWarning,
  vipEnsureResultMessage,
  vipGroupActionLabel,
  vipGroupStatusVariant,
  vipMembersPendingAdd,
  vipRemoveResultMessage,
  vipStorePendingSummary,
  vipMembersInvited,
  vipSyncResultMessage,
  vipWhatsappStateVariant,
} from "./vip-groups-presentation";

describe("vip-groups-presentation", () => {
  it("rótulos e cores do status do grupo", () => {
    expect(VIP_GROUP_STATUS_LABELS).toEqual({ NONE: "Sem grupo", PENDING: "Pendente", ACTIVE: "Ativo", FAILED: "Falhou" });
    expect(vipGroupStatusVariant("ACTIVE")).toBe("success");
    expect(vipGroupStatusVariant("FAILED")).toBe("destructive");
    expect(vipGroupStatusVariant("PENDING")).toBe("warning");
    expect(vipGroupStatusVariant("NONE")).toBe("outline");
  });

  it("rótulos e cores do estado no WhatsApp", () => {
    expect(VIP_WHATSAPP_STATE_LABELS.REMOVE_PENDING).toBe("Remover no WhatsApp");
    expect(vipWhatsappStateVariant("IN_GROUP")).toBe("success");
    expect(vipWhatsappStateVariant("FAILED")).toBe("destructive");
    expect(vipWhatsappStateVariant("PENDING")).toBe("warning");
  });

  it("resumo de pendências da loja", () => {
    expect(vipStorePendingSummary({ pendingAdd: 0, pendingRemove: 0 })).toBe("Tudo em dia");
    expect(vipStorePendingSummary({ pendingAdd: 1, pendingRemove: 0 })).toBe("1 fora do grupo");
    expect(vipStorePendingSummary({ pendingAdd: 3, pendingRemove: 2 })).toBe("3 fora do grupo · 2 para remover no WhatsApp");
  });

  it("lista vazia avisa que as vagas estão públicas", () => {
    expect(vipEmptyListWarning(0)).toBe(VIP_EMPTY_LIST_WARNING);
    expect(VIP_EMPTY_LIST_WARNING).toBe("Lista vazia: as vagas desta loja estão públicas.");
    expect(vipEmptyListWarning(4)).toBeNull();
  });

  it("botão de criar grupo por status", () => {
    expect(vipGroupActionLabel("NONE")).toBe("Criar grupo");
    expect(vipGroupActionLabel("FAILED")).toBe("Tentar criar de novo");
    expect(vipGroupActionLabel("PENDING")).toBe("Tentar criar de novo");
    expect(vipGroupActionLabel("ACTIVE")).toBeNull();
  });

  it("conta membros fora do grupo (PENDING/FAILED)", () => {
    expect(
      vipMembersPendingAdd([
        { whatsappState: "IN_GROUP" },
        { whatsappState: "PENDING" },
        { whatsappState: "FAILED" },
      ]),
    ).toBe(2);
  });

  it("freela banido fora do grupo não conta como pendente (o sync da API o pula)", () => {
    expect(
      vipMembersPendingAdd([
        { whatsappState: "PENDING", providerActive: true },
        { whatsappState: "PENDING", providerActive: false },
        { whatsappState: "FAILED", providerActive: false },
        { whatsappState: "IN_GROUP", providerActive: false },
      ]),
    ).toBe(1);
  });

  it("mensagens de resultado", () => {
    expect(vipEnsureResultMessage({ status: "ACTIVE", lastError: null })).toEqual({ ok: true, text: "Grupo VIP ativo." });
    expect(vipEnsureResultMessage({ status: "FAILED", lastError: "Bot desconectado" })).toEqual({
      ok: false,
      text: "Grupo não criado: Bot desconectado",
    });
    expect(vipEnsureResultMessage({ status: "FAILED", lastError: null })).toEqual({
      ok: false,
      text: "Grupo não criado: erro no WhatsApp",
    });
    expect(vipSyncResultMessage({ attempted: 0, added: 0, failed: 0 })).toBe(
      "Ninguém para adicionar agora. Quem foi convidado e ainda não entrou continua aguardando.",
    );
    // Achado 5: só a reconferência de convites (nada novo para adicionar) não pode virar "ninguém pendente".
    expect(vipSyncResultMessage({ attempted: 0, added: 0, failed: 0, confirmed: 2 })).toBe("2 convidados entraram no grupo.");
    expect(vipSyncResultMessage({ attempted: 1, added: 1, failed: 0, confirmed: 1 })).toBe(
      "1 de 1 adicionados ao grupo. 1 convidado entrou no grupo.",
    );
    expect(vipMembersInvited([{ whatsappState: "INVITED" }, { whatsappState: "IN_GROUP" }, { whatsappState: "INVITED", providerActive: false }])).toBe(1);
    expect(vipSyncResultMessage({ attempted: 3, added: 2, failed: 1 })).toBe("2 de 3 adicionados ao grupo. Veja o erro de quem ficou de fora.");
    expect(vipSyncResultMessage({ attempted: 2, added: 2, failed: 0 })).toBe("2 de 2 adicionados ao grupo.");
    expect(vipAddResultMessage({ whatsappState: "IN_GROUP" })).toBe("VIP adicionado e colocado no grupo.");
    expect(vipAddResultMessage({ whatsappState: "PENDING" })).toBe("VIP adicionado à lista (ainda fora do grupo do WhatsApp).");
    expect(vipRemoveResultMessage({ whatsappState: "REMOVE_PENDING" })).toBe(
      "Tirado da lista. Falta remover no grupo do WhatsApp e marcar “Feito”.",
    );
    expect(vipRemoveResultMessage({ whatsappState: "PENDING" })).toBe("Tirado da lista.");
  });
});

describe("vip-groups-presentation — descrição, admins e excluir (Freela VIP v2)", () => {
  it("campo de admins: separa por vírgula, ponto e vírgula ou linha e fica só com dígitos", () => {
    expect(parseAdminPhonesInput("(11) 98888-7777, 11977776666;\n5511966665555\n")).toEqual([
      "11988887777",
      "11977776666",
      "5511966665555",
    ]);
    expect(parseAdminPhonesInput("  ")).toEqual([]);
  });

  it("número de admin válido tem DDD + 8 ou 9 dígitos, com ou sem 55", () => {
    expect(isValidAdminPhone("11988887777")).toBe(true);
    expect(isValidAdminPhone("1133334444")).toBe(true);
    expect(isValidAdminPhone("5511988887777")).toBe(true);
    expect(isValidAdminPhone("123")).toBe(false);
    expect(isValidAdminPhone("988887777")).toBe(false);
  });

  it("criar: ok sem avisos, ok com avisos e falha do grupo", () => {
    const ok = { status: "ACTIVE" as const, lastError: null };
    expect(vipCreateResultMessage(ok, { warnings: [], description: "", manualDescription: null, admins: [] })).toEqual({
      ok: true,
      text: "Grupo VIP criado com descrição e admins.",
      warnings: [],
    });
    const warned = vipCreateResultMessage(ok, { warnings: ["a"], description: "", manualDescription: null, admins: [] });
    expect(warned).toEqual({ ok: true, text: "Grupo VIP criado, com avisos.", warnings: ["a"] });
    expect(vipCreateResultMessage({ status: "FAILED", lastError: "sem número" }, null)).toEqual({
      ok: false,
      text: "Grupo não criado: sem número",
      warnings: [],
    });
  });

  it("excluir: texto com quantos saíram e o aviso do bot", () => {
    expect(vipDeleteResultMessage({ removedMembers: 1, botLeft: true, warning: null })).toContain("1 pessoa saiu");
    expect(vipDeleteResultMessage({ removedMembers: 3, botLeft: true, warning: null })).toContain("3 pessoas saíram");
    expect(vipDeleteResultMessage({ removedMembers: 0, botLeft: false, warning: "Saia pelo celular." })).toBe(
      "Grupo VIP excluído. As vagas só VIP voltaram a ser públicas.",
    );
    // Achado 4: o aviso do bot não vai dentro do toast de sucesso (some em segundos); fica à parte.
    expect(vipDeleteWarning({ removedMembers: 0, botLeft: false, warning: "Saia pelo celular." })).toBe("Saia pelo celular.");
    expect(vipDeleteWarning({ removedMembers: 2, botLeft: true, warning: null })).toBeNull();
  });

  it("achado 4: o aviso de excluir diz que o grupo continua no WhatsApp e que vale para todas as lojas", () => {
    const um = vipDeleteExplainerItems(["Loja A"]).join(" ");
    expect(um).toContain("continua no WhatsApp com quem está nele");
    expect(um).toContain("desta loja");
    const dois = vipDeleteExplainerItems(["Loja A", "Loja B"]).join(" ");
    expect(dois).toContain("grupo inteiro");
    expect(dois).toContain("Loja A, Loja B");
    expect(dois).not.toMatch(/demiss|multa|sal[aá]rio|patr[aã]o|subordina/i);
  });

  it("confirmação de exclusão: nome igual, sem diferença de caixa ou espaços; vazio nunca confere", () => {
    expect(vipDeleteNameMatches("  vip   coco BAMBU ", "VIP Coco Bambu")).toBe(true);
    expect(vipDeleteNameMatches("VIP Coco", "VIP Coco Bambu")).toBe(false);
    expect(vipDeleteNameMatches("", "")).toBe(false);
  });
});

describe("grupo de 1+ lojas", () => {
  it("toggleStoreSelection mantém a ordem de escolha", () => {
    expect(toggleStoreSelection([], "a")).toEqual(["a"]);
    expect(toggleStoreSelection(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleStoreSelection(["a", "b"], "a")).toEqual(["b"]);
  });
  it("vipGroupStoresLabel lista as lojas do grupo; sem grupo, a própria loja", () => {
    expect(vipGroupStoresLabel({ storeName: "A", groupStores: [{ storeName: "A" }, { storeName: "B" }] })).toBe("A, B");
    expect(vipGroupStoresLabel({ storeName: "A", groupStores: [] })).toBe("A");
    expect(vipGroupStoresLabel({ storeName: "A" })).toBe("A");
  });
  it("vipSelectionSummary explica o que será criado", () => {
    expect(vipSelectionSummary(0)).toMatch(/pelo menos uma/);
    expect(vipSelectionSummary(1)).toBe("Grupo de 1 loja.");
    expect(vipSelectionSummary(3)).toMatch(/3 lojas.*principal/);
  });
});

describe("achado 6: um grupo de várias lojas aparece uma vez", () => {
  const stores = [
    { contractorUserId: "j", storeName: "Jundiaí" },
    { contractorUserId: "c", storeName: "Campinas" },
    { contractorUserId: "v", storeName: "Valinhos" },
  ];
  const row = (id: string, groupId: string | null, groupStores = stores) => ({ contractorUserId: id, groupId, groupStores });

  it("3 lojas do mesmo grupo viram 1 linha (a da principal); sem grupo e outro grupo ficam", () => {
    const rows = [row("c", "g1"), row("j", "g1"), row("v", "g1"), row("x", null, []), row("y", "g2", [{ contractorUserId: "y", storeName: "Y" }])];
    const out = vipDistinctGroupRows(rows);
    expect(out.map((r) => r.contractorUserId)).toEqual(["j", "x", "y"]);
  });

  it("sem a principal na lista (filtro), a primeira que apareceu representa o grupo", () => {
    expect(vipDistinctGroupRows([row("c", "g1"), row("v", "g1")]).map((r) => r.contractorUserId)).toEqual(["c"]);
  });
});
