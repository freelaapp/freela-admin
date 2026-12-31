import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));

import { toast } from "sonner";
import {
  approveReserveRequest,
  listReserveApprovals,
  reserveApprovalOptions,
} from "@/modules/admin/infrastructure/reserve-approvals-api";
import { brt } from "@/modules/admin/application/support-queue.test-fixtures";
import { ApproveOnBehalfDialog } from "../_components/approve-on-behalf-dialog";

const REQUEST = {
  requestId: "q1",
  version: 2,
  status: "EXPIRED",
  trigger: "CALL_OPENED",
  callReason: "PRINCIPAL_WITHDREW",
  title: "Ana não vai mais",
  subject: { candidacyId: "c-ana", firstName: "Ana" },
  suggested: {
    reserveId: "r1",
    candidacyId: "c-bruno",
    name: "Bruno Alves",
    firstName: "Bruno",
    profileImage: null,
    averageRating: 4.8,
    completedServices: 32,
    distanceInKm: 2.1,
    workedHereCount: 2,
    confirmedAvailable: true,
    position: 1,
  },
  vacancy: { title: "Garçom", startTime: "2026-11-24T21:00:00.000Z", endTime: "2026-11-25T02:00:00.000Z" },
  deadlineAt: "2026-11-24T16:30:00.000Z",
  expiredAt: "2026-11-24T16:30:00.000Z",
  createdAt: "2026-11-24T16:10:00.000Z",
  optionsCount: 2,
  decision: null,
  offer: null,
};

const VIEW = {
  requests: [REQUEST],
  policy: null,
  authorizers: [
    { userId: "u1", name: "Carla Mendes", role: "OWNER" },
    { userId: "u2", name: "João Lima", role: "STORE_MEMBER" },
  ],
};

function apiError(status: number, code: string, message: string, extra: object = {}) {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message, ...extra } },
  });
}

function renderDialog(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ApproveOnBehalfDialog vacancyId="v1" requestId="q1" onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

async function fill({ who = "Carla Mendes", how = "Ligação", note = "Carla disse que pode chamar o Bruno" } = {}) {
  fireEvent.click(await screen.findByRole("radio", { name: who }));
  fireEvent.click(screen.getByRole("radio", { name: how }));
  fireEvent.change(screen.getByLabelText(/O que a pessoa disse/), { target: { value: note } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-11-24T14:40:00") });
  vi.mocked(listReserveApprovals).mockResolvedValue(VIEW as never);
});
afterEach(() => vi.useRealTimers());

describe("ApproveOnBehalfDialog (F2, E6)", () => {
  it("mostra título, campos, o que acontece ao aprovar e a ajuda fixa (sem 'Ninguém atendeu')", async () => {
    renderDialog();
    expect(await screen.findByText("Aprovar Bruno em nome da empresa?")).toBeInTheDocument();
    expect(screen.getByText("Quem da empresa autorizou? *")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Carla Mendes" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "João Lima" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Outra pessoa" })).toBeInTheDocument();
    expect(screen.getByText("Como? *")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Ligação" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "WhatsApp" })).toBeInTheDocument();
    expect(screen.getByText("Horário da conversa")).toBeInTheDocument();
    expect(screen.getByText("Ao aprovar:")).toBeInTheDocument();
    expect(screen.getByText("Bruno recebe o convite agora e tem até 14h55 para aceitar.")).toBeInTheDocument();
    expect(screen.getByText("A empresa recebe um aviso.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Só aprove se alguém da empresa autorizou. Ninguém atendeu? Use Registrar contato e tente de novo. O sistema não escolhe ninguém sozinho.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Ninguém atendeu$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Ninguém atendeu/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Escolher outra opção" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeInTheDocument();
  });

  it("só habilita Aprovar com quem autorizou, como e o que a pessoa disse (5 letras)", async () => {
    renderDialog();
    const approve = await screen.findByRole("button", { name: "Aprovar Bruno" });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription(
      "Falta dizer: quem autorizou, como, o que a pessoa disse.",
    );
    await fill({ note: "ok" });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription("Falta dizer: o que a pessoa disse.");
    fireEvent.change(screen.getByLabelText(/O que a pessoa disse/), { target: { value: "Carla autorizou" } });
    expect(approve).toBeEnabled();
    expect(screen.queryByText(/^Falta dizer/)).toBeNull();
  });

  it("no rodapé, só Voltar e Aprovar: com o teclado aberto sobra espaço para os campos", async () => {
    renderDialog();
    const footer = (await screen.findByRole("button", { name: "Aprovar Bruno" })).parentElement!;
    expect(within(footer).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Voltar",
      "Aprovar Bruno",
    ]);
    expect(
      within(screen.getByTestId("approve-dialog-body")).getByRole("button", {
        name: "Escolher outra opção",
      }),
    ).toBeInTheDocument();
  });

  it("'Outra pessoa' pede o nome; sem ele não aprova", async () => {
    renderDialog();
    await fill({ who: "Outra pessoa" });
    const approve = screen.getByRole("button", { name: "Aprovar Bruno" });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription("Falta dizer: o nome de quem autorizou.");
    fireEvent.change(screen.getByLabelText("Nome de quem autorizou"), { target: { value: "Rita Souza" } });
    expect(approve).toBeEnabled();
  });

  it("registro: mostra 'aprovado por você em nome de Carla, por ligação 14h35' conforme o horário", async () => {
    renderDialog();
    await fill();
    fireEvent.change(screen.getByLabelText("Horário da conversa"), { target: { value: "14:35" } });
    expect(
      screen.getByText("Fica registrado: aprovado por você em nome de Carla, por ligação 14h35."),
    ).toBeInTheDocument();
  });

  it("aprova: manda o corpo do contrato (version, autorizador, canal, hora e motivo) e fecha com o toast", async () => {
    vi.mocked(approveReserveRequest).mockResolvedValue({ ...REQUEST, caseClosed: true } as never);
    const onClose = renderDialog();
    await fill();
    fireEvent.change(screen.getByLabelText("Horário da conversa"), { target: { value: "14:35" } });
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    await waitFor(() => expect(approveReserveRequest).toHaveBeenCalled());
    expect(approveReserveRequest).toHaveBeenCalledWith("v1", "q1", {
      version: 2,
      candidacyId: null,
      authorizedByUserId: "u1",
      authorizedByName: null,
      channel: "CALL",
      authorizedAt: brt("2026-11-24T14:35:00").toISOString(),
      note: "Carla disse que pode chamar o Bruno",
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Aprovado em nome de Carla Mendes. Bruno recebeu o convite."),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("'Outra pessoa': manda só o nome, sem userId", async () => {
    vi.mocked(approveReserveRequest).mockResolvedValue({ ...REQUEST } as never);
    renderDialog();
    await fill({ who: "Outra pessoa", how: "WhatsApp" });
    fireEvent.change(screen.getByLabelText("Nome de quem autorizou"), { target: { value: "Rita Souza" } });
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    await waitFor(() => expect(approveReserveRequest).toHaveBeenCalled());
    expect(vi.mocked(approveReserveRequest).mock.calls[0][2]).toMatchObject({
      authorizedByUserId: null,
      authorizedByName: "Rita Souza",
      channel: "WHATSAPP",
      authorizedAt: null,
    });
  });

  it("Escolher outra opção: lista as opções, troca o nome do botão e manda o candidacyId", async () => {
    vi.mocked(reserveApprovalOptions).mockResolvedValue({
      requestId: "q1",
      version: 2,
      items: [
        { candidacyId: "c-bruno", reserveId: "r1", name: "Bruno Alves", firstName: "Bruno", suggested: true, source: "RESERVE", averageRating: 4.8, completedServices: 32, distanceInKm: 2.1, workedHereCount: 2, profileImage: null },
        { candidacyId: "c-davi", reserveId: null, name: "Davi Melo", firstName: "Davi", suggested: false, source: "QUEUE", averageRating: 4.5, completedServices: 9, distanceInKm: 3.4, workedHereCount: 0, profileImage: null },
      ],
    } as never);
    vi.mocked(approveReserveRequest).mockResolvedValue({ ...REQUEST } as never);
    renderDialog();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Escolher outra opção" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Davi Melo/ }));
    expect(screen.getByText("Aprovar Davi em nome da empresa?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Davi" }));
    await waitFor(() => expect(approveReserveRequest).toHaveBeenCalled());
    expect(vi.mocked(approveReserveRequest).mock.calls[0][2]).toMatchObject({ candidacyId: "c-davi" });
  });

  it("pedido SUGGESTION: não promete convite, nem no bloco nem no toast", async () => {
    vi.mocked(listReserveApprovals).mockResolvedValue({
      ...VIEW,
      requests: [{ ...REQUEST, trigger: "SUGGESTION", subject: null, title: "Suplente sugerido" }],
    } as never);
    vi.mocked(approveReserveRequest).mockResolvedValue({ ...REQUEST, trigger: "SUGGESTION" } as never);
    renderDialog();
    expect(
      await screen.findByText("Bruno fica aprovado como suplente. Se alguém sair, a chamada sai na hora."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/recebe o convite/)).not.toBeInTheDocument();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Aprovado em nome de Carla Mendes. Bruno fica aprovado como suplente."),
    );
  });

  it("resposta com `next`: o toast diz que o aprovado não pôde receber o convite", async () => {
    vi.mocked(approveReserveRequest).mockResolvedValue({ ...REQUEST, next: { requestId: "q2" } } as never);
    renderDialog();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Aprovado em nome de Carla Mendes. Bruno não pôde receber o convite agora e o sistema pediu o OK do próximo.",
      ),
    );
  });

  it("422 APPROVAL_OPTION_INVALID com a lista fechada: o aviso aparece e a lista abre", async () => {
    vi.mocked(reserveApprovalOptions).mockResolvedValue({
      requestId: "q1",
      version: 2,
      items: [
        { candidacyId: "c-bruno", reserveId: "r1", name: "Bruno Alves", firstName: "Bruno", suggested: true, source: "RESERVE", averageRating: 4.8, completedServices: 32, distanceInKm: 2.1, workedHereCount: 2, profileImage: null },
        { candidacyId: "c-davi", reserveId: null, name: "Davi Melo", firstName: "Davi", suggested: false, source: "QUEUE", averageRating: 4.5, completedServices: 9, distanceInKm: 3.4, workedHereCount: 0, profileImage: null },
      ],
    } as never);
    vi.mocked(approveReserveRequest).mockRejectedValue(
      apiError(422, "APPROVAL_OPTION_INVALID", "x", { fields: { candidacyId: "Essa pessoa não está mais nas opções." } }),
    );
    renderDialog();
    await fill();
    const toggle = screen.getByRole("button", { name: "Escolher outra opção" });
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByRole("radio", { name: /Davi Melo/ }));
    fireEvent.click(toggle); // fecha a lista com a escolha guardada
    expect(screen.queryByRole("radiogroup", { name: "Outras opções" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Davi" }));
    expect(await screen.findByText("Essa pessoa não está mais nas opções.")).toBeInTheDocument();
    expect(await screen.findByRole("radiogroup", { name: "Outras opções" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprovar Bruno" })).toBeInTheDocument();
  });

  it("409: a empresa respondeu antes; mostra quem aprovou e não deixa aprovar de novo", async () => {
    vi.mocked(approveReserveRequest).mockRejectedValue(
      apiError(409, "APPROVAL_CHANGED_MEANWHILE", "mudou", {
        details: {
          status: "APPROVED",
          decidedByKind: "CONTRACTOR",
          decidedByName: "Carla Mendes",
          decidedAt: brt("2026-11-24T14:33:00").toISOString(),
          chosenFirstName: "Bruno",
        },
      }),
    );
    renderDialog();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    expect(
      await screen.findByText("A empresa respondeu agora há pouco: Carla aprovou Bruno às 14h33. Nada a fazer."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aprovar Bruno" })).toBeDisabled();
  });

  it("422 com fields: o erro aparece junto do campo e o que foi digitado continua", async () => {
    vi.mocked(approveReserveRequest).mockRejectedValue(
      apiError(422, "APPROVAL_NOTE_REQUIRED", "x", { fields: { note: "Conte o que a empresa disse (de 5 a 500 letras)." } }),
    );
    renderDialog();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    expect(await screen.findByText("Conte o que a empresa disse (de 5 a 500 letras).")).toBeInTheDocument();
    expect(screen.getByLabelText(/O que a pessoa disse/)).toHaveValue("Carla disse que pode chamar o Bruno");
  });

  it("erro genérico: mensagem de que o digitado continua aqui", async () => {
    vi.mocked(approveReserveRequest).mockRejectedValue(new Error("rede"));
    renderDialog();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar Bruno" }));
    expect(
      await screen.findByText("Não foi possível aprovar. O que você digitou continua aqui. Tente de novo."),
    ).toBeInTheDocument();
  });

  it("o corpo rola e o rodapé fica à vista, com ou sem o teclado do celular", async () => {
    renderDialog();
    const body = (await screen.findByTestId("approve-dialog-body")) as HTMLElement;
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
    await fill();
    const frame = screen.getByRole("dialog", { name: "Aprovar em nome da empresa" });
    expect(frame.className).toContain("max-h-[calc(var(--dialog-h,100dvh)-1.5rem)]");
    const buttons = ["Aprovar Bruno", "Voltar"].map((name) => screen.getByRole("button", { name }));
    for (const button of buttons) {
      expect(body).not.toContainElement(button);
      expect(button).toHaveClass("min-h-11");
    }
    // Branco sobre mostarda não dá para ler: a ação principal é preta.
    expect(buttons[0]).toHaveClass("bg-[#1d1d1b]");
  });

  it("pedido que já não existe (API sem a chave): avisa e só deixa Voltar", async () => {
    vi.mocked(listReserveApprovals).mockResolvedValue({ requests: [], policy: null, authorizers: [] });
    renderDialog();
    expect(await screen.findByText(/Não há pedido de OK aberto para esta vaga/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Aprovar/ })).not.toBeInTheDocument();
  });
});
