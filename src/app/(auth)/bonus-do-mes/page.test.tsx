import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  MonthlyGoalRequestItem,
  MonthlyGoalRequestList,
} from "@/modules/admin/infrastructure/monthly-goal-api";

const state = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  lastFilter: null as unknown,
}));
const approve = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
const refuse = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-monthly-goal", () => ({
  useMonthlyGoalRequests: (filter: unknown) => {
    state.lastFilter = filter;
    return {
      data: state.data,
      isLoading: state.isLoading,
      isError: state.isError,
      error: null,
      refetch: vi.fn(),
    };
  },
  useApproveMonthlyGoal: () => approve,
  useRefuseMonthlyGoal: () => refuse,
}));
vi.mock("sonner", () => ({ toast }));

import BonusDoMesPage from "./page";

const item = (over: Partial<MonthlyGoalRequestItem> = {}): MonthlyGoalRequestItem => ({
  id: "req-1",
  competenceMonth: "2026-12",
  blockNumber: 1,
  blockSize: 10,
  amountInCents: 10000,
  status: "PENDING",
  attempts: 0,
  countedServicesAtCreation: 12,
  createdAt: "2026-12-20T15:20:00.000Z",
  approvedAt: null,
  approvedBy: null,
  paidAt: null,
  paymentProof: null,
  failedAt: null,
  failureReason: null,
  creditUnknownAt: null,
  refusedAt: null,
  refusedBy: null,
  refuseReason: null,
  pixKeyMasked: "***@teste.dev",
  freelancer: { userId: "u-1", name: "Freelancer Teste A", phone: null, email: "a@teste.dev" },
  current: { countedServices: 12, stillEarned: true, distinctCompanies: 4, topCompanyServices: 4 },
  ...over,
});

const list = (items: MonthlyGoalRequestItem[], enabled = true): MonthlyGoalRequestList => ({
  enabled,
  total: items.length,
  page: 1,
  pageSize: 25,
  totals: {
    PENDING: { count: 2, amountInCents: 20000 },
    APPROVED: { count: 0, amountInCents: 0 },
    PAID: { count: 1, amountInCents: 10000 },
    FAILED: { count: 0, amountInCents: 0 },
    REFUSED: { count: 0, amountInCents: 0 },
  },
  items,
});

describe("/bonus-do-mes", () => {
  beforeEach(() => {
    state.data = undefined;
    state.isLoading = false;
    state.isError = false;
    approve.mutateAsync.mockReset();
    refuse.mutateAsync.mockReset();
    toast.success.mockReset();
    toast.warning.mockReset();
  });

  it("abre na fila (Aguardando aprovação) do mês corrente e mostra os totais por situação", () => {
    state.data = list([item()]);
    render(<BonusDoMesPage />);
    expect(state.lastFilter).toMatchObject({ status: "PENDING", page: 1 });
    expect((state.lastFilter as { month: string }).month).toMatch(/^\d{4}-\d{2}$/);
    expect(screen.getByTestId("kpi-PENDING")).toHaveTextContent("2 pedidos");
    expect(screen.getByTestId("kpi-PAID")).toHaveTextContent("1 pedido");
    expect(screen.getAllByTestId("monthly-goal-request")).toHaveLength(1);
  });

  it("aprovar pede confirmação e paga; o aviso diz o valor", async () => {
    state.data = list([item()]);
    approve.mutateAsync.mockResolvedValue({ outcome: "PAID", item: item({ status: "PAID" }) });
    render(<BonusDoMesPage />);

    fireEvent.click(screen.getByRole("button", { name: "Aprovar e pagar" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("O Pix sai agora pela subconta Woovi");
    fireEvent.click(within(dialog).getByRole("button", { name: "Aprovar e pagar" }));

    await waitFor(() => expect(approve.mutateAsync).toHaveBeenCalledWith("req-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("pago")));
  });

  it("bloco que não está mais garantido: aviso com a conta e o aprovar desligado (recusar continua)", () => {
    state.data = list([
      item({ current: { countedServices: 8, stillEarned: false, distinctCompanies: 2, topCompanyServices: 5 } }),
    ]);
    render(<BonusDoMesPage />);
    expect(screen.getByTestId("not-earned")).toHaveTextContent("hoje contam 8 de 10 serviços (faltam 2");
    expect(screen.getByRole("button", { name: "Aprovar e pagar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Recusar" })).toBeEnabled();
  });

  it("recusar exige motivo e manda o texto sem espaços nas pontas", async () => {
    state.data = list([item()]);
    refuse.mutateAsync.mockResolvedValue(item({ status: "REFUSED" }));
    render(<BonusDoMesPage />);

    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Recusar" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Motivo (obrigatório)"), { target: { value: "  abc " } });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Motivo (obrigatório)"), {
      target: { value: "  combinação com a empresa  " },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(refuse.mutateAsync).toHaveBeenCalledWith({ id: "req-1", reason: "combinação com a empresa" }),
    );
  });

  it("concentração alta numa empresa aparece em destaque", () => {
    state.data = list([
      item({ current: { countedServices: 10, stillEarned: true, distinctCompanies: 1, topCompanyServices: 10 } }),
    ]);
    render(<BonusDoMesPage />);
    expect(screen.getByText(/10 de 10 serviços na mesma empresa \(100 %\), 1 empresa no mês\./)).toBeInTheDocument();
  });

  it("chave desligada: aviso e aprovar bloqueado", () => {
    state.data = list([item()], false);
    render(<BonusDoMesPage />);
    expect(screen.getByRole("status")).toHaveTextContent("desligada na API");
    expect(screen.getByRole("button", { name: "Aprovar e pagar" })).toBeDisabled();
  });

  it("lista vazia e pedido já pago (sem botões)", () => {
    state.data = list([]);
    const { unmount } = render(<BonusDoMesPage />);
    expect(screen.getByText(/Nenhum pedido aguardando aprovação em/)).toBeInTheDocument();
    unmount();

    state.data = list([item({ status: "PAID", paidAt: "2026-12-21T10:00:00.000Z" })]);
    render(<BonusDoMesPage />);
    expect(screen.queryByRole("button", { name: "Aprovar e pagar" })).not.toBeInTheDocument();
    expect(screen.getByText(/^Pago em /)).toBeInTheDocument();
  });
});
