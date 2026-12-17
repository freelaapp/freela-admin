import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { memberSchema, type VipAutoRemove, type VipMember, type VipAdhesionSummary, type VipResendAll } from "@/modules/admin/infrastructure/vip-health-api";
import { sampleDetailBody } from "@/modules/admin/infrastructure/vip-health.fixtures";

const h = vi.hoisted(() => ({ resend: vi.fn(), resendAll: vi.fn(), stopAll: vi.fn() }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({ useVipMemberActivity: () => ({ data: undefined }) }));
vi.mock("@/modules/admin/application/use-vip-health", () => ({ useVipHealthMutations: () => ({
    resend: { mutate: h.resend, isPending: false },
    resendAll: { mutate: h.resendAll, isPending: false },
    stopAll: { mutate: h.stopAll, isPending: false },
  }) }));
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

const ALL: VipResendAll = {
  running: null, eligible: 18, tooRecent: 4, maxedOut: 2, blocked: 0, leftToday: 20,
  dailyCap: 20, perHour: 6, minDays: 3, maxInvites: 3, daysNeeded: 1, waitingTomorrow: false,
};

describe("Membros: reenviar convite para todos", () => {
  beforeEach(() => { h.resendAll.mockReset(); h.stopAll.mockReset(); });

  it("parado: botão com a quantidade, e a confirmação explica custo, ritmo, dias e quem fica de fora", () => {
    show({ resendAll: ALL });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar convite para todos (18)" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Vão receber o convite: 18 pessoas. Cada mensagem é paga");
    expect(dialog).toHaveTextContent("até 6 por hora e 20 por dia neste grupo, das 8h às 22h");
    expect(dialog).toHaveTextContent("não ser bloqueado");
    expect(dialog).toHaveTextContent("leva 1 dia");
    expect(dialog).toHaveTextContent("o grupo não chama gente nova");
    expect(dialog).toHaveTextContent("4 pessoas convidadas há menos de 3 dias");
    expect(dialog).toHaveTextContent("2 pessoas que já receberam 3 convites");
    expect(dialog).not.toHaveTextContent("não podem receber");
    expect(h.resendAll).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reenviar convite para todos" }));
    expect(h.resendAll).toHaveBeenCalledTimes(1);
  });

  it("mostra o que saiu agora e o que falta depois de ligar", () => {
    h.resendAll.mockImplementation((_v, o) => { o.onSuccess({ sentNow: 6, remaining: 12, daysNeeded: 2 }); o.onSettled(); });
    show({ resendAll: ALL });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar convite para todos (18)" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reenviar convite para todos" }));
    expect(screen.getByRole("status")).toHaveTextContent("6 convites saíram agora. Faltam 12, que saem aos poucos em até 2 dias.");
  });

  it("WhatsApp desconectado: confirmação desligada, com o motivo", () => {
    show({ resendAll: ALL, whatsappConnected: false });
    fireEvent.click(screen.getByRole("button", { name: /Reenviar convite para todos/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Reenviar convite para todos" })).toBeDisabled();
    expect(within(dialog).getByRole("note")).toHaveTextContent(/desconectado/);
  });

  it("ninguém para reenviar, mas com gente de fora: sem botão, uma linha com o porquê", () => {
    show({ resendAll: { ...ALL, eligible: 0, tooRecent: 3, maxedOut: 0, blocked: 1 } });
    expect(screen.queryByRole("button", { name: /para todos/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Ninguém para reenviar agora: 3 pessoas convidadas há menos de 3 dias; 1 pessoa que não pode receber/)).toBeInTheDocument();
  });

  it("ninguém e ninguém de fora: não mostra nada", () => {
    show({ resendAll: { ...ALL, eligible: 0, tooRecent: 0, maxedOut: 0, blocked: 0 } });
    expect(screen.queryByText(/Ninguém para reenviar/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /para todos/ })).not.toBeInTheDocument();
  });

  it("rodando: situação, ritmo, aviso de amanhã e Parar reenvio com confirmação", () => {
    show({ resendAll: { ...ALL, eligible: 18, running: { startedAt: "2026-12-17T12:00:00Z", startedBy: null, sent: 12 }, waitingTomorrow: true } });
    expect(screen.getByText("Reenvio em andamento: 12 enviados, faltam 18.")).toBeInTheDocument();
    expect(screen.getByText(/Ritmo: até 6 por hora e 20 por dia/)).toBeInTheDocument();
    expect(screen.getByText(/O WhatsApp recusou mensagens hoje. O envio volta amanhã./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reenviar convite para todos/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Parar reenvio" }));
    expect(h.stopAll).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Parar reenvio" }));
    expect(h.stopAll).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["grupo pausado", { paused: true }],
    ["só leitura", { canAdmin: false }],
    ["API antiga", { resendAll: null }],
  ])("%s: sem o bloco", (_l, over) => {
    show({ resendAll: ALL, ...over });
    expect(screen.queryByRole("button", { name: /para todos/ })).not.toBeInTheDocument();
  });
});

const SUMMARY: VipAdhesionSummary = {
  people: { value: 0.5, numerator: 1, denominator: 2, how: "Quem se candidatou ÷ quem viu vaga.", source: "candidaturas do app" },
  help: { posted: "Vagas que saíram no grupo.", applied: "Candidaturas.", approved: "Aprovações.", worked: "Serviços feitos." },
  source: "vagas e candidaturas",
};
const mine = (posted: number, applied: number) => ({ since: "2026-12-01T12:00:00.000Z", until: null, posted, applied, approved: 1, worked: 1 });
const ana = person({ providerGlobalId: "a", name: "Ana", adhesion: mine(10, 2) });
const caio = person({ providerGlobalId: "c", name: "Caio", adhesion: mine(10, 9) });
const dani = person({ providerGlobalId: "d", name: "Dani", adhesion: null });
const order = () => screen.getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent).filter(Boolean);

describe("Membros: adesão ao VIP", () => {
  it("mostra os quatro números de cada pessoa, e 'sem dado ainda' para quem ainda não foi vista", () => {
    show({ members: [ana, dani], adhesion: SUMMARY });
    expect(screen.getByText("1 de 2 pessoas (50%)")).toBeInTheDocument();
    expect(screen.getAllByText("Vagas no grupo").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Se candidatou").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Aprovada").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Executou").length).toBeGreaterThan(1);
    expect(screen.getByText("Adesão: sem dado ainda.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Como contamos: Se candidatou" }));
    expect(screen.getByRole("note")).toHaveTextContent("Candidaturas.");
    expect(screen.getByRole("note")).toHaveTextContent("Fonte: vagas e candidaturas");
  });

  it("ordena por candidaturas e volta para 'Como entraram'", () => {
    show({ members: [ana, dani, caio], adhesion: SUMMARY });
    expect(order()).toEqual(["Ana", "Dani", "Caio"]);
    const select = screen.getByLabelText("Ordem da lista");
    fireEvent.change(select, { target: { value: "MOST_APPLIED" } });
    expect(order()).toEqual(["Caio", "Ana", "Dani"]);
    fireEvent.change(select, { target: { value: "LEAST_APPLIED" } });
    expect(order()).toEqual(["Ana", "Caio", "Dani"]);
    fireEvent.change(select, { target: { value: "ENTRY" } });
    expect(order()).toEqual(["Ana", "Dani", "Caio"]);
  });

  it("API antiga (sem adesão no grupo): nada de números, nem ordem, nem 'sem dado'", () => {
    show({ members: [ana, dani] });
    expect(screen.queryByText("Vagas no grupo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Ordem da lista")).not.toBeInTheDocument();
    expect(screen.queryByText(/sem dado ainda/)).not.toBeInTheDocument();
  });
});
