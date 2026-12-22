import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminPlanCard,
  AdminPlanCardView,
  OpenPlanCardLinkResult,
  PlanCode,
} from "@/modules/admin/infrastructure/subscriptions-api";

import { PlanCardSection } from "./plan-card-section";
import type { StorePlanPricesRead } from "./plan-pix-section";

const api = vi.hoisted(() => ({
  listActivePlanPrices: vi.fn(),
  getPlanCard: vi.fn(),
  openPlanCardLink: vi.fn(),
  stopPlanCard: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CARD_KEY = ["admin", "subscriptions", "store-1", "card"];
const DETAIL_KEY = ["admin", "subscriptions", "store-1"];

const ACTIVE: AdminPlanCardView = {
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
  checkoutExpiresAt: "2026-12-21T17:32:00.000Z",
  firstChargeOn: "2027-01-21",
  createdBy: "fulano@freela.com",
  createdAt: "2026-12-20T17:32:00.000Z",
  linkedAt: "2026-12-20T17:40:00.000Z", // 20/12 às 14:40 em Brasília
  stoppedAt: null,
  stopReason: null,
  stoppedBy: null,
  stopAttempts: 0,
};

const PENDING: AdminPlanCardView = {
  ...ACTIVE,
  status: "PENDING_SETUP",
  brand: null,
  last4: null,
  asaasSubscriptionId: null,
  asaasCustomerId: null,
  linkedAt: null,
  checkoutUrl: "https://www.asaas.com/checkoutSession/show?id=chk_abc",
  checkoutExpiresAt: "2026-12-21T17:32:00.000Z", // 21/12 às 14:32 em Brasília
};

const STOPPED: AdminPlanCardView = {
  ...ACTIVE,
  status: "STOPPED",
  stoppedAt: "2026-12-20T18:00:00.000Z", // 20/12 às 15:00
  stopReason: "CARD_REFUSED",
  stoppedBy: "system:asaas",
};

const cardData = (over: Partial<AdminPlanCard> = {}): AdminPlanCard => ({
  available: true,
  current: null,
  nextChargeAt: null,
  events: [],
  history: [],
  ...over,
});

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

function renderSection(
  props: {
    currentPlan?: { code: PlanCode; monthlyPriceInCents: number };
    courtesyUntil?: string | null;
    planPrices?: StorePlanPricesRead;
  } = {},
) {
  const client = new QueryClient({
    // A consulta do cartão tenta de novo em falha técnica: sem espera entre as tentativas.
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <PlanCardSection
        storeId="store-1"
        currentPlan={props.currentPlan ?? { code: "VIP", monthlyPriceInCents: 6990 }}
        courtesyUntil={props.courtesyUntil ?? null}
        currentPeriodEnd="2027-01-21T17:32:00.000Z"
        planPrices={props.planPrices}
      />
    </QueryClientProvider>,
  );
  return { client, container: view.container };
}

const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  api.listActivePlanPrices.mockResolvedValue([
    { code: "FREE", monthlyPriceInCents: 0 },
    { code: "VIP", monthlyPriceInCents: 6990 },
    { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  ]);
  api.getPlanCard.mockResolvedValue(cardData());
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  // Só o relógio: agora é 20/12/2026, 15h em Brasília.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T18:00:00.000Z"));
});

afterEach(() => {
  // Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
  // automática da Testing Library só é registrada no primeiro arquivo que a importa.
  cleanup();
  vi.useRealTimers();
});

describe("PlanCardSection — API sem o recurso", () => {
  it("rota que não existe (404): nada aparece, sem alerta", async () => {
    api.getPlanCard.mockRejectedValue(apiError(404, { error: { message: "Cannot GET" } }));
    const { container } = renderSection();

    await waitFor(() => expect(api.getPlanCard).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container).toBeEmptyDOMElement();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("falha técnica (500): aviso discreto com 'Tentar de novo'", async () => {
    api.getPlanCard.mockRejectedValue(apiError(500, { error: { message: "x" } }));
    renderSection();

    expect(
      await screen.findByText("Não foi possível consultar o cartão desta empresa."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Gerar link/ })).not.toBeInTheDocument();
  });

  it("chave da API desligada: a seção diz que está indisponível e não gera link", async () => {
    api.getPlanCard.mockResolvedValue(cardData({ available: false }));
    renderSection();

    expect(await screen.findByText("Mensalidade no cartão")).toBeInTheDocument();
    expect(
      screen.getByText("Indisponível por enquanto. O pagamento no cartão ainda não foi ligado."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar link/ })).not.toBeInTheDocument();
  });
});

describe("PlanCardSection — preço combinado da empresa", () => {
  const read = (over: Partial<StorePlanPricesRead>): StorePlanPricesRead => ({
    data: undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    ...over,
  });
  const premium = { code: "ENTERPRISE" as const, monthlyPriceInCents: 29900 };

  it("o link do plano atual mostra o valor combinado, que é o que o cartão vai cobrar", async () => {
    const PREMIUM_199 = {
      planCode: "ENTERPRISE",
      planName: "Premium",
      isActive: true,
      catalogPriceInCents: 29900,
      storePriceInCents: 19900,
      chargedPriceInCents: 19900,
      source: "STORE",
      updatedAt: null,
      updatedByAdminEmail: null,
    };
    renderSection({
      currentPlan: premium,
      planPrices: read({ data: { storeId: "store-1", prices: [PREMIUM_199], openCharges: [] } }),
    });

    expect(await screen.findByRole("button", { name: "Gerar link do cartão" })).toBeEnabled();
    expect(screen.getByRole("radio")).toHaveTextContent("Plano atual: Premium · R$ 199,00/mês");
    expect(screen.getByText(/A primeira cobrança de R\$ 199,00 é no fim do ciclo/)).toBeInTheDocument();
    expect(screen.queryByText(/299,00/)).not.toBeInTheDocument();
  });

  it("preço da empresa ainda não chegou ou falhou: sem botão de gerar", async () => {
    renderSection({ currentPlan: premium, planPrices: read({}) });
    expect(await screen.findByText("Carregando os planos…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar link/ })).not.toBeInTheDocument();
    cleanup();

    const failed = read({ isError: true });
    renderSection({ currentPlan: premium, planPrices: failed });
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(failed.refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Gerar link/ })).not.toBeInTheDocument();
  });
});

describe("PlanCardSection — sem cartão", () => {
  it("loja no Vip: ligar no plano atual primeiro, com o dia da primeira cobrança", async () => {
    renderSection();

    expect(await screen.findByRole("button", { name: "Gerar link do cartão" })).toBeEnabled();
    expect(screen.getByText("Esta empresa não tem cartão ligado.")).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Plano atual: Vip · R$ 69,90/mês",
      "Subir para Premium · R$ 299,00/mês",
    ]);
    expect(
      screen.getByText(
        "A empresa cadastra o cartão e nada é cobrado agora. A primeira cobrança de R$ 69,90 é no fim do ciclo pago, em 21/01/2027. Depois, todo mês. O link vale 24 horas.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Subir para Premium · R$ 299,00/mês" }));
    expect(
      screen.getByText(
        "A empresa paga R$ 299,00 no cartão na hora. O plano troca para Premium quando o pagamento cair. Depois, todo mês no cartão. O link vale 24 horas.",
      ),
    ).toBeInTheDocument();
    expect(api.openPlanCardLink).not.toHaveBeenCalled();
  });

  it("gera o link mandando só a loja e o plano, e já mostra o link para copiar", async () => {
    let finish!: (result: OpenPlanCardLinkResult) => void;
    api.openPlanCardLink.mockReturnValue(
      new Promise<OpenPlanCardLinkResult>((resolve) => {
        finish = resolve;
      }),
    );
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Gerar link do cartão" }));
    await waitFor(() => expect(api.openPlanCardLink).toHaveBeenCalledTimes(1));
    expect(api.openPlanCardLink.mock.calls[0]).toEqual(["store-1", "VIP"]);
    // Enquanto gera, nada de segundo clique.
    expect(screen.getByRole("button", { name: "Gerar link do cartão" })).toBeDisabled();

    api.getPlanCard.mockResolvedValue(cardData({ current: PENDING }));
    await act(async () =>
      finish({
        card: { ...PENDING, checkoutUrl: null },
        checkoutUrl: PENDING.checkoutUrl,
        expiresAt: PENDING.checkoutExpiresAt,
        reused: false,
      }),
    );

    expect(await screen.findByText(PENDING.checkoutUrl as string)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(
      "Link gerado. Copie e mande para a empresa. Vale por 24 horas.",
    );
    // Com link esperando o cadastro não se gera outro.
    expect(screen.queryByRole("button", { name: "Gerar link do cartão" })).not.toBeInTheDocument();
  });

  it("erro com código da rota: texto próprio", async () => {
    api.openPlanCardLink.mockRejectedValue(
      apiError(409, { error: { code: "CARD_ALREADY_ON", message: "texto da API" } }),
    );
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Gerar link do cartão" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("O cartão já está ligado neste plano."),
    );
  });

  it("loja em cortesia: explica e não oferece link", async () => {
    renderSection({ courtesyUntil: "2027-01-20T02:59:59.999Z" }); // 19/01/2027 em Brasília

    expect(
      await screen.findByText(
        "Empresa em cortesia até 19/01/2027. Encerre a cortesia para gerar o link do cartão.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar link/ })).not.toBeInTheDocument();
  });
});

describe("PlanCardSection — link esperando o cadastro", () => {
  beforeEach(() => {
    api.getPlanCard.mockResolvedValue(cardData({ current: PENDING }));
  });

  it("mostra o link, a validade em Brasília, quem gerou, e copia", async () => {
    renderSection();

    expect(await screen.findByText("Esperando o cadastro")).toBeInTheDocument();
    expect(screen.getByText("Nada é cobrado agora. Primeira cobrança em 21/01/2027.")).toBeInTheDocument();
    expect(screen.getByText("Vale até 21/12 às 14:32 (horário de Brasília).")).toBeInTheDocument();
    expect(screen.getByText(/Link gerado por fulano@freela\.com\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir link" })).toHaveAttribute(
      "href",
      PENDING.checkoutUrl,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PENDING.checkoutUrl));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copiado."));
  });

  it("troca paga no cartão: diz que cobra na hora", async () => {
    api.getPlanCard.mockResolvedValue(
      cardData({ current: { ...PENDING, purpose: "UPGRADE", planCode: "ENTERPRISE", amountInCents: 29900 } }),
    );
    renderSection();

    expect(
      await screen.findByText(
        "Troca para Premium: cobra R$ 299,00 na hora, quando a empresa cadastrar o cartão.",
      ),
    ).toBeInTheDocument();
  });

  it("link fora de https não vira link na tela", async () => {
    api.getPlanCard.mockResolvedValue(
      cardData({ current: { ...PENDING, checkoutUrl: "http://inseguro.example/c" } }),
    );
    renderSection();

    expect(await screen.findByText("O link não veio. Cancele e gere outro.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir link" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar link" })).not.toBeInTheDocument();
  });

  it("'Cancelar o link' só chama a API depois da confirmação", async () => {
    api.stopPlanCard.mockResolvedValue({ ...PENDING, status: "STOPPED", stopReason: "ADMIN_REQUEST" });
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar o link" }));
    expect(screen.getByText("Cancelar o link do cartão?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(api.stopPlanCard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar o link" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, cancelar o link" }));

    await waitFor(() => expect(api.stopPlanCard).toHaveBeenCalledTimes(1));
    expect(api.stopPlanCard.mock.calls[0]).toEqual(["store-1"]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Link cancelado. Nada foi cobrado."),
    );
  });

  it("a loja cadastrou o cartão com a tela aberta: avisa uma vez e recarrega o detalhe", async () => {
    api.getPlanCard
      .mockResolvedValueOnce(cardData({ current: PENDING }))
      .mockResolvedValue(cardData({ current: ACTIVE, nextChargeAt: "2027-01-21T17:32:00.000Z" }));
    const { client } = renderSection();
    client.setQueryData(DETAIL_KEY, { plan: { code: "VIP" } });
    await screen.findByText("Esperando o cadastro");

    // A consulta do relógio, aqui adiantada.
    await act(async () => {
      await client.invalidateQueries({ queryKey: CARD_KEY });
    });

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Cartão cadastrado. A mensalidade agora é cobrada no cartão.",
      ),
    );
    expect(screen.getByText("Ligado")).toBeInTheDocument();
    expect(client.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
  });
});

describe("PlanCardSection — troca paga no cartão cadastrada com a tela aberta", () => {
  it("não diz que o plano trocou: o plano só troca quando o pagamento cair", async () => {
    const upgrade = { ...PENDING, purpose: "UPGRADE", planCode: "ENTERPRISE", amountInCents: 29900 };
    api.getPlanCard
      .mockResolvedValueOnce(cardData({ current: upgrade }))
      .mockResolvedValue(cardData({ current: { ...upgrade, status: "ACTIVE" } }));
    const { client } = renderSection();
    await screen.findByText("Esperando o cadastro");

    await act(async () => {
      await client.invalidateQueries({ queryKey: CARD_KEY });
    });

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Cartão cadastrado. O plano troca para Premium quando o pagamento cair.",
      ),
    );
    expect(toast.success).not.toHaveBeenCalledWith(expect.stringMatching(/Plano trocado/));
  });
});

describe("PlanCardSection — cartão ligado", () => {
  beforeEach(() => {
    api.getPlanCard.mockResolvedValue(
      cardData({ current: ACTIVE, nextChargeAt: "2027-01-21T17:32:00.000Z" }),
    );
  });

  it("mostra plano, valor, bandeira, final e a próxima cobrança", async () => {
    renderSection();

    expect(await screen.findByText("Vip · R$ 69,90 por mês · Visa final 1234")).toBeInTheDocument();
    expect(screen.getByText("Ligado")).toBeInTheDocument();
    expect(screen.getByText("Próxima cobrança: 21/01/2027, R$ 69,90.")).toBeInTheDocument();
    expect(
      screen.getByText("Ligado em 20/12 às 14:40. Assinatura no Asaas: sub_abc."),
    ).toBeInTheDocument();
    // Ligar de novo no Vip sai; subir para o Premium no cartão continua possível.
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Subir para Premium · R$ 299,00/mês",
    ]);
  });

  it("'Desligar o cartão' só chama a API depois da confirmação", async () => {
    api.stopPlanCard.mockResolvedValue({
      ...STOPPED,
      stopReason: "ADMIN_REQUEST",
      stoppedBy: "ana@freela.com",
    });
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Desligar o cartão" }));
    expect(screen.getByText("Desligar o cartão?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "A cobrança no cartão para. O plano não muda. A próxima mensalidade será por Pix. A empresa pode ligar de novo depois.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(api.stopPlanCard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Desligar o cartão" }));
    api.getPlanCard.mockResolvedValue(
      cardData({ current: { ...STOPPED, stopReason: "ADMIN_REQUEST", stoppedBy: "ana@freela.com" } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Sim, desligar o cartão" }));

    await waitFor(() => expect(api.stopPlanCard).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Cartão desligado. A próxima mensalidade será por Pix.",
      ),
    );
    expect(
      await screen.findByText(
        "Desligado em 20/12 às 15:00 · motivo: um admin pediu · por ana@freela.com. A mensalidade é por Pix.",
      ),
    ).toBeInTheDocument();
  });

  it("o Asaas não confirmou na hora: avisa que o sistema tenta de novo", async () => {
    api.stopPlanCard.mockResolvedValue({ ...ACTIVE, status: "STOPPING", stopReason: "ADMIN_REQUEST" });
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Desligar o cartão" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desligar o cartão" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Pedido enviado. O Asaas ainda não confirmou. O sistema tenta de novo sozinho.",
      ),
    );
  });
});

describe("PlanCardSection — desligando, desligado e eventos", () => {
  it("desligando: explica, mostra as tentativas e a assinatura para apagar à mão", async () => {
    api.getPlanCard.mockResolvedValue(
      cardData({
        current: { ...ACTIVE, status: "STOPPING", stopReason: "PLAN_CHANGED", stopAttempts: 3 },
      }),
    );
    renderSection();

    expect(await screen.findByText("Desligando")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pedimos ao Asaas para parar de cobrar. Ele ainda não confirmou. O sistema tenta de novo sozinho.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Tentativas até agora: 3.")).toBeInTheDocument();
    expect(screen.getByText("Motivo: o plano foi trocado.")).toBeInTheDocument();
    expect(
      screen.getByText("Se não parar, apague à mão no painel do Asaas a assinatura sub_abc."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desligar o cartão" })).not.toBeInTheDocument();
  });

  it("desligado: diz quando, por quê e por quem, e deixa gerar outro link", async () => {
    api.getPlanCard.mockResolvedValue(cardData({ current: STOPPED }));
    renderSection();

    expect(
      await screen.findByText(
        "Desligado em 20/12 às 15:00 · motivo: o cartão foi recusado · pelo Asaas. A mensalidade é por Pix.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar link do cartão" })).toBeEnabled();
  });

  it("link vencido: diz que nada foi cobrado", async () => {
    api.getPlanCard.mockResolvedValue(cardData({ current: { ...PENDING, status: "EXPIRED" } }));
    renderSection();

    expect(await screen.findByText("Link vencido")).toBeInTheDocument();
    expect(screen.getByText("O link venceu sem cadastro. Nada foi cobrado.")).toBeInTheDocument();
  });

  it("últimos eventos e cartões anteriores", async () => {
    api.getPlanCard.mockResolvedValue(
      cardData({
        current: ACTIVE,
        events: [
          {
            at: "2026-12-20T17:40:00.000Z",
            kind: "PAYMENT_PAID",
            asaasEvent: "PAYMENT_CONFIRMED",
            note: "Mensalidade de dezembro paga.",
            actor: "system:asaas",
          },
          { at: "2026-12-20T17:32:00.000Z", kind: "SOMETHING_NEW", asaasEvent: null, note: null, actor: null },
        ],
        history: [{ ...STOPPED, id: "card-0" }],
      }),
    );
    renderSection();

    expect(await screen.findByText("Últimos eventos (2)")).toBeInTheDocument();
    expect(screen.getByText("Mensalidade paga")).toBeInTheDocument();
    expect(screen.getByText("Mensalidade de dezembro paga.")).toBeInTheDocument();
    expect(screen.getByText("20/12 às 14:40 · Asaas · PAYMENT_CONFIRMED")).toBeInTheDocument();
    // Tipo que a tela não conhece sai como veio.
    expect(screen.getByText("Outro evento do cartão (SOMETHING_NEW)")).toBeInTheDocument();
    expect(screen.getByText("Cartões anteriores")).toBeInTheDocument();
    expect(screen.getByText("Desligado")).toBeInTheDocument();
  });

  it("situação que a tela não conhece: mostra como veio, sem botão", async () => {
    api.getPlanCard.mockResolvedValue(cardData({ current: { ...ACTIVE, status: "PAUSED" } }));
    renderSection();

    expect(await screen.findByText("PAUSED")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desligar o cartão" })).not.toBeInTheDocument();
  });
});
