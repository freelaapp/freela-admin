import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StandbyQueue } from "./standby-queue";

const h = vi.hoisted(() => ({
  data: null as unknown,
  canApprove: true,
  approve: vi.fn(),
  notApprove: vi.fn(),
}));

vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipRole: () => ({ canApprove: h.canApprove, canAdmin: true }),
  useVipStandby: () => ({ data: h.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useVipStandbyDecision: () => ({
    approve: { mutate: h.approve, isPending: false, variables: undefined },
    notApprove: { mutate: h.notApprove, isPending: false },
  }),
}));

const queue = {
  enabled: true,
  cycles: [{ cycleId: "c1", cycleName: "Rede Coco", targetVacancies: 12, approved: 9, waiting: 1, text: "aprovados 9 de 12" }],
  items: [
    {
      id: "app-1", cycleId: "c1", cycleName: "Rede Coco", providerGlobalId: "p1", name: "Ana Souza",
      standbyAt: "2026-11-27T12:00:00Z", waitingDays: 2,
      facts: [{ key: "rating", label: "Nota média recebida", valueLabel: "4,5", calculation: "Média de 4 avaliações recebidas = 4,5.", source: "Avaliações recebidas (reputação do freela)." }],
    },
  ],
};

describe("StandbyQueue", () => {
  beforeEach(() => {
    h.approve.mockReset();
    h.notApprove.mockReset();
    h.canApprove = true;
    h.data = queue;
  });

  it("mostra o contador, a conta e a fonte de cada fato", () => {
    render(<StandbyQueue />);
    expect(screen.getByText("aprovados 9 de 12")).toBeInTheDocument();
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("Média de 4 avaliações recebidas = 4,5.")).toBeInTheDocument();
    expect(screen.getByText(/Fonte: Avaliações recebidas/)).toBeInTheDocument();
  });

  it("quem tem VIP_APPROVE aprova com um clique", () => {
    render(<StandbyQueue />);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    expect(h.approve).toHaveBeenCalledWith("app-1");
  });

  it("não aprovar pede a nota interna e avisa que o texto é neutro", () => {
    render(<StandbyQueue />);
    fireEvent.click(screen.getByRole("button", { name: "Não aprovar" }));
    expect(screen.getByText(/aviso neutro, sem motivo/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Nota interna/), { target: { value: "perfil incompleto" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Não aprovar" }).at(-1)!);
    expect(h.notApprove).toHaveBeenCalledWith({ applicationId: "app-1", note: "perfil incompleto" }, expect.anything());
  });

  it("sem VIP_APPROVE a fila aparece, mas sem os botões de decidir", () => {
    h.canApprove = false;
    render(<StandbyQueue />);
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Não aprovar" })).not.toBeInTheDocument();
  });

  it("chave desligada: explica e não lista ninguém", () => {
    h.data = { enabled: false, cycles: [], items: [] };
    render(<StandbyQueue />);
    expect(screen.getByText(/stand-by está desligado/)).toBeInTheDocument();
  });
});
