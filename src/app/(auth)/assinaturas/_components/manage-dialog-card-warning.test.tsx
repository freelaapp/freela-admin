import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminPlanCard,
  AdminPlanCardView,
  SubscriptionDetail,
  SubscriptionRow,
} from "@/modules/admin/infrastructure/subscriptions-api";

import AssinaturasPage from "../page";

/**
 * Aviso antes de trocar de plano, dar cortesia e estender o ciclo de uma loja com
 * cartão (seção 4.12 do desenho do cartão): as três ações desligam o cartão.
 * Sem cartão, ou com a API sem o recurso, as três continuam um clique.
 */

const api = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  listActivePlanCodes: vi.fn(),
  getSubscription: vi.fn(),
  getPlanCard: vi.fn(),
  listPlanCharges: vi.fn(),
  listActivePlanPrices: vi.fn(),
  assignPlan: vi.fn(),
  grantCourtesy: vi.fn(),
  extendPeriod: vi.fn(),
  getPlanPrices: vi.fn(),
  getRenewalCharge: vi.fn(),
  getRenewalDocuments: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

// API sem as rotas da tabela nova.
vi.mock("@/modules/admin/infrastructure/offers-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOffers: vi.fn(async () => null),
  getOfferChanges: vi.fn(async () => null),
  listFeesToReview: vi.fn(async () => null),
}));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: () => false }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ROW: SubscriptionRow = {
  storeId: "store-1",
  organizationId: "org-1",
  organizationName: "Rede Um",
  contractorUserId: "user-1",
  name: "Loja Um",
  tradeName: "Loja Um",
  cnpj: "12345678000199",
  taxRegime: null,
  planCode: "VIP",
  status: "ACTIVE",
  scheduledPlanCode: null,
  currentPeriodEnd: "2027-01-21T17:32:00.000Z",
  courtesyUntil: null,
  underCourtesy: false,
};

const DETAIL: SubscriptionDetail = {
  store: {
    id: "store-1",
    name: "Loja Um",
    cnpj: "12345678000199",
    taxRegime: null,
    contractorUserId: "user-1",
    organizationName: "Rede Um",
  },
  plan: { code: "VIP", name: "Vip", monthlyPriceInCents: 6990, serviceFeePercent: 10 },
  subscription: {
    status: "ACTIVE",
    currentPeriodStart: "2026-12-21T17:32:00.000Z",
    currentPeriodEnd: "2027-01-21T17:32:00.000Z",
    scheduledPlanCode: null,
    courtesyUntil: null,
    courtesyReason: null,
  },
  quota: null,
  quotaLedger: [],
  adminActions: [],
  fixedJobTrial: null,
};

const CARD: AdminPlanCardView = {
  id: "card-1",
  status: "ACTIVE",
  purpose: "RENEWAL",
  planCode: "VIP",
  amountInCents: 6990,
  brand: "VISA",
  last4: "1234",
  asaasSubscriptionId: "sub_abc",
  asaasCustomerId: "cus_abc",
  asaasCheckoutId: "chk_abc",
  checkoutUrl: null,
  checkoutExpiresAt: null,
  firstChargeOn: "2027-01-21",
  createdBy: "fulano@freela.com",
  createdAt: "2026-12-20T17:32:00.000Z",
  linkedAt: "2026-12-20T17:40:00.000Z",
  stoppedAt: null,
  stopReason: null,
  stoppedBy: null,
  stopAttempts: 0,
};

const withCard = (current: AdminPlanCardView | null): AdminPlanCard => ({
  available: true,
  current,
  nextChargeAt: "2027-01-21T17:32:00.000Z",
  events: [],
  history: [],
});

const WARNING =
  "Esta loja paga no cartão. Ao confirmar, o cartão é desligado e a loja volta ao Pix. Ela pode ligar de novo depois.";

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

/** Abre o "Gerenciar" da loja e espera o cartão ser lido. */
async function openManage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AssinaturasPage />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByRole("radiogroup", { name: "Trocar de plano" });
  await waitFor(() => expect(api.getPlanCard).toHaveBeenCalled());
  // As três ações ficam seguras até a primeira leitura do cartão voltar.
  await waitFor(() => expect(screen.getByRole("button", { name: "Estender" })).toBeEnabled());
}

const changePlanTo = (label: string) =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: "Trocar de plano" })).getByRole("radio", {
      name: label,
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.listSubscriptions.mockResolvedValue({
    rows: [ROW],
    meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });
  api.listActivePlanCodes.mockResolvedValue(["FREE", "VIP", "ENTERPRISE"]);
  api.getSubscription.mockResolvedValue(DETAIL);
  api.getPlanCard.mockResolvedValue(withCard(CARD));
  api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
  api.listActivePlanPrices.mockResolvedValue([
    { code: "FREE", monthlyPriceInCents: 0 },
    { code: "VIP", monthlyPriceInCents: 6990 },
    { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  ]);
  api.assignPlan.mockResolvedValue({ cancelledPendingCharges: 0, cancelledRenewalCharges: 0, cardStopped: true });
  api.grantCourtesy.mockResolvedValue({ cancelledPendingCharges: 0, cancelledRenewalCharges: 0, cardStopped: true });
  api.extendPeriod.mockResolvedValue({ cancelledRenewalCharges: 0, cardStopped: true });
  // API sem o preço combinado e sem o Pix da renovação (404): as duas seções somem.
  api.getPlanPrices.mockResolvedValue(null);
  api.getRenewalCharge.mockResolvedValue(null);
  api.getRenewalDocuments.mockResolvedValue(null);
});

afterEach(() => cleanup());

describe("loja com cartão ligado: as três ações avisam antes", () => {
  it("trocar de plano: aviso, 'Voltar' não troca, 'Confirmar' troca", async () => {
    await openManage();
    await screen.findByText("Vip · R$ 69,90 por mês · Visa final 1234");

    changePlanTo("Premium");

    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Trocar o plano para Premium?")).toBeInTheDocument();
    expect(within(dialog).getByText(WARNING)).toBeInTheDocument();
    expect(api.assignPlan).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.assignPlan).not.toHaveBeenCalled();

    changePlanTo("Premium");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(api.assignPlan).toHaveBeenCalledTimes(1));
    expect(api.assignPlan.mock.calls[0]).toEqual(["store-1", "ENTERPRISE"]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("dar cortesia: aviso antes de liberar", async () => {
    await openManage();
    await screen.findByText("Vip · R$ 69,90 por mês · Visa final 1234");

    fireEvent.click(screen.getByRole("button", { name: "Liberar 1 mês(es) grátis" }));

    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Liberar 1 mês(es) de cortesia?")).toBeInTheDocument();
    expect(within(dialog).getByText(WARNING)).toBeInTheDocument();
    expect(api.grantCourtesy).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(api.grantCourtesy).toHaveBeenCalledTimes(1));
    expect(api.grantCourtesy.mock.calls[0][0]).toBe("store-1");
    expect(api.grantCourtesy.mock.calls[0][1]).toMatchObject({ months: 1 });
  });

  it("estender o ciclo: aviso antes de estender", async () => {
    await openManage();
    await screen.findByText("Vip · R$ 69,90 por mês · Visa final 1234");

    fireEvent.click(screen.getByRole("button", { name: "Estender" }));

    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Estender o ciclo em 30 dias?")).toBeInTheDocument();
    expect(within(dialog).getByText(WARNING)).toBeInTheDocument();
    expect(api.extendPeriod).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(api.extendPeriod).toHaveBeenCalledTimes(1));
    expect(api.extendPeriod.mock.calls[0][0]).toBe("store-1");
    expect(api.extendPeriod.mock.calls[0][1]).toMatchObject({ days: 30 });
  });

  it("link do cartão esperando o cadastro: avisa que o link deixa de valer", async () => {
    api.getPlanCard.mockResolvedValue(
      withCard({ ...CARD, status: "PENDING_SETUP", checkoutUrl: "https://asaas.com/c/1" }),
    );
    await openManage();
    await screen.findByText("Esperando o cadastro");

    fireEvent.click(screen.getByRole("button", { name: "Estender" }));

    expect(
      within(screen.getByRole("alertdialog")).getByText(
        "Esta loja tem um link do cartão esperando o cadastro. Ao confirmar, o link deixa de valer e a loja continua no Pix. Dá para gerar outro depois.",
      ),
    ).toBeInTheDocument();
  });
});

describe("enquanto o cartão não foi lido", () => {
  it("trocar, cortesia e estender ficam seguros, para não pular o aviso", async () => {
    let answer!: (card: AdminPlanCard) => void;
    api.getPlanCard.mockReturnValue(
      new Promise<AdminPlanCard>((resolve) => {
        answer = resolve;
      }),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <AssinaturasPage />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
    const group = await screen.findByRole("radiogroup", { name: "Trocar de plano" });

    expect(within(group).getByRole("radio", { name: "Premium" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Estender" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Liberar 1 mês(es) grátis" })).toBeDisabled();

    await act(async () => answer(withCard(CARD)));

    await waitFor(() => expect(screen.getByRole("button", { name: "Estender" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Estender" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("sem cartão ligado: um clique, como antes", () => {
  it("API sem o recurso (404): troca na hora, sem aviso e sem seção do cartão", async () => {
    api.getPlanCard.mockRejectedValue(apiError(404, { error: { message: "Cannot GET" } }));
    await openManage();

    changePlanTo("Premium");

    await waitFor(() => expect(api.assignPlan).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Mensalidade no cartão")).not.toBeInTheDocument();
  });

  it("cartão desligado: estende na hora, sem aviso", async () => {
    api.getPlanCard.mockResolvedValue(
      withCard({ ...CARD, status: "STOPPED", stoppedAt: "2026-12-20T18:00:00.000Z" }),
    );
    await openManage();
    await screen.findByText(/^Desligado em/);

    fireEvent.click(screen.getByRole("button", { name: "Estender" }));

    await waitFor(() => expect(api.extendPeriod).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
