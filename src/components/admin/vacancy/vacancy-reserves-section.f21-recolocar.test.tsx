import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { VacancyReservesSection } from "./vacancy-reserves-section";
import type {
  VacancyReserveChange,
  VacancyReservesView,
} from "@/modules/admin/infrastructure/admin-api";
import { listReserveApprovals } from "@/modules/admin/infrastructure/reserve-approvals-api";

/**
 * F2.1, ruling de completude de 25/11: o "Recolocar como suplente" do Admin é o suporte escolhendo
 * no lugar da empresa. Com a chave da F2 ligada, a API responde 422 SUPPORT_AUTHORIZATION_REQUIRED
 * sem quem da empresa autorizou; a tela abre o diálogo e reenvia a MESMA linha da saída com
 * `authorization`. Sem o 422 (chave desligada ou API de antes), o pedido sai como sempre.
 */
const api = vi.hoisted(() => ({
  getVacancyReserves: vi.fn(),
  adminOpenReserveCall: vi.fn(),
  adminCancelReserveCall: vi.fn(),
  adminReplaceReserves: vi.fn(),
  adminReinstateReserve: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
  adminOpenReserveCall: api.adminOpenReserveCall,
  adminCancelReserveCall: api.adminCancelReserveCall,
  adminReplaceReserves: api.adminReplaceReserves,
  adminReinstateReserve: api.adminReinstateReserve,
}));

vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const reserva = (id: string, name: string, position: number) => ({
  candidacyId: id,
  name,
  averageRating: 4.8,
  city: "Jundiaí",
  matchScore: 92,
  reserveId: `r-${id}`,
  position,
  status: "HELD",
  designatedBy: "ADMIN",
});

const saida = (
  over: Partial<VacancyReserveChange> & Pick<VacancyReserveChange, "candidacyId" | "name" | "status">,
): VacancyReserveChange => ({
  reserveId: `r-${over.candidacyId}-${over.status}`,
  position: 1,
  callId: "call-1",
  designatedBy: "CONTRACTOR",
  designatedByLabel: "rafael@bardoze.com",
  designatedAt: "2026-11-17T21:38:00.000Z",
  releaseReason: null,
  releasedBy: null,
  releasedByLabel: null,
  releasedAt: null,
  reinstatedAt: null,
  ...over,
});

/** As duas suplentes deixaram vencer ou não puderam; lista vazia, sem chamada, com titular. */
const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-10-31T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [],
  candidates: [],
  canChoose: true,
  canCall: false,
  canReinstate: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: {
    calls: [],
    principalChanges: [],
    reserveChanges: [
      saida({ candidacyId: "c-bia", name: "Bia Lima", status: "EXPIRED" }),
      saida({ candidacyId: "c-cai", name: "Cai Rocha", position: 2, status: "DECLINED" }),
    ],
  },
};
const DEPOIS: VacancyReservesView = { ...VIEW, chosen: [reserva("c-bia", "Bia Lima", 1)] };

function precisaAutorizacao() {
  return Object.assign(new Error("422"), {
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        error: {
          code: "SUPPORT_AUTHORIZATION_REQUIRED",
          message: "Registre quem da empresa autorizou.",
        },
      },
    },
  });
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyReservesSection vacancyId="v1" />
    </QueryClientProvider>,
  );
}

/** Preenche o diálogo e devolve o painel dele. */
async function autorizar() {
  const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
  const d = within(dialog);
  fireEvent.click(await d.findByRole("radio", { name: "Carla Mendes" }));
  fireEvent.click(d.getByRole("radio", { name: "Ligação" }));
  fireEvent.change(d.getByLabelText(/O que a pessoa disse/), {
    target: { value: "Carla pediu por telefone" },
  });
  return d;
}

const AUTORIZACAO = {
  authorizedByUserId: "u1",
  authorizedByName: null,
  channel: "CALL",
  authorizedAt: null,
  note: "Carla pediu por telefone",
};

async function recolocarBia() {
  fireEvent.click(
    (await screen.findAllByRole("button", { name: /Recolocar como suplente/ }))[0],
  );
}

describe('VacancyReservesSection: F2.1, "Recolocar como suplente" pede quem da empresa autorizou', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(listReserveApprovals).mockResolvedValue({
      requests: [],
      policy: null,
      authorizers: [{ userId: "u1", name: "Carla Mendes", role: "OWNER" }],
    });
  });

  it("422 → diálogo → a MESMA linha da saída vai de novo com a autorização", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminReinstateReserve
      .mockRejectedValueOnce(precisaAutorizacao())
      .mockResolvedValueOnce(DEPOIS);
    renderSection();

    await recolocarBia();

    await waitFor(() => expect(api.adminReinstateReserve).toHaveBeenCalledTimes(1));
    // O primeiro pedido é o de sempre: só a vaga e a linha, sem autorização.
    expect(api.adminReinstateReserve.mock.calls[0]).toEqual(["v1", "r-c-bia-EXPIRED"]);
    expect(toast.error).not.toHaveBeenCalled();

    const d = await autorizar();
    expect(d.getByText("Recolocar Bia como suplente em nome da empresa?")).toBeInTheDocument();
    expect(d.getByText("Bia entra no fim da lista de suplentes.")).toBeInTheDocument();
    expect(
      d.getByText("Bia recebe o aviso de suplente quando a vaga estiver paga."),
    ).toBeInTheDocument();
    expect(d.getByText(/Fica registrado: recolocação feita por você em nome de Carla/)).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Recolocar Bia" }));

    await waitFor(() => expect(api.adminReinstateReserve).toHaveBeenCalledTimes(2));
    expect(api.adminReinstateReserve).toHaveBeenLastCalledWith("v1", "r-c-bia-EXPIRED", AUTORIZACAO);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Bia voltou como suplente 1."),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
  });

  it("vaga sem titular: o diálogo e o aviso mandam tocar em \"Chamar suplente\" em seguida", async () => {
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, principal: null });
    api.adminReinstateReserve
      .mockRejectedValueOnce(precisaAutorizacao())
      .mockResolvedValueOnce({ ...DEPOIS, principal: null });
    renderSection();

    await recolocarBia();
    const d = await autorizar();
    expect(
      d.getByText(
        'A vaga está sem titular: Bia só fica sabendo quando for chamada. Toque em "Chamar suplente" em seguida.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Recolocar Bia" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Bia voltou como suplente 1. Toque em "Chamar suplente" para oferecer a vaga.',
      ),
    );
  });

  it("Voltar no diálogo: nada é reenviado e nenhum erro aparece", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminReinstateReserve.mockRejectedValueOnce(precisaAutorizacao());
    renderSection();

    await recolocarBia();
    const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
    expect(api.adminReinstateReserve).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("gêmeo sem o 422 (chave desligada ou API de antes): o pedido sai como sempre e nenhum diálogo abre", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminReinstateReserve.mockResolvedValue(DEPOIS);
    renderSection();

    await recolocarBia();

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Bia voltou como suplente 1."),
    );
    expect(api.adminReinstateReserve).toHaveBeenCalledTimes(1);
    expect(api.adminReinstateReserve.mock.calls[0]).toEqual(["v1", "r-c-bia-EXPIRED"]);
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
    expect(listReserveApprovals).not.toHaveBeenCalled();
  });

  it("outro 422 (não é o de autorização): o erro de sempre, sem diálogo", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminReinstateReserve.mockRejectedValueOnce(
      Object.assign(new Error("422"), {
        isAxiosError: true,
        response: {
          status: 422,
          data: { error: { code: "RESERVES_FULL", message: "A lista de suplentes está cheia." } },
        },
      }),
    );
    renderSection();

    await recolocarBia();

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });
});
