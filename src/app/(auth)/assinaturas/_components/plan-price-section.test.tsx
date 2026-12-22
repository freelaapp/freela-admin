import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  PlanCode,
  StoreOpenCharge,
  StorePlanPrice,
  StorePlanPrices,
} from "@/modules/admin/infrastructure/subscriptions-api";

import { PlanPriceSection } from "./plan-price-section";

const api = vi.hoisted(() => ({
  getPlanPrices: vi.fn(),
  setPlanPrice: vi.fn(),
  removePlanPrice: vi.fn(),
  openRenewalCharge: vi.fn(),
  openPlanCharge: vi.fn(),
  cancelPlanCharge: vi.fn(),
  listActivePlanPrices: vi.fn(),
  getPlanCard: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const VIP: StorePlanPrice = {
  planCode: "VIP",
  planName: "Vip",
  isActive: true,
  catalogPriceInCents: 6990,
  storePriceInCents: null,
  chargedPriceInCents: 6990,
  source: "CATALOG",
  updatedAt: null,
  updatedByAdminEmail: null,
};
const PREMIUM_CATALOG: StorePlanPrice = {
  planCode: "ENTERPRISE",
  planName: "Premium",
  isActive: true,
  catalogPriceInCents: 29900,
  storePriceInCents: null,
  chargedPriceInCents: 29900,
  source: "CATALOG",
  updatedAt: null,
  updatedByAdminEmail: null,
};
const PREMIUM_199: StorePlanPrice = {
  ...PREMIUM_CATALOG,
  storePriceInCents: 19900,
  chargedPriceInCents: 19900,
  source: "STORE",
  updatedAt: "2026-12-21T15:10:00.000Z",
  updatedByAdminEmail: "denner@freela.com",
};

/** Pix da renovação da CBJK, gerado com R$ 299,00 antes do preço combinado. */
const OLD_RENEWAL: StoreOpenCharge = {
  id: "r-1",
  kind: "RENEWAL",
  planCode: "ENTERPRISE",
  amountInCents: 29900,
  currentPriceInCents: 19900,
  priceChanged: true,
  expiresAt: "2027-01-23T02:59:59.999Z",
  coversPeriodStart: "2027-01-20T02:59:59.999Z",
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  createdByAdminEmail: null,
  displayStatus: "AWAITING_PAYMENT",
};
/** Pix de troca para o Vip aberto pela própria empresa, com o valor antigo. */
const OLD_UPGRADE_BY_COMPANY: StoreOpenCharge = {
  id: "u-1",
  kind: "UPGRADE",
  planCode: "VIP",
  amountInCents: 6990,
  currentPriceInCents: 4990,
  priceChanged: true,
  expiresAt: "2026-12-22T17:32:00.000Z",
  coversPeriodStart: null,
  coversPeriodEnd: null,
  createdByAdminEmail: null,
  displayStatus: "AWAITING_PAYMENT",
};

const data = (over: Partial<StorePlanPrices> = {}): StorePlanPrices => ({
  storeId: "store-1",
  prices: [VIP, PREMIUM_CATALOG],
  openCharges: [],
  ...over,
});

function apiError(status: number, body: unknown) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: body,
  });
}

function renderSection(
  props: {
    currentPlan?: { code: PlanCode; monthlyPriceInCents: number };
    courtesyUntil?: string | null;
  } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <PlanPriceSection
        storeId="store-1"
        currentPlan={props.currentPlan ?? { code: "FREE", monthlyPriceInCents: 0 }}
        courtesyUntil={props.courtesyUntil ?? null}
      />
    </QueryClientProvider>,
  );
  return client;
}

/** A linha (`<li>`) do plano, para achar os botões dela. */
const rowOf = (el: HTMLElement) => el.closest("li") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  api.getPlanPrices.mockResolvedValue(data());
  // API sem o recurso do cartão: a seção é a de antes.
  api.getPlanCard.mockRejectedValue(apiError(404, { error: { message: "Cannot GET" } }));
  api.listActivePlanPrices.mockResolvedValue([
    { code: "FREE", monthlyPriceInCents: 0 },
    { code: "VIP", monthlyPriceInCents: 6990 },
    { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  ]);
  // Só o relógio: agora é 21/12/2026, 12h em Brasília.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-21T15:00:00.000Z"));
});

afterEach(() => {
  // Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
  // automática da Testing Library só é registrada no primeiro arquivo que a importa.
  cleanup();
  vi.useRealTimers();
});

describe("PlanPriceSection — as linhas", () => {
  it("(a) sem preço combinado: o valor da tabela, com \"Combinar preço\"", async () => {
    renderSection();

    expect(await screen.findByText("Vip · R$ 69,90/mês, preço da tabela")).toBeInTheDocument();
    expect(screen.getByText("Premium · R$ 299,00/mês, preço da tabela")).toBeInTheDocument();
    expect(screen.getByText("Preço combinado")).toBeInTheDocument();
    expect(
      within(rowOf(screen.getByText("Premium · R$ 299,00/mês, preço da tabela"))).getByRole("button", {
        name: "Combinar preço",
      }),
    ).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Tirar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/valor antigo/)).not.toBeInTheDocument();
  });

  it("(b) com preço combinado: o combinado, o catálogo, quem combinou e quando", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    renderSection();

    const row = rowOf(await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)"));
    expect(within(row).getByText("Combinado por denner@freela.com em 21/12/2026")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Trocar" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Tirar" })).toBeInTheDocument();
  });

  it("plano fora de venda com preço: só \"Tirar\"", async () => {
    api.getPlanPrices.mockResolvedValue(
      data({
        prices: [
          {
            ...PREMIUM_199,
            planCode: "BASIC",
            planName: "Básico",
            isActive: false,
            catalogPriceInCents: 4990,
            storePriceInCents: 3990,
            chargedPriceInCents: 3990,
          },
        ],
      }),
    );
    renderSection();

    const row = rowOf(await screen.findByText("Básico (fora de venda) · R$ 39,90/mês"));
    expect(within(row).getByRole("button", { name: "Tirar" })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Trocar" })).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Combinar preço" })).not.toBeInTheDocument();
  });

  it("API sem a rota (404): a seção some", async () => {
    api.getPlanPrices.mockResolvedValue(null);
    renderSection();

    await waitFor(() => expect(api.getPlanPrices).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Preço combinado")).not.toBeInTheDocument());
    expect(screen.queryByText(/Carregando/)).not.toBeInTheDocument();
  });

  it("erro ao carregar: aviso e \"Tentar de novo\"", async () => {
    // 4xx não repete sozinho (sem permissão, por exemplo): o aviso aparece na hora.
    api.getPlanPrices.mockRejectedValueOnce(apiError(403, { error: { message: "Sem permissão" } }));
    renderSection();

    expect(
      await screen.findByText("Não deu para carregar os preços. Tente de novo."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Vip · R$ 69,90/mês, preço da tabela")).toBeInTheDocument();
  });
});

describe("PlanPriceSection — combinar e trocar o preço", () => {
  it("conta ao vivo; salvar só com valor bom e motivo de 3 letras; manda centavos inteiros", async () => {
    api.setPlanPrice.mockResolvedValue({
      price: { ...PREMIUM_199, planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, storePriceInCents: 4990, chargedPriceInCents: 4990 },
      changed: true,
      openCharges: [],
    });
    renderSection();
    const row = rowOf(await screen.findByText("Vip · R$ 69,90/mês, preço da tabela"));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));

    const save = screen.getByRole("button", { name: "Salvar preço" });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "49,90" } });
    expect(
      screen.getByText("A empresa vai pagar R$ 49,90 por mês no Vip (catálogo R$ 69,90, R$ 20,00 a menos)."),
    ).toBeInTheDocument();
    expect(save).toBeDisabled(); // sem motivo

    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: " ab " } });
    expect(save).toBeDisabled();
    expect(screen.getByText("4/300")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "  Desconto do Diego  " } });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() => expect(api.setPlanPrice).toHaveBeenCalledTimes(1));
    // Só o plano, o valor em centavos inteiros e o motivo sem os espaços das pontas.
    expect(api.setPlanPrice.mock.calls[0]).toEqual([
      "store-1",
      "VIP",
      { amountInCents: 4990, reason: "Desconto do Diego" },
    ]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Preço combinado salvo: Vip por R$ 49,90."),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar preço" })).not.toBeInTheDocument());
  });

  it("valor fora da faixa: diz o porquê e não deixa salvar", async () => {
    renderSection();
    const row = rowOf(await screen.findByText("Vip · R$ 69,90/mês, preço da tabela"));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));

    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "0,50" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "teste" } });

    expect(screen.getByText("O valor tem de ficar entre R$ 1,00 e R$ 9.999,99.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar preço" })).toBeDisabled();
    expect(screen.queryByText(/A empresa vai pagar/)).not.toBeInTheDocument();
  });

  it("valor acima do catálogo: avisa dos aplicativos antigos", async () => {
    renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 299,00/mês, preço da tabela"));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));

    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "349,00" } });

    expect(
      screen.getByText("A empresa vai pagar R$ 349,00 por mês no Premium (catálogo R$ 299,00, R$ 50,00 a mais)."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Nos aplicativos antigos (1.0.58 e 1.0.59), o cartão do plano ainda mostra R$ 299,00. O Pix sai com R$ 349,00, e a empresa vê esse valor antes de pagar.",
      ),
    ).toBeInTheDocument();
  });

  it("\"Trocar\" abre com o valor combinado de agora; \"Cancelar\" fecha sem gravar", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)"));
    fireEvent.click(within(row).getByRole("button", { name: "Trocar" }));

    expect(screen.getByLabelText("Valor por mês (R$)")).toHaveValue("199,00");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Valor por mês (R$)")).not.toBeInTheDocument();
    expect(api.setPlanPrice).not.toHaveBeenCalled();
  });

  it("erro da API: o texto do código e o formulário continua aberto", async () => {
    api.setPlanPrice.mockRejectedValue(
      apiError(422, { error: { code: "PLAN_NOT_PRICEABLE", message: "texto da API" } }),
    );
    renderSection();
    const row = rowOf(await screen.findByText("Vip · R$ 69,90/mês, preço da tabela"));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));
    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "49,90" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "teste" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preço" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Só dá para combinar preço de plano pago e ativo."),
    );
    expect(screen.getByRole("button", { name: "Salvar preço" })).toBeInTheDocument();
  });

  it("mesmo valor de antes: avisa que já era o combinado", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    api.setPlanPrice.mockResolvedValue({ price: PREMIUM_199, changed: false, openCharges: [] });
    renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)"));
    fireEvent.click(within(row).getByRole("button", { name: "Trocar" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "conferindo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preço" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Este já era o preço combinado."));
  });
});

describe("PlanPriceSection — loja com cartão (seção 9.2)", () => {
  const ON_TEXT =
    "Esta empresa paga no cartão R$ 299,00 por mês. O cartão continua com o valor antigo. Para passar a R$ 199,00, desligue o cartão e gere um link novo.";
  const cardNow = (status: string, amountInCents: number) => ({
    available: true,
    current: { id: "card-1", status, planCode: "ENTERPRISE", amountInCents },
    nextChargeAt: null,
    events: [],
    history: [],
  });

  /** Combina R$ 199,00 no Premium, com a API devolvendo o cartão dado. */
  const save199 = async (card: { status: "ON" | "PENDING"; amountInCents: number } | null) => {
    const client = renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 299,00/mês, preço da tabela"));
    api.setPlanPrice.mockResolvedValue({ price: PREMIUM_199, changed: true, openCharges: [], card });
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));
    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "199,00" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Desconto" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preço" }));
    await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Salvar preço" })).not.toBeInTheDocument(),
    );
    return client;
  };

  it("cartão ligado com outro valor: avisa que o cartão continua no valor antigo", async () => {
    await save199({ status: "ON", amountInCents: 29900 });
    expect(await screen.findByText(ON_TEXT)).toBeInTheDocument();
  });

  it("link do cartão em aberto com outro valor: o texto do link", async () => {
    await save199({ status: "PENDING", amountInCents: 29900 });
    expect(
      await screen.findByText(
        "Há um link do cartão em aberto com R$ 299,00 por mês. Gere um link novo do cartão para passar a R$ 199,00.",
      ),
    ).toBeInTheDocument();
  });

  it("sem cartão, ou cartão já com o valor novo: nenhum aviso", async () => {
    await save199(null);
    expect(screen.queryByText(/gere um link novo/i)).not.toBeInTheDocument();
    cleanup();
    api.getPlanPrices.mockResolvedValue(data());
    await save199({ status: "ON", amountInCents: 19900 });
    expect(screen.queryByText(/gere um link novo/i)).not.toBeInTheDocument();
  });

  it("tirar o preço também avisa, com o valor da tabela", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    api.removePlanPrice.mockResolvedValue({
      price: PREMIUM_CATALOG,
      changed: true,
      openCharges: [],
      card: { status: "ON", amountInCents: 19900 },
    });
    renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)"));
    api.getPlanPrices.mockResolvedValue(data());
    fireEvent.click(within(row).getByRole("button", { name: "Tirar" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Motivo"), { target: { value: "fim" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tirar o preço" }));

    expect(
      await screen.findByText(
        "Esta empresa paga no cartão R$ 199,00 por mês. O cartão continua com o valor antigo. Para passar a R$ 299,00, desligue o cartão e gere um link novo.",
      ),
    ).toBeInTheDocument();
  });

  it("o cartão é desligado com o aviso na tela: o aviso sai", async () => {
    api.getPlanCard.mockResolvedValue(cardNow("ACTIVE", 29900));
    const client = await save199({ status: "ON", amountInCents: 29900 });
    expect(await screen.findByText(ON_TEXT)).toBeInTheDocument();

    api.getPlanCard.mockResolvedValue(cardNow("STOPPED", 29900));
    await client.invalidateQueries({ queryKey: ["admin", "subscriptions", "store-1", "card"] });
    await waitFor(() => expect(screen.queryByText(ON_TEXT)).not.toBeInTheDocument());
  });
});

describe("PlanPriceSection — tirar o preço", () => {
  it("pede o motivo, manda só o motivo e diz para quanto volta", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199] }));
    api.removePlanPrice.mockResolvedValue({ price: PREMIUM_CATALOG, changed: true, openCharges: [] });
    renderSection();
    const row = rowOf(await screen.findByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)"));
    fireEvent.click(within(row).getByRole("button", { name: "Tirar" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Tirar o preço combinado do Premium?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "A empresa volta a pagar R$ 299,00, o preço da tabela, a partir do próximo Pix. Pix já gerado não muda.",
      ),
    ).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Tirar o preço" });
    expect(confirm).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText("Motivo"), { target: { value: "fim do desconto" } });
    fireEvent.click(confirm);

    await waitFor(() => expect(api.removePlanPrice).toHaveBeenCalledTimes(1));
    expect(api.removePlanPrice.mock.calls[0]).toEqual(["store-1", "ENTERPRISE", "fim do desconto"]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Preço combinado tirado: Premium volta a R$ 299,00."),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("PlanPriceSection — Pix em aberto com o valor antigo", () => {
  it("(a) Pix com o valor de agora: nenhuma caixa", async () => {
    api.getPlanPrices.mockResolvedValue(
      data({ openCharges: [{ ...OLD_RENEWAL, amountInCents: 19900, priceChanged: false }] }),
    );
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    await screen.findByText("Vip · R$ 69,90/mês, preço da tabela");
    expect(screen.queryByText(/valor antigo/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar de novo/ })).not.toBeInTheDocument();
  });

  it("(b) renovação: caixa com os dois valores; gerar de novo pede confirmação e manda só { regenerate }", async () => {
    api.getPlanPrices.mockResolvedValue(data({ prices: [VIP, PREMIUM_199], openCharges: [OLD_RENEWAL] }));
    api.openRenewalCharge.mockResolvedValue({
      charge: {
        id: "r-2",
        planCode: "ENTERPRISE",
        amountInCents: 19900,
        status: "PENDING",
        displayStatus: "AWAITING_PAYMENT",
        brCode: "000201",
        qrCodeImage: null,
        paymentLinkUrl: null,
        expiresAt: "2027-01-23T02:59:59.999Z",
        paidAt: null,
        createdAt: "2026-12-21T15:20:00.000Z",
        createdByAdminEmail: "denner@freela.com",
        cancelledAt: null,
        cancelledByAdminEmail: null,
        kind: "RENEWAL",
        coversPeriodStart: "2027-01-20T02:59:59.999Z",
        coversPeriodEnd: "2027-02-20T02:59:59.999Z",
        coversFromDate: "2027-01-20",
        coversUntilDate: "2027-02-19",
        currentPriceInCents: 19900,
        priceChanged: false,
        stale: false,
      },
      reused: false,
      replacedChargeId: "r-1",
    });
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    expect(
      await screen.findByText(
        "Há um Pix em aberto com o valor antigo: R$ 299,00 (Premium, renovação de 20/01/2027 a 19/02/2027). O valor de agora é R$ 199,00. O Pix não muda sozinho, porque a empresa pode já estar com o código.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo com R$ 199,00" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Gerar de novo com R$ 199,00?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "O Pix de R$ 299,00 será cancelado na Woovi. Se a empresa já tiver o código antigo, ele para de funcionar. Gerar de novo?",
      ),
    ).toBeInTheDocument();
    expect(api.openRenewalCharge).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar o antigo e gerar" }));

    await waitFor(() => expect(api.openRenewalCharge).toHaveBeenCalledTimes(1));
    // O valor nunca vai no pedido: a API cobra o de agora.
    expect(api.openRenewalCharge.mock.calls[0]).toEqual(["store-1", { regenerate: true }]);
    expect(api.openPlanCharge).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Pix novo gerado. O antigo foi cancelado: avise a empresa que o código antigo não vale mais.",
      ),
    );
  });

  it("renovação na tolerância (o ciclo já acabou): sem \"Gerar de novo\", com o porquê", async () => {
    api.getPlanPrices.mockResolvedValue(
      data({ openCharges: [{ ...OLD_RENEWAL, coversPeriodStart: "2026-12-20T02:59:59.999Z" }] }),
    );
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    expect(
      await screen.findByText(
        "O ciclo já acabou e a empresa está na tolerância. O Pix da renovação não pode ser trocado agora: ela paga o que já tem.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar de novo/ })).not.toBeInTheDocument();
  });

  it("troca aberta pela empresa: gerar de novo sai em nome da equipe e manda só o plano", async () => {
    api.getPlanPrices.mockResolvedValue(data({ openCharges: [OLD_UPGRADE_BY_COMPANY] }));
    api.openPlanCharge.mockResolvedValue({
      charge: {
        id: "u-2",
        planCode: "VIP",
        amountInCents: 4990,
        status: "PENDING",
        displayStatus: "AWAITING_PAYMENT",
        brCode: "000201",
        qrCodeImage: null,
        paymentLinkUrl: null,
        expiresAt: "2026-12-22T15:20:00.000Z",
        paidAt: null,
        createdAt: "2026-12-21T15:20:00.000Z",
        createdByAdminEmail: "denner@freela.com",
        cancelledAt: null,
        cancelledByAdminEmail: null,
      },
      reused: false,
    });
    renderSection(); // loja no Grátis: o Vip é subida

    expect(
      await screen.findByText(/Há um Pix em aberto com o valor antigo: R\$ 69,90 \(Vip, troca de plano, vale até 22\/12\/2026, 14h32\)/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo com R$ 49,90" }));

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        "Este Pix foi gerado pela empresa. O novo sai em nome da equipe: mande o código a ela.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar o antigo e gerar" }));

    await waitFor(() => expect(api.openPlanCharge).toHaveBeenCalledTimes(1));
    expect(api.openPlanCharge.mock.calls[0]).toEqual(["store-1", "VIP"]);
    expect(api.openRenewalCharge).not.toHaveBeenCalled();
  });

  it("troca da empresa com a subida pelo painel recusada (cortesia): só \"Cancelar este Pix\"", async () => {
    api.getPlanPrices.mockResolvedValue(data({ openCharges: [OLD_UPGRADE_BY_COMPANY] }));
    api.cancelPlanCharge.mockResolvedValue({});
    renderSection({ courtesyUntil: "2027-01-20T02:59:59.999Z" });

    await screen.findByText(/Há um Pix em aberto com o valor antigo/);
    expect(screen.queryByRole("button", { name: /Gerar de novo/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar este Pix" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Cancelar este Pix?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sim, cancelar o Pix" }));

    await waitFor(() => expect(api.cancelPlanCharge).toHaveBeenCalledTimes(1));
    expect(api.cancelPlanCharge.mock.calls[0]).toEqual(["store-1", "u-1"]);
    expect(api.openPlanCharge).not.toHaveBeenCalled();
  });

  it("troca para plano que não é subida (loja já no Premium): só \"Cancelar este Pix\"", async () => {
    api.getPlanPrices.mockResolvedValue(data({ openCharges: [OLD_UPGRADE_BY_COMPANY] }));
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    expect(await screen.findByRole("button", { name: "Cancelar este Pix" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar de novo/ })).not.toBeInTheDocument();
  });

  it("\"Voltar\" não gera nada; \"Deixar como está\" fecha a caixa", async () => {
    api.getPlanPrices.mockResolvedValue(data({ openCharges: [OLD_RENEWAL] }));
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    fireEvent.click(await screen.findByRole("button", { name: "Gerar de novo com R$ 199,00" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Deixar como está" }));
    expect(screen.queryByText(/Há um Pix em aberto com o valor antigo/)).not.toBeInTheDocument();
    expect(api.openRenewalCharge).not.toHaveBeenCalled();
  });

  it("depois de salvar, mostra o Pix com valor antigo que a resposta trouxe", async () => {
    api.setPlanPrice.mockResolvedValue({
      price: PREMIUM_199,
      changed: true,
      openCharges: [OLD_RENEWAL],
    });
    // A leitura seguinte (depois de gravar) já traz o preço novo e o Pix velho.
    api.getPlanPrices
      .mockResolvedValueOnce(data())
      .mockResolvedValue(data({ prices: [VIP, PREMIUM_199], openCharges: [OLD_RENEWAL] }));
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });
    const row = rowOf(await screen.findByText("Premium · R$ 299,00/mês, preço da tabela"));
    fireEvent.click(within(row).getByRole("button", { name: "Combinar preço" }));
    fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), { target: { value: "199,00" } });
    fireEvent.change(screen.getByLabelText("Motivo"), {
      target: { value: "Desconto combinado pelo Diego em 21/12 (de 299 por 199)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preço" }));

    await waitFor(() => expect(api.setPlanPrice).toHaveBeenCalledTimes(1));
    expect(api.setPlanPrice.mock.calls[0]).toEqual([
      "store-1",
      "ENTERPRISE",
      { amountInCents: 19900, reason: "Desconto combinado pelo Diego em 21/12 (de 299 por 199)" },
    ]);
    expect(await screen.findByText(/Há um Pix em aberto com o valor antigo: R\$ 299,00/)).toBeInTheDocument();
    expect(screen.getByText("Premium · R$ 199,00/mês (catálogo R$ 299,00)")).toBeInTheDocument();
  });
});
