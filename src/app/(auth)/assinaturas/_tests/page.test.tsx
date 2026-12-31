import "@testing-library/jest-dom";
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminRenewalCharge,
  AdminRenewalView,
  StorePlanPrice,
  SubscriptionDetail,
  SubscriptionRow,
} from "@/modules/admin/infrastructure/subscriptions-api";

/**
 * T-ADM-6 e T-ADM-7 (08-preco-combinado.md, seção 10): a tela de Assinaturas com o
 * preço combinado e o Pix da renovação. Tudo pela API de mentira (o módulo
 * `subscriptions-api`): a tela é a de verdade.
 */

const api = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  listActivePlanCodes: vi.fn(),
  getSubscription: vi.fn(),
  getPlanPrices: vi.fn(),
  getRenewalCharge: vi.fn(),
  listActivePlanPrices: vi.fn(),
  listPlanCharges: vi.fn(),
  assignPlan: vi.fn(),
  grantCourtesy: vi.fn(),
  extendPeriod: vi.fn(),
  getPlanCard: vi.fn(),
  getRenewalDocuments: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

const offersApi = vi.hoisted(() => ({
  getOffers: vi.fn(),
  getOfferChanges: vi.fn(),
  listFeesToReview: vi.fn(),
  returnFee: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/offers-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...offersApi,
}));

const auth = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => auth.permissions.includes(p) }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import AssinaturasPage from "../page";

/** Agora: 21/12/2026, 12h em Brasília. */
const NOW = "2026-12-21T15:00:00.000Z";
/** CBJK: ciclo (e cortesia) até 19/01/2027 23:59:59 de Brasília. */
const CYCLE_END = "2027-01-20T02:59:59.999Z";

const ROW: SubscriptionRow = {
  storeId: "store-1",
  organizationId: "org-1",
  organizationName: "CBJK",
  contractorUserId: "user-1",
  name: "CBJK COMERCIO DE ALIMENTOS LTDA",
  tradeName: "Coco Bambu JK",
  cnpj: null,
  taxRegime: null,
  planCode: "ENTERPRISE",
  status: "ACTIVE",
  scheduledPlanCode: null,
  currentPeriodEnd: CYCLE_END,
  courtesyUntil: null,
  underCourtesy: false,
};

const SUBSCRIPTION = {
  status: "ACTIVE" as const,
  currentPeriodStart: "2026-12-20T02:59:59.999Z",
  currentPeriodEnd: CYCLE_END,
  scheduledPlanCode: null,
  cancelAtPeriodEnd: false,
  courtesyUntil: null,
  courtesyReason: null,
};

const detail = (over: Partial<SubscriptionDetail> = {}): SubscriptionDetail => ({
  store: {
    id: "store-1",
    name: ROW.name,
    cnpj: null,
    taxRegime: null,
    contractorUserId: "user-1",
    organizationName: "CBJK",
    tradeName: "Coco Bambu JK",
  },
  plan: { code: "ENTERPRISE", name: "Premium", monthlyPriceInCents: 29900, serviceFeePercent: 10 },
  subscription: SUBSCRIPTION,
  quota: null,
  quotaLedger: [],
  adminActions: [],
  fixedJobTrial: null,
  ...over,
});

const price = (over: Partial<StorePlanPrice>): StorePlanPrice => ({
  planCode: "ENTERPRISE",
  planName: "Premium",
  isActive: true,
  catalogPriceInCents: 29900,
  storePriceInCents: null,
  chargedPriceInCents: 29900,
  source: "CATALOG",
  updatedAt: null,
  updatedByAdminEmail: null,
  ...over,
});

const VIP = price({ planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, chargedPriceInCents: 6990 });
const PREMIUM_199 = price({
  storePriceInCents: 19900,
  chargedPriceInCents: 19900,
  source: "STORE",
  updatedAt: "2026-12-21T15:10:00.000Z",
  updatedByAdminEmail: "denner@freela.com",
});

const LIVE: AdminRenewalCharge = {
  id: "r-1",
  planCode: "ENTERPRISE",
  amountInCents: 19900,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126580014br.gov.bcb.pix-r-1",
  qrCodeImage: "https://api.woovi.com/qr/r-1.png",
  paymentLinkUrl: "https://woovi.com/pay/r-1",
  expiresAt: "2027-01-23T02:59:59.999Z",
  paidAt: null,
  createdAt: "2026-12-21T14:20:00.000Z",
  createdByAdminEmail: "denner@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
  kind: "RENEWAL",
  coversPeriodStart: CYCLE_END,
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  coversFromDate: "2027-01-20",
  coversUntilDate: "2027-02-19",
  currentPriceInCents: 19900,
  priceChanged: false,
  stale: false,
};

const renewalView = (over: Partial<AdminRenewalView> = {}): AdminRenewalView => ({
  preview: null,
  blocked: null,
  live: null,
  recent: [],
  ...over,
});

const WARNING_HEAD = "Há um Pix da renovação em aberto (R$ 199,00, gerado em 21/12).";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AssinaturasPage />
    </QueryClientProvider>,
  );
  return client;
}

async function openStore() {
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  // O detalhe chegou: o bloco do Pix de troca já está na tela.
  await screen.findByText("Cobrar por Pix");
  // Trocar, cortesia e estender ficam seguros até a primeira leitura do cartão voltar.
  await waitFor(() => expect(screen.getByRole("button", { name: "Estender" })).toBeEnabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  // API de hoje: nenhuma das rotas da tabela nova.
  offersApi.getOffers.mockResolvedValue(null);
  offersApi.getOfferChanges.mockResolvedValue(null);
  offersApi.listFeesToReview.mockResolvedValue(null);
  auth.permissions = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  api.listSubscriptions.mockResolvedValue({
    rows: [ROW],
    meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });
  api.listActivePlanCodes.mockResolvedValue(["FREE", "VIP", "ENTERPRISE"]);
  api.getSubscription.mockResolvedValue(detail());
  api.getPlanPrices.mockResolvedValue({ storeId: "store-1", prices: [VIP, PREMIUM_199], openCharges: [] });
  api.getRenewalCharge.mockResolvedValue(renewalView());
  api.listActivePlanPrices.mockResolvedValue([
    { code: "FREE", monthlyPriceInCents: 0 },
    { code: "VIP", monthlyPriceInCents: 6990 },
    { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  ]);
  api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
  // Sem cartão e sem os documentos da renovação: a tela de antes.
  api.getPlanCard.mockResolvedValue({
    available: false,
    current: null,
    nextChargeAt: null,
    events: [],
    history: [],
  });
  api.getRenewalDocuments.mockResolvedValue(null);
  api.assignPlan.mockResolvedValue({ cancelledPendingCharges: 0, cancelledRenewalCharges: 0, cardStopped: false });
  api.grantCourtesy.mockResolvedValue({
    cancelledPendingCharges: 0,
    cancelledRenewalCharges: 0,
    cardStopped: false,
    courtesyStartsAt: null,
  });
  api.extendPeriod.mockResolvedValue({ cancelledRenewalCharges: 0, cardStopped: false });
});

afterEach(() => {
  // Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
  // automática da Testing Library só é registrada no primeiro arquivo que a importa.
  cleanup();
  vi.useRealTimers();
});

describe("Assinaturas — Situação atual e histórico (T-ADM-6)", () => {
  it("(b) a célula Plano mostra o preço combinado e o catálogo", async () => {
    renderPage();
    await openStore();

    expect(await screen.findByText("R$ 199,00/mês (catálogo R$ 299,00)")).toBeInTheDocument();
  });

  it("(a) sem preço combinado: o preço da tabela", async () => {
    api.getPlanPrices.mockResolvedValue({ storeId: "store-1", prices: [VIP, price({})], openCharges: [] });
    renderPage();
    await openStore();

    expect(await screen.findByText("R$ 299,00/mês")).toBeInTheDocument();
  });

  it("Grátis: nada debaixo do nome do plano", async () => {
    api.getSubscription.mockResolvedValue(
      detail({ plan: { code: "FREE", name: "Grátis", monthlyPriceInCents: 0, serviceFeePercent: 20 } }),
    );
    renderPage();
    await openStore();
    // A seção do preço combinado já leu os preços da loja.
    await screen.findByText(/Vip · R\$ 69,90\/mês, preço da tabela/);

    // As pílulas e as linhas da seção começam pelo nome do plano; a linha da célula, pelo valor.
    expect(screen.queryByText(/^R\$ [\d.,]+\/mês/)).not.toBeInTheDocument();
  });

  it("o histórico mostra os três rótulos do preço combinado e a nota pronta da API", async () => {
    const at = (minute: number) => `2026-12-21T15:${String(minute).padStart(2, "0")}:00.000Z`;
    const action = (id: string, kind: string, note: string, minute: number) => ({
      id,
      action: kind as SubscriptionDetail["adminActions"][number]["action"],
      fromPlanCode: null,
      toPlanCode: null,
      courtesyUntil: null,
      quotaDelta: null,
      note,
      adminEmail: "denner@freela.com",
      createdAt: at(minute),
    });
    api.getSubscription.mockResolvedValue(
      detail({
        adminActions: [
          action(
            "a3",
            "PLAN_PRICE_REMOVED",
            "Preço combinado do Premium tirado: era R$ 179,00, volta ao catálogo, R$ 299,00. Motivo: teste",
            30,
          ),
          action(
            "a2",
            "PLAN_PRICE_CHANGED",
            "Preço combinado do Premium: R$ 199,00 → R$ 179,00 (catálogo R$ 299,00). Motivo: teste",
            20,
          ),
          action(
            "a1",
            "PLAN_PRICE_SET",
            "Preço combinado do Premium: R$ 199,00 (catálogo R$ 299,00). Motivo: Desconto do Diego",
            10,
          ),
        ],
      }),
    );
    renderPage();
    await openStore();

    expect(await screen.findByText("Preço combinado definido")).toBeInTheDocument();
    expect(screen.getByText("Preço combinado alterado")).toBeInTheDocument();
    expect(screen.getByText("Preço combinado tirado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "· Preço combinado do Premium: R$ 199,00 (catálogo R$ 299,00). Motivo: Desconto do Diego",
      ),
    ).toBeInTheDocument();
  });
});

describe("Assinaturas — loja em cortesia", () => {
  const COURTESY_TEXT =
    "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar o Pix da renovação. Durante a cortesia, a rodada automática não gera esse Pix e o painel não deixa gerar. Para ela continuar no Premium pagando, encerre a cortesia antes de 16/01/2027: a rodada automática gera o Pix sozinha 3 dias antes do fim do ciclo. Ou encerre e use “Gerar Pix para renovar o plano atual”.";
  const COURTESY_SHORT =
    "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar este Pix. Encerre a cortesia para poder gerar.";

  it("CBJK em cortesia até o fim do ciclo: diz que volta ao Grátis se ninguém gerar o Pix", async () => {
    api.getSubscription.mockResolvedValue(
      detail({
        subscription: {
          ...SUBSCRIPTION,
          currentPeriodStart: "2026-11-25T15:00:00.000Z",
          courtesyUntil: CYCLE_END,
          courtesyReason: "Fechamento",
        },
      }),
    );
    api.getRenewalCharge.mockResolvedValue(
      renewalView({
        blocked: {
          code: "UNDER_COURTESY",
          message: "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
        },
      }),
    );
    renderPage();
    await openStore();

    expect(await screen.findByText(COURTESY_TEXT)).toBeInTheDocument();
    // E no bloco da renovação, junto da recusa da cortesia.
    expect(await screen.findByText(COURTESY_SHORT)).toBeInTheDocument();
  });

  it("API sem a rota da renovação (404): ainda avisa que volta ao Grátis, sem falar do botão", async () => {
    api.getSubscription.mockResolvedValue(
      detail({
        subscription: {
          ...SUBSCRIPTION,
          currentPeriodStart: "2026-11-25T15:00:00.000Z",
          courtesyUntil: CYCLE_END,
          courtesyReason: "Fechamento",
        },
      }),
    );
    api.getRenewalCharge.mockResolvedValue(null);
    renderPage();
    await openStore();

    expect(
      await screen.findByText(
        "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar o Pix da renovação. Durante a cortesia, a rodada automática não gera esse Pix. Para ela continuar no Premium pagando, encerre a cortesia antes de 16/01/2027: a rodada automática gera o Pix sozinha 3 dias antes do fim do ciclo.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Gerar Pix para renovar o plano atual/)).not.toBeInTheDocument();
  });

  it("sem cortesia: nenhum desses avisos", async () => {
    renderPage();
    await openStore();
    await waitFor(() => expect(api.getRenewalCharge).toHaveBeenCalled());

    expect(screen.queryByText(COURTESY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(COURTESY_SHORT)).not.toBeInTheDocument();
  });
});

describe("Assinaturas — estender, trocar direto e cortesia com Pix da renovação em aberto (T-ADM-7)", () => {
  it("com Pix em aberto: o aviso de cada formulário antes de salvar", async () => {
    api.getRenewalCharge.mockResolvedValue(renewalView({ live: LIVE }));
    renderPage();
    await openStore();

    expect(
      await screen.findByText(
        `${WARNING_HEAD} Estender o ciclo cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. A rodada automática gera outro 3 dias antes do novo fim do ciclo (18/02).`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `${WARNING_HEAD} Trocar o plano aqui cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. Num plano pago, a mensalidade do plano novo sai 3 dias antes do fim do ciclo novo. No Grátis não há mensalidade.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `${WARNING_HEAD} Dar a cortesia cancela esse Pix. Se a empresa já tem o código, avise que ele não vale mais. Durante a cortesia não há cobrança.`,
      ),
    ).toBeInTheDocument();
  });

  it("estender com Pix em aberto: depois de salvar, manda avisar a empresa", async () => {
    api.getRenewalCharge.mockResolvedValue(renewalView({ live: LIVE }));
    api.extendPeriod.mockResolvedValue({ cancelledRenewalCharges: 1, cardStopped: false });
    renderPage();
    await openStore();
    await screen.findByText(/Estender o ciclo cancela esse Pix/);

    fireEvent.change(screen.getByLabelText("Dias de extensão"), { target: { value: "2" } });
    expect(
      screen.getByText(/A rodada automática gera outro 3 dias antes do novo fim do ciclo \(21\/01\)\./),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Estender" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ciclo estendido em 2 dias. Pix da renovação cancelado: avise a empresa.",
      ),
    );
    expect(api.extendPeriod).toHaveBeenCalledWith("store-1", { days: 2, note: undefined });
  });

  it("trocar direto com Pix em aberto: depois de salvar, manda avisar a empresa", async () => {
    api.getRenewalCharge.mockResolvedValue(renewalView({ live: LIVE }));
    api.assignPlan.mockResolvedValue({ cancelledPendingCharges: 0, cancelledRenewalCharges: 1, cardStopped: false });
    renderPage();
    await openStore();
    await screen.findByText(/Trocar o plano aqui cancela esse Pix/);

    const trocar = screen.getByRole("radiogroup", { name: "Trocar de plano" });
    expect(screen.queryByLabelText("Motivo da troca")).not.toBeInTheDocument();
    fireEvent.click(within(trocar).getByRole("radio", { name: "Vip" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Plano alterado. Pix da renovação cancelado: avise a empresa.",
      ),
    );
  });

  it("sem Pix da renovação em aberto: nenhum aviso novo, igual a hoje", async () => {
    renderPage();
    await openStore();
    await waitFor(() => expect(api.getRenewalCharge).toHaveBeenCalled());
    await screen.findByText("Renovar o plano atual por Pix");

    expect(screen.queryByText(/Há um Pix da renovação em aberto/)).not.toBeInTheDocument();
  });

  it("API sem a rota da renovação (404): nenhum aviso novo e o bloco some", async () => {
    api.getRenewalCharge.mockResolvedValue(null);
    renderPage();
    await openStore();
    await waitFor(() => expect(api.getRenewalCharge).toHaveBeenCalled());

    expect(screen.queryByText(/Há um Pix da renovação em aberto/)).not.toBeInTheDocument();
    expect(screen.queryByText("Renovar o plano atual por Pix")).not.toBeInTheDocument();
  });
});

describe("Assinaturas — empresa que já pagou o próximo ciclo (R11, R13, R16)", () => {
  it("os três avisos: troca direta, cortesia e Pix de troca", async () => {
    // Pagou a renovação: o ciclo de agora começa em 20/01 e vai até 19/02.
    api.getSubscription.mockResolvedValue(
      detail({
        plan: { code: "VIP", name: "Vip", monthlyPriceInCents: 6990, serviceFeePercent: 15 },
        subscription: {
          ...SUBSCRIPTION,
          currentPeriodStart: CYCLE_END,
          currentPeriodEnd: "2027-02-20T02:59:59.999Z",
        },
      }),
    );
    renderPage();
    await openStore();

    expect(
      await screen.findByText(
        "Esta empresa já pagou o próximo ciclo (até 19/02/2027). A troca vale na hora e o fim do ciclo continua em 19/02/2027.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Esta empresa já pagou o próximo ciclo (até 19/02/2027). A cortesia começa depois dele, em 20/02/2027.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Esta empresa já pagou o próximo ciclo (até 19/02/2027). Se ela subir de plano por Pix agora, o plano novo vale no dia do pagamento e o fim do ciclo continua em 19/02/2027.",
      ),
    ).toBeInTheDocument();
  });

  it("API sem a rota da renovação (imagem antiga, sem R11/R13/R16): os avisos não aparecem", async () => {
    api.getSubscription.mockResolvedValue(
      detail({
        subscription: {
          ...SUBSCRIPTION,
          currentPeriodStart: CYCLE_END,
          currentPeriodEnd: "2027-02-20T02:59:59.999Z",
        },
      }),
    );
    api.getRenewalCharge.mockResolvedValue(null);
    renderPage();
    await openStore();
    // A leitura voltou 404: o bloco da renovação sumiu.
    await waitFor(() =>
      expect(screen.queryByText("Renovar o plano atual por Pix")).not.toBeInTheDocument(),
    );

    expect(screen.queryByText(/já pagou o próximo ciclo/)).not.toBeInTheDocument();
  });

  it("ciclo normal: nenhum desses avisos", async () => {
    renderPage();
    await openStore();
    await waitFor(() => expect(api.getRenewalCharge).toHaveBeenCalled());

    expect(screen.queryByText(/já pagou o próximo ciclo/)).not.toBeInTheDocument();
  });
});

// ─── Planos novos (contrato 02) ─────────────────────────────────────────────

const OFFERS = {
  novaActive: true,
  offers: [
    { code: "FREE", name: "Grátis" },
    { code: "PREMIUM_15", name: "Premium 15" },
    { code: "PREMIUM_30", name: "Premium 30" },
  ],
};

const DISPLAY = {
  name: "Premium 15",
  priceLabel: "R$ 149,90 a cada 30 dias",
  feeLabel: "Sem taxa dentro da cota; acima dela, R$ 14,90 por contratação efetivada",
};

const NOVA = {
  priceTable: "nova_v2",
  priceTableLabel: "Tabela nova",
  publicPlanCode: "PREMIUM_15",
  display: DISPLAY,
};

const CYCLE = {
  startsAt: "2026-12-01T09:00:00.000Z",
  endsAt: "2026-12-31T09:00:00.000Z",
  included: 15,
  effective: 11,
  upcoming: 2,
  extrasCharged: 1,
  extrasChargedInCents: 1490,
  label: "11 de 15 contratações efetivadas neste ciclo",
  detail: "Renova em 31/12 · 2 a realizar",
  extrasLabel: "1 extra cobrada (R$ 14,90)",
  calc: "Conta: serviços concluídos e confirmados com turno de 01/12 a 31/12.",
  suggestion: null,
};

const QUOTA = { periodYm: "202612", limit: 15, used: 13, remaining: 2 };

function useNovaStore(quota: Record<string, unknown> = { ...QUOTA, cycle: CYCLE }) {
  offersApi.getOffers.mockResolvedValue(OFFERS);
  api.listSubscriptions.mockResolvedValue({
    rows: [{ ...ROW, ...NOVA, quota }],
    meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });
  api.getSubscription.mockResolvedValue(
    detail({
      ...NOVA,
      quota: { ...quota, planCode: "ENTERPRISE", extraJobPriceInCents: 1490 } as never,
    }),
  );
}

const writeReason = (value: string) =>
  fireEvent.change(screen.getByLabelText("Motivo da troca"), { target: { value } });

async function openNovaStore() {
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByRole("heading", { name: "Trocar de plano" });
}

describe("Assinaturas — tabela de preço na lista", () => {
  it("API de hoje: sem a coluna e sem o filtro Tabela", async () => {
    renderPage();
    await screen.findByRole("button", { name: "Gerenciar" });
    await waitFor(() => expect(offersApi.getOffers).toHaveBeenCalled());

    expect(screen.queryByRole("columnheader", { name: "Tabela" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Tabela")).not.toBeInTheDocument();
  });

  it("novaActive falso: a tela de hoje", async () => {
    offersApi.getOffers.mockResolvedValue({ ...OFFERS, novaActive: false });
    renderPage();
    await screen.findByRole("button", { name: "Gerenciar" });
    await waitFor(() => expect(offersApi.getOffers).toHaveBeenCalled());

    expect(screen.queryByRole("columnheader", { name: "Tabela" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Tabela")).not.toBeInTheDocument();
  });

  it("erro em /offers: a tela de hoje, sem aviso de erro", async () => {
    offersApi.getOffers.mockRejectedValue(new Error("500"));
    renderPage();
    await screen.findByRole("button", { name: "Gerenciar" });

    expect(screen.queryByRole("columnheader", { name: "Tabela" })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("com novaActive: a tabela vai junto do plano, e o filtro vai para a API só quando escolhido", async () => {
    offersApi.getOffers.mockResolvedValue(OFFERS);
    renderPage();

    // Sem coluna própria: ela alargava a lista e cortava "Gerenciar" em 1280 px.
    const label = await screen.findByText("Tabela antiga (2025)", { selector: "td *" });
    expect(screen.queryByRole("columnheader", { name: "Tabela" })).not.toBeInTheDocument();
    const plano = screen.getAllByRole("columnheader").findIndex((h) => h.textContent === "Plano");
    const row = label.closest("tr")!;
    expect(within(row).getAllByRole("cell")[plano]).toContainElement(label);
    expect(within(row).getAllByRole("cell")).toHaveLength(screen.getAllByRole("columnheader").length);
    expect(api.listSubscriptions.mock.calls.every(([p]) => !("priceTable" in p))).toBe(true);

    fireEvent.change(screen.getByLabelText("Tabela"), { target: { value: "nova_v2" } });
    await waitFor(() =>
      expect(api.listSubscriptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ priceTable: "nova_v2", page: 1 }),
      ),
    );
  });

  it("empresa nova: nome da oferta, contador do ciclo e extra", async () => {
    useNovaStore();
    renderPage();

    const row = (await screen.findByRole("button", { name: "Gerenciar" })).closest("tr")!;
    expect(within(row).getByText("Premium 15")).toBeInTheDocument();
    expect(within(row).getByText(CYCLE.label)).toBeInTheDocument();
    expect(within(row).getByText(CYCLE.extrasLabel)).toBeInTheDocument();
    expect(await within(row).findByText("Tabela nova")).toBeInTheDocument();
  });

  it("empresa nova sem o ciclo na resposta: diz que não carregou, sem inventar número", async () => {
    useNovaStore(QUOTA);
    renderPage();

    expect(await screen.findByText("Não conseguimos carregar o contador agora.")).toBeInTheDocument();
    expect(screen.queryByText("13 de 15")).not.toBeInTheDocument();
  });
});

describe("Assinaturas — janela da empresa na tabela nova", () => {
  it("mostra nome, preço, taxa e contador que vieram da API", async () => {
    useNovaStore();
    renderPage();
    await openNovaStore();

    expect(await screen.findByText(DISPLAY.priceLabel)).toBeInTheDocument();
    expect(screen.getByText(DISPLAY.feeLabel)).toBeInTheDocument();
    expect(screen.getByText(CYCLE.calc)).toBeInTheDocument();
    expect(screen.getByText(CYCLE.detail)).toBeInTheDocument();
    // A frase da taxa é longa: ocupa a linha inteira do resumo, abaixo de "Plano" e "Ciclo até".
    const taxa = screen.getByText(DISPLAY.feeLabel).parentElement!;
    expect(taxa).toHaveClass("col-span-2", "sm:col-span-4", "order-1");
  });

  it("os botões que não valem somem, com o motivo, e nada disso é lido", async () => {
    useNovaStore();
    renderPage();
    await openNovaStore();

    expect(await screen.findByText(/não valem para empresa da tabela nova/)).toBeInTheDocument();
    for (const title of [
      "Liberar cortesia",
      "Estender o ciclo",
      "Ajustar a cota do mês",
      "Cobrar por Pix",
      "Renovar o plano atual por Pix",
      "Preço combinado",
      "Mensalidade no cartão",
    ]) {
      expect(screen.queryByRole("heading", { name: new RegExp(title) })).not.toBeInTheDocument();
    }
    expect(api.getPlanPrices).not.toHaveBeenCalled();
    expect(api.getRenewalCharge).not.toHaveBeenCalled();
    expect(api.getPlanCard).not.toHaveBeenCalled();
  });

  it("troca de plano só pelas ofertas, com o código da oferta", async () => {
    useNovaStore();
    renderPage();
    await openNovaStore();

    fireEvent.click(await screen.findByText("Premium 30"));
    // Nada troca no primeiro clique: a tela pergunta antes.
    expect(api.assignPlan).not.toHaveBeenCalled();
    expect(screen.getByText(/Trocar para Premium 30\? Vale na hora, sem Pix\./)).toBeInTheDocument();
    writeReason("  A empresa pediu  ");
    fireEvent.click(screen.getByRole("button", { name: "Trocar agora" }));

    await waitFor(() =>
      expect(api.assignPlan).toHaveBeenCalledWith("store-1", "PREMIUM_30", true, "A empresa pediu"),
    );
    expect(screen.queryByText("Vip", { ignore: "option" })).not.toBeInTheDocument();
    expect(screen.queryByText(/sem cobrança/)).not.toBeInTheDocument();
  });

  async function pedirDescida() {
    renderPage();
    await openNovaStore();
    const planos = await screen.findByRole("radiogroup", { name: "Trocar de plano" });
    fireEvent.click(within(planos).getByText("Grátis"));
    expect(api.assignPlan).not.toHaveBeenCalled();
  }

  it("descer de plano: no fim do ciclo vem marcado, agenda e diz isso", async () => {
    api.assignPlan.mockResolvedValue({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 0,
      cardStopped: false,
      scheduled: true,
    });
    useNovaStore();
    await pedirDescida();

    expect(screen.getByRole("radio", { name: /No fim do ciclo/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Agora/ })).not.toBeChecked();
    writeReason("A empresa pediu");
    fireEvent.click(screen.getByRole("button", { name: "Agendar troca" }));

    await waitFor(() =>
      expect(api.assignPlan).toHaveBeenCalledWith("store-1", "FREE", false, "A empresa pediu"),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Troca agendada para o fim do ciclo."),
    );
    await waitFor(() => expect(screen.queryByLabelText("Motivo da troca")).not.toBeInTheDocument());
  });

  it("descer na hora só escolhendo Agora, com o aviso do que se perde", async () => {
    useNovaStore();
    await pedirDescida();
    expect(screen.getByText(/perde o plano atual no meio do ciclo/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Agora/ }));
    writeReason("Erro no cadastro");
    fireEvent.click(screen.getByRole("button", { name: "Trocar agora" }));

    await waitFor(() =>
      expect(api.assignPlan).toHaveBeenCalledWith("store-1", "FREE", true, "Erro no cadastro"),
    );
  });

  it("os dois botões da confirmação têm altura de dedo no celular", async () => {
    useNovaStore();
    await pedirDescida();

    for (const name of ["Agendar troca", "Voltar"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("h-11", "sm:h-9");
    }
  });

  it("sem motivo: o erro fica ao lado do campo e nada é pedido", async () => {
    useNovaStore();
    await pedirDescida();
    writeReason("   ");
    fireEvent.click(screen.getByRole("button", { name: "Agendar troca" }));

    const campo = screen.getByLabelText("Motivo da troca");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveAttribute("maxlength", "300");
    expect(campo).toHaveAccessibleDescription(/Escreva o motivo da troca\./);
    expect(api.assignPlan).not.toHaveBeenCalled();
  });

  it("409 da API: mostra a frase dela e guarda o que foi digitado", async () => {
    const message = "O próximo ciclo desta empresa já está pago no Premium 15.";
    api.assignPlan.mockRejectedValue(
      new AxiosError("409", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        data: { error: { code: "PLAN_CHANGE_UNAVAILABLE", message } },
      } as AxiosResponse),
    );
    useNovaStore();
    await pedirDescida();
    writeReason("A empresa pediu");
    fireEvent.click(screen.getByRole("button", { name: "Agendar troca" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Motivo da troca")).toHaveValue("A empresa pediu");
    // A recusa não é do motivo: o campo não fica marcado como errado.
    expect(screen.getByLabelText("Motivo da troca")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: "Agendar troca" })).toBeEnabled();
  });

  it("400 da API: a frase fica no campo, e o digitado também", async () => {
    const message = "Motivo inválido.";
    api.assignPlan.mockRejectedValue(
      new AxiosError("400", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 400,
        data: { error: { code: "BAD_REQUEST", message } },
      } as AxiosResponse),
    );
    useNovaStore();
    await pedirDescida();
    writeReason("A empresa pediu");
    fireEvent.click(screen.getByRole("button", { name: "Agendar troca" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    const campo = screen.getByLabelText("Motivo da troca");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveValue("A empresa pediu");
  });

  it("toque duplo: um pedido só", async () => {
    api.assignPlan.mockReturnValue(new Promise(() => {}));
    useNovaStore();
    await pedirDescida();
    writeReason("A empresa pediu");
    const botao = screen.getByRole("button", { name: "Agendar troca" });
    act(() => {
      botao.click();
      botao.click();
    });

    await waitFor(() => expect(api.assignPlan).toHaveBeenCalled());
    expect(api.assignPlan).toHaveBeenCalledTimes(1);
  });

  it("voltar não troca nada e esquece o motivo", async () => {
    useNovaStore();
    await pedirDescida();
    writeReason("A empresa pediu");
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));

    expect(screen.queryByLabelText("Motivo da troca")).not.toBeInTheDocument();
    expect(api.assignPlan).not.toHaveBeenCalled();
    const planos = screen.getByRole("radiogroup", { name: "Trocar de plano" });
    fireEvent.click(within(planos).getByText("Grátis"));
    expect(screen.getByLabelText("Motivo da troca")).toHaveValue("");
  });

  it("sem a lista de ofertas: não oferece os planos antigos", async () => {
    useNovaStore();
    offersApi.getOffers.mockResolvedValue(null);
    renderPage();
    await openNovaStore();

    expect(
      await screen.findByText("Não conseguimos ler os planos da tabela nova. A troca fica indisponível."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Vip", { ignore: "option" })).not.toBeInTheDocument();
  });
});

describe("Assinaturas — desfazer a troca agendada (tabela nova)", () => {
  const scheduled = () =>
    detail({
      ...NOVA,
      quota: { ...QUOTA, cycle: CYCLE, planCode: "ENTERPRISE", extraJobPriceInCents: 1490 } as never,
      subscription: { ...SUBSCRIPTION, scheduledPlanCode: "FREE" as never },
    });
  const FRASE = "Troca agendada para Grátis em 19/01/2027.";
  const UNDO = "Desfazer a troca agendada";

  async function pedirDesfazer() {
    renderPage();
    await openNovaStore();
    fireEvent.click(await screen.findByRole("button", { name: UNDO }));
    writeReason("Agendei por engano");
  }

  it("diz o plano e o dia, e pede o motivo antes de desfazer", async () => {
    useNovaStore();
    api.getSubscription.mockResolvedValue(scheduled());
    renderPage();
    await openNovaStore();

    expect(await screen.findByText(FRASE)).toBeInTheDocument();
    const undo = screen.getByRole("button", { name: UNDO });
    expect(undo).toHaveClass("h-11", "sm:h-9");
    fireEvent.click(undo);
    expect(screen.getByText(/A empresa segue no Premium 15\./)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /No fim do ciclo/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer a troca" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escreva o motivo da troca.");
    expect(api.assignPlan).not.toHaveBeenCalled();
  });

  it("envia o plano atual com o motivo, avisa, e a troca some depois da releitura", async () => {
    useNovaStore();
    api.getSubscription.mockResolvedValueOnce(scheduled());
    await pedirDesfazer();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer a troca" }));

    // `false`: se o ciclo virou com a janela aberta, nada é trocado na hora.
    await waitFor(() =>
      expect(api.assignPlan).toHaveBeenCalledWith("store-1", "PREMIUM_15", false, "Agendei por engano"),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Troca agendada desfeita."));
    await waitFor(() => expect(screen.queryByText(FRASE)).not.toBeInTheDocument());
    expect(screen.queryByLabelText("Motivo da troca")).not.toBeInTheDocument();
  });

  it("recusa da API: a frase dela aparece e o motivo fica", async () => {
    const message = "O próximo ciclo desta empresa já está pago no Grátis.";
    api.assignPlan.mockRejectedValue(
      new AxiosError("409", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        data: { error: { code: "PLAN_CHANGE_UNAVAILABLE", message } },
      } as AxiosResponse),
    );
    useNovaStore();
    api.getSubscription.mockResolvedValue(scheduled());
    await pedirDesfazer();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer a troca" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Motivo da troca")).toHaveValue("Agendei por engano");
  });

  it("sem troca agendada: nada aparece", async () => {
    useNovaStore();
    renderPage();
    await openNovaStore();

    await screen.findByRole("radiogroup", { name: "Trocar de plano" });
    expect(screen.queryByText(/Troca agendada para/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: UNDO })).not.toBeInTheDocument();
  });

  it("empresa da tabela antiga com troca agendada: a tela de antes", async () => {
    api.getSubscription.mockResolvedValue(
      detail({ subscription: { ...SUBSCRIPTION, scheduledPlanCode: "FREE" as never } }),
    );
    renderPage();
    await openStore();

    expect(screen.queryByRole("button", { name: UNDO })).not.toBeInTheDocument();
  });
});

describe("Assinaturas — Taxas a conferir e trocas de plano", () => {
  const FEES = {
    items: [{ vacancyId: "v-1", reviewReason: "TO_RETURN", storeName: "Bar do Zé" }],
    unreadable: 0,
  };

  it("API de hoje: sem abas, e a lista de taxas nem é pedida", async () => {
    renderPage();
    await screen.findByRole("button", { name: "Gerenciar" });
    await waitFor(() => expect(offersApi.getOffers).toHaveBeenCalled());

    expect(screen.queryByRole("button", { name: /Taxas a conferir/ })).not.toBeInTheDocument();
    expect(offersApi.listFeesToReview).not.toHaveBeenCalled();
  });

  it("com a tabela nova: a aba diz quantas são e abre a lista", async () => {
    offersApi.getOffers.mockResolvedValue(OFFERS);
    offersApi.listFeesToReview.mockResolvedValue(FEES);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Taxas a conferir (1)" }));

    expect(await screen.findByText("Bar do Zé")).toBeInTheDocument();
    expect(screen.queryByLabelText("Buscar empresa")).not.toBeInTheDocument();
  });

  it("empresa da tabela antiga: sem as trocas de plano", async () => {
    offersApi.getOffers.mockResolvedValue(OFFERS);
    offersApi.getOfferChanges.mockResolvedValue([]);
    renderPage();
    await openStore();

    expect(offersApi.getOfferChanges).not.toHaveBeenCalled();
    expect(screen.queryByText("Trocas de plano")).not.toBeInTheDocument();
  });

  it("empresa da tabela nova: com as trocas de plano", async () => {
    useNovaStore();
    offersApi.getOfferChanges.mockResolvedValue([]);
    renderPage();
    await openNovaStore();

    expect(await screen.findByText("Nenhuma troca de plano registrada.")).toBeInTheDocument();
  });
});

describe("Assinaturas — carregando e erro", () => {
  it("lista com erro: diz que não carregou, e não que está vazia", async () => {
    api.listSubscriptions.mockRejectedValue(new Error("500"));
    renderPage();

    expect(await screen.findByText("Não conseguimos carregar as empresas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma empresa encontrada.")).not.toBeInTheDocument();
  });

  it("detalhe com erro (contador da empresa nova fora do ar): a janela diz", async () => {
    useNovaStore();
    api.getSubscription.mockRejectedValue(new Error("503"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));

    expect(
      await screen.findByText("Não conseguimos carregar os dados desta empresa."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("ofertas ainda chegando: nenhuma opção de plano antigo", async () => {
    useNovaStore();
    offersApi.getOffers.mockReturnValue(new Promise(() => {}));
    renderPage();
    await openNovaStore();

    expect(await screen.findByText("Carregando os planos…")).toBeInTheDocument();
    expect(screen.queryByText("Vip", { ignore: "option" })).not.toBeInTheDocument();
  });

  it("ofertas com erro: a troca fica indisponível", async () => {
    useNovaStore();
    offersApi.getOffers.mockRejectedValue(new Error("500"));
    renderPage();
    await openNovaStore();

    expect(
      await screen.findByText("Não conseguimos ler os planos da tabela nova. A troca fica indisponível."),
    ).toBeInTheDocument();
  });
});
