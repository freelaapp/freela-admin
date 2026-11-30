import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CycleDialog } from "./cycle-dialog";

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
