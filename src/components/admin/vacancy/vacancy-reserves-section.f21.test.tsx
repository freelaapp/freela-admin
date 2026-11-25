import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { VacancyReservesSection } from "./vacancy-reserves-section";
import type { VacancyReservesView } from "@/modules/admin/infrastructure/admin-api";
import { listReserveApprovals } from "@/modules/admin/infrastructure/reserve-approvals-api";

/**
 * F2.1 do risco trabalhista (brecha F2-R7): com a chave da F2 ligada, a API responde 422
 * SUPPORT_AUTHORIZATION_REQUIRED quando o suporte escolhe suplentes no lugar da empresa ou chama um
 * suplente posto pelo suporte sem dizer quem da empresa autorizou. A tela abre o diálogo (os campos
 * do "Aprovar em nome") e reenvia o MESMO pedido com `authorization`. Sem o 422, nada muda.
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

const reserva = (id: string, name: string, position: number, designatedBy = "ADMIN") => ({
  candidacyId: id,
  name,
  averageRating: 4.8,
  city: "Jundiaí",
  matchScore: 92,
  reserveId: `r-${id}`,
  position,
  status: "HELD",
  designatedBy,
});

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-10-31T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [reserva("c-bia", "Bia Lima", 1), reserva("c-cai", "Cai Rocha", 2)],
  candidates: [],
  canChoose: true,
  canCall: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: { calls: [], principalChanges: [] },
};
const SEM_LISTA: VacancyReservesView = {
  ...VIEW,
  chosen: [],
  canCall: false,
  candidates: [
    { candidacyId: "c-bia", name: "Bia Lima" },
    { candidacyId: "c-cai", name: "Cai Rocha" },
  ],
};

function precisaAutorizacao(details: object) {
  return Object.assign(new Error("422"), {
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        error: {
          code: "SUPPORT_AUTHORIZATION_REQUIRED",
          message: "Registre quem da empresa autorizou.",
          details,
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

describe("VacancyReservesSection: F2.1, quem da empresa autorizou", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(listReserveApprovals).mockResolvedValue({
      requests: [],
      policy: null,
      authorizers: [{ userId: "u1", name: "Carla Mendes", role: "OWNER" }],
    });
  });

  it("Guardar suplentes: 422 → diálogo → a MESMA lista vai de novo com a autorização", async () => {
    api.getVacancyReserves.mockResolvedValue(SEM_LISTA);
    api.adminReplaceReserves
      .mockRejectedValueOnce(precisaAutorizacao({ action: "RESERVES_SET" }))
      .mockResolvedValueOnce(SEM_LISTA);
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: "Escolher suplentes no lugar da empresa" }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Cai Rocha" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Bia Lima" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar 2 suplentes" }));

    await waitFor(() =>
      expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", ["c-cai", "c-bia"]),
    );
    expect(toast.error).not.toHaveBeenCalled();
    const d = await autorizar();
    expect(d.getByText("Guardar esta lista em nome da empresa?")).toBeInTheDocument();
    expect(d.getByText(/Suplentes: 1 Cai · 2 Bia\./)).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Guardar 2 suplentes" }));

    await waitFor(() => expect(api.adminReplaceReserves).toHaveBeenCalledTimes(2));
    expect(api.adminReplaceReserves).toHaveBeenLastCalledWith(
      "v1",
      ["c-cai", "c-bia"],
      AUTORIZACAO,
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Suplentes guardados: 1 Cai · 2 Bia."),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
  });

  it("Chamar suplente posto pelo suporte: 422 → diálogo → mesmo motivo, nota e chave, com a autorização", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall
      .mockRejectedValueOnce(
        precisaAutorizacao({
          action: "RESERVE_CALL",
          reserveId: "r-c-bia",
          candidacyId: "c-bia",
          firstName: "Bia",
        }),
      )
      .mockResolvedValueOnce({});
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: /Chamar suplente/ }));
    fireEvent.click(screen.getByLabelText("Outro motivo"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "empresa pediu" } });
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() => expect(api.adminOpenReserveCall).toHaveBeenCalledTimes(1));
    const [, primeiroCorpo, chave] = api.adminOpenReserveCall.mock.calls[0];
    expect(primeiroCorpo).toEqual({ reason: "CONTRACTOR_CHOICE", note: "empresa pediu" });
    expect(toast.error).not.toHaveBeenCalled();

    const d = await autorizar();
    expect(d.getByText("Chamar Bia em nome da empresa?")).toBeInTheDocument();
    // O formulário da chamada continua com o motivo marcado por trás do diálogo.
    expect(screen.getByLabelText("Outro motivo")).toBeChecked();
    fireEvent.click(d.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() => expect(api.adminOpenReserveCall).toHaveBeenCalledTimes(2));
    expect(api.adminOpenReserveCall).toHaveBeenLastCalledWith(
      "v1",
      { reason: "CONTRACTOR_CHOICE", note: "empresa pediu", authorization: AUTORIZACAO },
      chave,
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Chamamos Bia (suplente 1)."),
    );
  });

  it("Voltar no diálogo: nada é reenviado e a lista continua aberta para mexer", async () => {
    api.getVacancyReserves.mockResolvedValue(SEM_LISTA);
    api.adminReplaceReserves.mockRejectedValueOnce(precisaAutorizacao({ action: "RESERVES_SET" }));
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: "Escolher suplentes no lugar da empresa" }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Bia Lima" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar 1 suplente" }));
    const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
    expect(api.adminReplaceReserves).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("group", { name: "Escolher suplentes no lugar da empresa" }),
    ).toBeInTheDocument();
  });

  it("sem o 422 (chave desligada ou API antiga): o pedido sai como sempre e nenhum diálogo abre", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall.mockResolvedValue({});
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: /Chamar suplente/ }));
    fireEvent.click(screen.getByLabelText("Avisou que não vai"));
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() =>
      expect(api.adminOpenReserveCall).toHaveBeenCalledWith(
        "v1",
        { reason: "PRESTART_DECLINED" },
        expect.stringMatching(/^admin-reserve-v1-/),
      ),
    );
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });
});
