import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CycleDialog } from "./cycle-dialog";
import type { VipCycle } from "@/modules/admin/infrastructure/freela-vip-api";

const h = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));

vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipContractors: () => ({
    data: [
      { userId: "l1", companyName: "Coco Bambu Jundiaí", contactName: null, city: "Jundiaí", uf: "SP" },
      { userId: "l2", companyName: "Coco Bambu Campinas", contactName: null, city: "Campinas", uf: "SP" },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useVipCycleMutations: () => ({
    create: { mutate: h.create, isPending: false },
    update: { mutate: h.update, isPending: false },
  }),
}));

const CYCLE = {
  id: "c1",
  targetContractorUserId: "l1",
  contractorUserIds: ["l1", "l2"],
  targetOrganizationId: null,
  name: "Rodada rede",
  cities: ["Campinas"],
  roles: ["garcom"],
  targetVacancies: 30,
  invitesPerVacancy: 4,
  radiusKm: 25,
  backgroundJustification: null,
  startsAt: null,
  endsAt: null,
  linkOpen: true,
  enrollmentCap: null,
  slackPercent: 80,
  active: true,
  createdByAdminId: "a",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
} as VipCycle;

function openEdit(cycle: VipCycle = CYCLE) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <CycleDialog open cycle={cycle} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

function open() {
  const client = new QueryClient();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <CycleDialog open onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe("CycleDialog (1+ lojas)", () => {
  beforeEach(() => {
    h.create.mockReset();
    h.update.mockReset();
  });

  it("achado 2: na edição a loja principal fica travada e não dá para desmarcar", () => {
    openEdit();
    const principal = screen.getByRole("checkbox", { name: /Coco Bambu Jundiaí/ });
    expect(principal).toBeChecked();
    expect(principal).toBeDisabled();
    expect(screen.getByText(/principal, não muda/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Coco Bambu Campinas/ })).toBeEnabled();
  });

  it("achado 2: ao salvar a edição a principal segue na frente, mesmo com a ordem da API trocada", async () => {
    openEdit({ ...CYCLE, contractorUserIds: ["l2", "l1"] } as VipCycle);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0][0].input.targetContractorUserIds).toEqual(["l1", "l2"]);
  });

  it("achado 9: apagar a folga na edição manda null (volta ao padrão), não omite o campo", async () => {
    openEdit();
    fireEvent.change(screen.getByLabelText("Folga de convites em % (opcional)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0][0].input).toHaveProperty("slackPercent", null);
  });

  it("achado 9: na criação, folga vazia continua omitida", async () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: /Coco Bambu Jundiaí/ }));
    fireEvent.change(screen.getByLabelText("Nome do ciclo"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Cidades (separe por vírgula)"), { target: { value: "Campinas" } });
    fireEvent.change(screen.getByLabelText("Funções (slugs, separe por vírgula)"), { target: { value: "garcom" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0].slackPercent).toBeUndefined();
  });

  it("sem loja marcada pede para escolher", () => {
    open();
    expect(screen.getByText("Selecione pelo menos uma loja.")).toBeInTheDocument();
  });

  it("cria o ciclo com todas as lojas marcadas, a primeira como principal", async () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: /Coco Bambu Campinas/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Coco Bambu Jundiaí/ }));
    fireEvent.change(screen.getByLabelText("Nome do ciclo"), { target: { value: "Rodada rede" } });
    fireEvent.change(screen.getByLabelText("Cidades (separe por vírgula)"), { target: { value: "Campinas" } });
    fireEvent.change(screen.getByLabelText("Funções (slugs, separe por vírgula)"), { target: { value: "garcom" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({ targetContractorUserIds: ["l2", "l1"], name: "Rodada rede" }),
    );
    expect(h.create.mock.calls[0][0]).not.toHaveProperty("targetContractorUserId");
  });
});
