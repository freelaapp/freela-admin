import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { memberSchema, type VipAutoRemove, type VipMember } from "@/modules/admin/infrastructure/vip-health-api";
import { sampleDetailBody } from "@/modules/admin/infrastructure/vip-health.fixtures";

const h = vi.hoisted(() => ({ resend: vi.fn() }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({ useVipMemberActivity: () => ({ data: undefined }) }));
vi.mock("@/modules/admin/application/use-vip-health", () => ({ useVipHealthMutations: () => ({ resend: { mutate: h.resend, isPending: false } }) }));
vi.mock("@/modules/admin/application/use-vip-groups", () => ({
  useVipGroupMutations: () => ({ remove: { mutate: vi.fn(), isPending: false }, markRemoved: { mutate: vi.fn(), isPending: false } }),
}));
vi.mock("../add-vip-dialog", () => ({ AddVipDialog: () => null }));

import { MembersSection } from "./members-section";

const person = (over: Partial<VipMember>): VipMember => memberSchema.parse({ ...sampleDetailBody().members[0], ...over });
const OFF: VipAutoRemove = { enabled: false, leaving: [] };
const invited = person({ providerGlobalId: "p2", name: "Bia", state: "INVITED", joinedAt: null });

function show(over: Partial<React.ComponentProps<typeof MembersSection>> = {}) {
  return render(
    <MembersSection
      contractorUserId="u1"
      groupName="VIP Spoleto"
      members={[person({}), invited]}
      canAdmin
      whatsappConnected
      autoRemove={OFF}
      minRating={4.5}
      initialFilter="ALL"
      hasPeople
      onCall={vi.fn()}
      {...over}
    />,
  );
}

describe("Membros: reenviar convite", () => {
  beforeEach(() => h.resend.mockReset());

  it("só aparece em quem está convidado, e pede confirmação antes de mandar", () => {
    show();
    const buttons = screen.getAllByRole("button", { name: /Reenviar convite/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("Reenviar convite para Bia");
    fireEvent.click(buttons[0]);
    expect(h.resend).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Bia recebe agora uma mensagem no WhatsApp com o link do grupo VIP Spoleto/)).toBeInTheDocument();
    expect(within(dialog).getByText(/A mensagem é paga, conta no limite de convites de hoje/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reenviar convite" }));
    expect(h.resend).toHaveBeenCalledWith("p2", expect.anything());
  });

  it("WhatsApp desconectado: o botão da confirmação fica desligado, com o motivo", () => {
    show({ whatsappConnected: false });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar convite para Bia" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Reenviar convite" })).toBeDisabled();
    expect(within(dialog).getByRole("note")).toHaveTextContent(/desconectado/);
  });

  it.each([
    ["grupo pausado", { paused: true }],
    ["só leitura", { canAdmin: false }],
    ["API antiga, sem a rota", { autoRemove: null }],
  ])("%s: sem botão", (_l, over) => {
    show(over);
    expect(screen.queryByRole("button", { name: /Reenviar convite/ })).not.toBeInTheDocument();
  });
});

describe("Membros: saída automática", () => {
  it("desligada: mostra quem sairia, com o motivo de cada um", () => {
    show({ autoRemove: { enabled: false, leaving: [{ providerGlobalId: "p1", name: "Ana Souza", reason: "Faltou a uma vaga em 14/12/2026" }] } });
    const box = screen.getByRole("region", { name: "Saída automática" });
    expect(box).toHaveTextContent("Saída automática desligada");
    expect(box).toHaveTextContent("abaixo de 4,5 (a nota mínima do grupo). Se ligar, 1 pessoa sai agora:");
    expect(box).toHaveTextContent("Ana Souza: Faltou a uma vaga em 14/12/2026");
  });

  it("quem saiu pela regra mostra o motivo, e o texto diz quem tira do WhatsApp", () => {
    const out = person({ state: "REMOVE_PENDING", removalReason: "Média 4,20 em 5 avaliações, abaixo da nota mínima 4,5 do grupo" });
    const team = person({ providerGlobalId: "p3", name: "Caio", state: "REMOVE_PENDING" });
    const { rerender } = show({ members: [out, team], autoRemove: { enabled: true, leaving: [] } });
    expect(screen.getByText("Saiu pela regra de falta ou nota: Média 4,20 em 5 avaliações, abaixo da nota mínima 4,5 do grupo.")).toBeInTheDocument();
    expect(screen.getByText(/O sistema tira esta pessoa do WhatsApp sozinho/)).toBeInTheDocument();
    expect(screen.getAllByText("Tire esta pessoa no WhatsApp pelo celular e depois toque em Feito.")).toHaveLength(1);
    rerender(<div />);
    show({ members: [out, team] }); // desligada depois: volta a ser à mão para os dois
    expect(screen.getAllByText("Tire esta pessoa no WhatsApp pelo celular e depois toque em Feito.")).toHaveLength(2);
  });

  it("grupo pausado ou API antiga: sem a caixa", () => {
    show({ paused: true });
    show({ autoRemove: null });
    expect(screen.queryByRole("region", { name: "Saída automática" })).not.toBeInTheDocument();
  });
});
