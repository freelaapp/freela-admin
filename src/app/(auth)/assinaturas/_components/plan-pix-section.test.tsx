import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminPlanCharge,
  OpenPlanChargeResult,
  PlanCode,
  StorePlanPrice,
} from "@/modules/admin/infrastructure/subscriptions-api";

import { PlanPixSection, type StorePlanPricesRead } from "./plan-pix-section";

const api = vi.hoisted(() => ({
  listActivePlanPrices: vi.fn(),
  listPlanCharges: vi.fn(),
  openPlanCharge: vi.fn(),
  cancelPlanCharge: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CHARGES_KEY = ["admin", "subscriptions", "store-1", "plan-charges"];
const DETAIL_KEY = ["admin", "subscriptions", "store-1"];
const LIST_KEY = ["admin", "subscriptions", { page: 1 }];

const PENDING: AdminPlanCharge = {
  id: "ch-1",
  planCode: "VIP",
  amountInCents: 6990,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126580014br.gov.bcb.pix-ch-1",
  qrCodeImage: "https://api.woovi.com/qr/ch-1.png",
  paymentLinkUrl: "https://woovi.com/pay/ch-1",
  expiresAt: "2026-12-21T17:32:00.000Z", // 21/12 às 14:32 em Brasília
  paidAt: null,
  createdAt: "2026-12-20T17:32:00.000Z",
  createdByAdminEmail: "fulano@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
};

const closed = (over: Partial<AdminPlanCharge>): AdminPlanCharge => ({
  ...PENDING,
  brCode: null,
  qrCodeImage: null,
  paymentLinkUrl: null,
  ...over,
});

const PAID = closed({ status: "PAID", displayStatus: "PAID", paidAt: "2026-12-20T17:40:00.000Z" });
const CANCELLED = closed({
  status: "CANCELLED",
  displayStatus: "CANCELLED",
  cancelledAt: "2026-12-20T17:45:00.000Z",
  cancelledByAdminEmail: "ana@freela.com",
});
// Continua PENDING no banco: "vencido" é calculado pela API na leitura.
const EXPIRED = closed({ displayStatus: "EXPIRED", expiresAt: "2026-12-19T17:32:00.000Z" });
const PAID_NOT_APPLIED = closed({
  id: "ch-0",
  status: "CANCELLED",
  displayStatus: "PAID_NOT_APPLIED",
  paidAt: "2026-12-19T12:00:00.000Z",
  cancelledAt: "2026-12-19T11:00:00.000Z",
  cancelledByAdminEmail: "system:direct-assign",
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
    paidAheadUntil?: string | null;
  } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <PlanPixSection
        storeId="store-1"
        currentPlan={props.currentPlan ?? { code: "FREE", monthlyPriceInCents: 0 }}
        courtesyUntil={props.courtesyUntil ?? null}
        planPrices={props.planPrices}
        paidAheadUntil={props.paidAheadUntil}
      />
    </QueryClientProvider>,
  );
  return client;
}

const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  // Tabela de planos: Grátis R$ 0, Vip R$ 69,90, Premium R$ 299,00.
  api.listActivePlanPrices.mockResolvedValue([
    { code: "FREE", monthlyPriceInCents: 0 },
    { code: "VIP", monthlyPriceInCents: 6990 },
    { code: "ENTERPRISE", monthlyPriceInCents: 29900 },
  ]);
  api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  // Só o relógio: agora é 20/12/2026, 15h em Brasília.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T18:00:00.000Z"));
});

afterEach(() => {
  // Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
  // automática da Testing Library só é registrada no primeiro arquivo que a importa,
  // e a tela de um teste ficaria no documento do seguinte.
  cleanup();
  vi.useRealTimers();
});

describe("PlanPixSection — sem Pix em aberto", () => {
  it("mostra o valor no botão antes de gerar e diz que o plano só muda com o pagamento", async () => {
    renderSection();

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 69,90" })).toBeEnabled();
    expect(screen.getByText("Cobrar por Pix")).toBeInTheDocument();
    expect(screen.getByText("O plano só muda quando o pagamento cair.")).toBeInTheDocument();
    // De onde vem o valor: mensalidade cheia, da tabela de planos, sem proporcional.
    expect(
      screen.getByText(
        "Valor: R$ 69,90, a mensalidade cheia do plano Vip na tabela de planos. Sem proporcional. O Pix vale por 24 horas.",
      ),
    ).toBeInTheDocument();
    // Só os planos acima do atual: o Grátis não é opção.
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Vip · R$ 69,90/mês",
      "Premium · R$ 299,00/mês",
    ]);
  });

  it("a pílula só escolhe o plano; quem gera é o botão, e manda só a loja e o plano", async () => {
    let finish!: (result: OpenPlanChargeResult) => void;
    api.openPlanCharge.mockReturnValue(
      new Promise<OpenPlanChargeResult>((resolve) => {
        finish = resolve;
      }),
    );
    renderSection();
    await screen.findByRole("button", { name: "Gerar Pix de R$ 69,90" });

    fireEvent.click(screen.getByRole("radio", { name: "Premium · R$ 299,00/mês" }));
    expect(api.openPlanCharge).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Gerar Pix de R$ 299,00" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Vip · R$ 69,90/mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar Pix de R$ 69,90" }));

    await waitFor(() => expect(api.openPlanCharge).toHaveBeenCalledTimes(1));
    expect(api.openPlanCharge.mock.calls[0]).toEqual(["store-1", "VIP"]);
    // Enquanto gera, nada de segundo clique.
    expect(screen.getByRole("button", { name: "Gerar Pix de R$ 69,90" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Gerar Pix de R$ 69,90" }));
    expect(api.openPlanCharge).toHaveBeenCalledTimes(1);

    api.listPlanCharges.mockResolvedValue({ live: PENDING, recent: [PENDING] });
    await act(async () => finish({ charge: PENDING, reused: false }));

    expect(await screen.findByAltText("QR Code do Pix")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(
      "Pix gerado. O plano só muda quando o pagamento cair.",
    );
  });

  it("loja no Vip só pode ser cobrada pelo Premium", async () => {
    renderSection({ currentPlan: { code: "VIP", monthlyPriceInCents: 6990 } });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 299,00" })).toBeEnabled();
    expect(screen.getAllByRole("radio")).toHaveLength(1);
  });

  it("loja no plano mais alto: explica e não oferece Pix", async () => {
    renderSection({ currentPlan: { code: "ENTERPRISE", monthlyPriceInCents: 29900 } });

    expect(await screen.findByText(/já está no plano mais alto/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
  });

  it("loja em cortesia: bloco desligado, com a explicação", async () => {
    renderSection({ courtesyUntil: "2027-01-20T02:59:59.999Z" }); // 19/01/2027 em Brasília

    expect(
      await screen.findByText(
        "Empresa em cortesia até 19/01/2027. Encerre a cortesia para cobrar por Pix.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("cortesia que já acabou não trava o Pix", async () => {
    renderSection({ courtesyUntil: "2026-12-01T02:59:59.999Z" });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 69,90" })).toBeEnabled();
  });

  it("sem o preço dos planos não há botão de gerar", async () => {
    api.listActivePlanPrices.mockRejectedValue(new Error("Network Error"));
    renderSection();

    expect(await screen.findByText(/Não foi possível carregar o preço dos planos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
  });

  it("API que ainda não tem a rota (404 na consulta): aviso discreto, sem botão e sem alerta", async () => {
    api.listPlanCharges.mockRejectedValue(apiError(404, { error: { message: "Cannot GET" } }));
    renderSection();

    expect(
      await screen.findByText("Não foi possível consultar o Pix desta empresa."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(api.listPlanCharges).toHaveBeenCalledTimes(1);
  });
});

describe("PlanPixSection — com Pix pendente", () => {
  beforeEach(() => {
    api.listPlanCharges.mockResolvedValue({ live: PENDING, recent: [PENDING] });
  });

  it("mostra QR Code, copia e cola, link, valor, validade em Brasília e a situação", async () => {
    renderSection();

    expect(await screen.findByAltText("QR Code do Pix")).toHaveAttribute(
      "src",
      "https://api.woovi.com/qr/ch-1.png",
    );
    expect(screen.getByText("Vip · R$ 69,90")).toBeInTheDocument();
    expect(screen.getByText("Pendente")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Valor: mensalidade cheia do plano Vip, da tabela de planos, lida na hora de gerar. Sem proporcional.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(PENDING.brCode as string)).toBeInTheDocument();
    expect(
      screen.getByText("Pagável até 21/12 às 14:32 (horário de Brasília)."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pix gerado por fulano@freela\.com\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir link de pagamento" })).toHaveAttribute(
      "href",
      "https://woovi.com/pay/ch-1",
    );
    expect(screen.getByRole("button", { name: "Cancelar este Pix" })).toBeEnabled();
    // Com Pix em aberto não se gera outro por aqui.
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
  });

  it("'Copiar código Pix' copia o copia e cola", async () => {
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Copiar código Pix" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PENDING.brCode));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Código Pix copiado."));
  });

  it("mostra o valor gravado na cobrança, não o da tabela de agora", async () => {
    const older = { ...PENDING, amountInCents: 5990 };
    api.listPlanCharges.mockResolvedValue({ live: older, recent: [older] });
    renderSection();

    expect(await screen.findByText("Vip · R$ 59,90")).toBeInTheDocument();
  });

  it("Pix aberto pela própria empresa (reaproveitado): diz de onde veio", async () => {
    const bySite = { ...PENDING, createdByAdminEmail: null };
    api.listPlanCharges.mockResolvedValue({ live: bySite, recent: [bySite] });
    renderSection();

    expect(
      await screen.findByText(/Pix aberto pela empresa \(site ou app\)\./),
    ).toBeInTheDocument();
  });

  it("sem imagem do QR (ou imagem fora de https): fica o copia e cola", async () => {
    const noImage = { ...PENDING, qrCodeImage: "http://inseguro.example/qr.png" };
    api.listPlanCharges.mockResolvedValue({ live: noImage, recent: [noImage] });
    renderSection();

    expect(await screen.findByText(/A imagem do QR Code não veio/)).toBeInTheDocument();
    expect(screen.queryByAltText("QR Code do Pix")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar código Pix" })).toBeInTheDocument();
  });

  it("'Cancelar este Pix' só chama a API depois da confirmação com o aviso", async () => {
    api.cancelPlanCharge.mockResolvedValue(CANCELLED);
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar este Pix" }));

    expect(api.cancelPlanCharge).not.toHaveBeenCalled();
    expect(screen.getByText("Cancelar este Pix?")).toBeInTheDocument();
    expect(
      screen.getByText(/app desatualizado, ela pode ver "Plano ativado" por engano\. Avise a empresa\./),
    ).toBeInTheDocument();

    // "Voltar" fecha sem cancelar.
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByText("Cancelar este Pix?")).not.toBeInTheDocument();
    expect(api.cancelPlanCharge).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar este Pix" }));
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [CANCELLED] });
    fireEvent.click(screen.getByRole("button", { name: "Sim, cancelar o Pix" }));

    await waitFor(() => expect(api.cancelPlanCharge).toHaveBeenCalledTimes(1));
    // Sem corpo: só a loja e a cobrança.
    expect(api.cancelPlanCharge.mock.calls[0]).toEqual(["store-1", "ch-1"]);
    await waitFor(() => expect(screen.queryByText("Cancelar este Pix?")).not.toBeInTheDocument());
    expect(await screen.findByText("Cancelado")).toBeInTheDocument();
    expect(screen.getByText(/cancelado em 20\/12 às 14:45 por ana@freela\.com/)).toBeInTheDocument();
    expect(screen.queryByAltText("QR Code do Pix")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar Pix de R$ 69,90" })).toBeEnabled();
  });
});

describe("PlanPixSection — a situação muda com a tela aberta", () => {
  it("Pix pago na consulta seguinte: confirma, some o QR e recarrega a lista e o detalhe", async () => {
    api.listPlanCharges
      .mockResolvedValueOnce({ live: PENDING, recent: [PENDING] })
      .mockResolvedValue({ live: null, recent: [PAID] });
    const client = renderSection();
    client.setQueryData(DETAIL_KEY, { plan: { code: "FREE" } });
    client.setQueryData(LIST_KEY, { rows: [] });
    await screen.findByAltText("QR Code do Pix");

    // A consulta do relógio, aqui adiantada.
    await act(async () => {
      await client.invalidateQueries({ queryKey: CHARGES_KEY });
    });

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Pagamento confirmado. Plano trocado para Vip."),
    );
    expect(screen.queryByAltText("QR Code do Pix")).not.toBeInTheDocument();
    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(screen.getByText(/pago em 20\/12 às 14:40/)).toBeInTheDocument();
    expect(client.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
    expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
  });

  it("Pix cancelado por fora (o plano foi trocado direto): não diz que foi pago", async () => {
    const byDirectChange = { ...CANCELLED, cancelledByAdminEmail: "system:direct-assign" };
    api.listPlanCharges
      .mockResolvedValueOnce({ live: PENDING, recent: [PENDING] })
      .mockResolvedValue({ live: null, recent: [byDirectChange] });
    const client = renderSection();
    await screen.findByAltText("QR Code do Pix");

    await act(async () => {
      await client.invalidateQueries({ queryKey: CHARGES_KEY });
    });

    expect(await screen.findByText("Cancelado")).toBeInTheDocument();
    expect(
      screen.getByText(/cancelado em 20\/12 às 14:45 porque o plano foi trocado direto/),
    ).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("a confirmação de cancelar não reabre sozinha no Pix seguinte", async () => {
    const next = { ...PENDING, id: "ch-2" };
    api.listPlanCharges
      .mockResolvedValueOnce({ live: PENDING, recent: [PENDING] })
      .mockResolvedValue({ live: next, recent: [next, PAID] });
    const client = renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar este Pix" }));
    expect(screen.getByText("Cancelar este Pix?")).toBeInTheDocument();

    await act(async () => {
      await client.invalidateQueries({ queryKey: CHARGES_KEY });
    });

    await waitFor(() => expect(screen.queryByText("Cancelar este Pix?")).not.toBeInTheDocument());
    expect(api.cancelPlanCharge).not.toHaveBeenCalled();
  });
});

describe("PlanPixSection — último Pix e cobranças anteriores", () => {
  it("vencido: mostra 'Vencido' e o botão vira 'Gerar novo Pix'", async () => {
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [EXPIRED] });
    renderSection();

    expect(await screen.findByText("Vencido")).toBeInTheDocument();
    expect(screen.getByText(/venceu em 19\/12 às 14:32/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar novo Pix de R$ 69,90" })).toBeEnabled();
    expect(screen.queryByAltText("QR Code do Pix")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar este Pix" })).not.toBeInTheDocument();
  });

  it("pago depois de cancelado: aviso em vermelho de que o plano NÃO foi trocado", async () => {
    api.listPlanCharges.mockResolvedValue({ live: PENDING, recent: [PENDING, PAID_NOT_APPLIED] });
    renderSection();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Pago depois de cancelado: o plano NÃO foi trocado.");
    expect(within(alert).getByRole("link", { name: /Financeiro › Planos de assinatura/ })).toHaveAttribute(
      "href",
      "/financeiro?aba=planos",
    );
    // Na lista, nem "Pago" nem "Cancelado".
    expect(screen.getByText("Pago sem trocar o plano")).toBeInTheDocument();
    expect(screen.queryByText("Pago")).not.toBeInTheDocument();
    expect(screen.queryByText("Cancelado")).not.toBeInTheDocument();
  });

  it("lista as cobranças anteriores com a situação de cada uma", async () => {
    const olderPaid = { ...PAID, id: "ch-9", planCode: "ENTERPRISE", amountInCents: 29900 };
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [CANCELLED, olderPaid] });
    renderSection();

    expect(await screen.findByText("Cobranças anteriores")).toBeInTheDocument();
    expect(screen.getByText("Último Pix")).toBeInTheDocument();
    expect(screen.getByText("Cancelado")).toBeInTheDocument();
    expect(screen.getByText("Premium · R$ 299,00")).toBeInTheDocument();
    expect(screen.getByText("Pago")).toBeInTheDocument();
  });
});

// ─── Preço combinado da empresa (21/12/2026, 8.1.4 / T-ADM-5) ───────────────
// A API cobra no Pix de troca o preço combinado da loja. Sem `planPrices`, os
// testes acima são a foto do texto de antes, que não muda.

const storePrice = (over: Partial<StorePlanPrice>): StorePlanPrice => ({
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
const VIP_TABLE = storePrice({ planCode: "VIP", planName: "Vip", catalogPriceInCents: 6990, chargedPriceInCents: 6990 });
const PREMIUM_TABLE = storePrice({});
/** O desconto do Coco Bambu JK: Premium de R$ 299,00 por R$ 199,00. */
const PREMIUM_199 = storePrice({ storePriceInCents: 19900, chargedPriceInCents: 19900, source: "STORE" });

const read = (prices: StorePlanPrice[] | null, over: Partial<StorePlanPricesRead> = {}): StorePlanPricesRead => ({
  data: prices ? { storeId: "store-1", prices, openCharges: [] } : null,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
  ...over,
});

describe("PlanPixSection — preço combinado da empresa", () => {
  it("(a) lista da loja sem preço combinado: os mesmos textos e valores de antes", async () => {
    renderSection({ planPrices: read([VIP_TABLE, PREMIUM_TABLE]) });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 69,90" })).toBeEnabled();
    expect(
      screen.getByText(
        "Valor: R$ 69,90, a mensalidade cheia do plano Vip na tabela de planos. Sem proporcional. O Pix vale por 24 horas.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Vip · R$ 69,90/mês",
      "Premium · R$ 299,00/mês",
    ]);
  });

  it("(a) API sem a rota do preço (data null): como antes", async () => {
    renderSection({ currentPlan: { code: "VIP", monthlyPriceInCents: 6990 }, planPrices: read(null) });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 299,00" })).toBeEnabled();
  });

  it("(b) Premium combinado a R$ 199,00: rótulo, texto e botão com o combinado; o pedido leva só a loja e o plano", async () => {
    api.openPlanCharge.mockResolvedValue({ charge: { ...PENDING, planCode: "ENTERPRISE", amountInCents: 19900 }, reused: false });
    renderSection({
      currentPlan: { code: "VIP", monthlyPriceInCents: 6990 },
      planPrices: read([VIP_TABLE, PREMIUM_199]),
    });

    const button = await screen.findByRole("button", { name: "Gerar Pix de R$ 199,00" });
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Premium · R$ 199,00/mês",
    ]);
    expect(
      screen.getByText(
        "Valor: R$ 199,00, o preço combinado desta empresa para o Premium (catálogo R$ 299,00). Sem proporcional. O Pix vale por 24 horas.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/R\$ 299,00, a mensalidade cheia/)).not.toBeInTheDocument();

    fireEvent.click(button);
    await waitFor(() => expect(api.openPlanCharge).toHaveBeenCalledTimes(1));
    // Nunca vai valor no pedido: quem decide é a API.
    expect(api.openPlanCharge.mock.calls[0]).toEqual(["store-1", "ENTERPRISE"]);
  });

  it("R3: loja no Vip com o Premium combinado a R$ 49,90 (abaixo do Vip) ainda vê o Premium", async () => {
    renderSection({
      currentPlan: { code: "VIP", monthlyPriceInCents: 6990 },
      planPrices: read([VIP_TABLE, storePrice({ storePriceInCents: 4990, chargedPriceInCents: 4990, source: "STORE" })]),
    });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 49,90" })).toBeEnabled();
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Premium · R$ 49,90/mês",
    ]);
  });

  it("preço da empresa ainda carregando: sem botão de gerar (não mostra o valor da tabela)", async () => {
    renderSection({ planPrices: { ...read(null), data: undefined } });

    expect(await screen.findByText("Carregando os planos…")).toBeInTheDocument();
    // A tabela e os Pix já chegaram; mesmo assim, nada de botão.
    await waitFor(() => expect(api.listActivePlanPrices).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/R\$ 69,90/)).not.toBeInTheDocument();
  });

  it("preço da empresa com erro: explica, sem botão de gerar, e 'Tentar de novo' lê de novo", async () => {
    const refetch = vi.fn();
    renderSection({ planPrices: { ...read(null), data: undefined, isError: true, refetch } });

    expect(
      await screen.findByText("Não foi possível carregar o preço desta empresa. Sem o preço, o Pix não é gerado."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Carregando os planos…")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  describe("Pix em aberto", () => {
    const LIVE_199 = { ...PENDING, planCode: "ENTERPRISE", amountInCents: 19900 };
    const LIVE_299 = { ...PENDING, planCode: "ENTERPRISE", amountInCents: 29900 };

    it("(b) Pix com o preço combinado: diz que é o combinado, não 'da tabela de planos'", async () => {
      api.listPlanCharges.mockResolvedValue({ live: LIVE_199, recent: [LIVE_199] });
      renderSection({ planPrices: read([VIP_TABLE, PREMIUM_199]) });

      expect(await screen.findByText("Premium · R$ 199,00")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Valor: R$ 199,00, o preço combinado desta empresa para o Premium (catálogo R$ 299,00), lido na hora de gerar. Sem proporcional.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/da tabela de planos/)).not.toBeInTheDocument();
      expect(screen.queryByText(/valor antigo/)).not.toBeInTheDocument();
    });

    it("(a) Pix com o valor da tabela e sem preço combinado: o texto de antes", async () => {
      api.listPlanCharges.mockResolvedValue({ live: LIVE_299, recent: [LIVE_299] });
      renderSection({ planPrices: read([VIP_TABLE, PREMIUM_TABLE]) });

      expect(
        await screen.findByText(
          "Valor: mensalidade cheia do plano Premium, da tabela de planos, lida na hora de gerar. Sem proporcional.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/valor antigo/)).not.toBeInTheDocument();
    });

    it("Pix de R$ 299,00 de antes do desconto: valor gravado e a linha do valor antigo", async () => {
      api.listPlanCharges.mockResolvedValue({ live: LIVE_299, recent: [LIVE_299] });
      renderSection({ planPrices: read([VIP_TABLE, PREMIUM_199]) });

      expect(
        await screen.findByText(
          "Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00. Para cobrar o valor novo, cancele este Pix e gere outro.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Valor: R$ 299,00, gravado no Pix na hora de gerar. Sem proporcional."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/da tabela de planos/)).not.toBeInTheDocument();
      // A ação para isso está no próprio bloco.
      expect(screen.getByRole("button", { name: "Cancelar este Pix" })).toBeEnabled();
    });

    it("Pix de valor antigo com a empresa em cortesia: sem mandar cancelar e gerar outro (não daria)", async () => {
      api.listPlanCharges.mockResolvedValue({ live: LIVE_299, recent: [LIVE_299] });
      renderSection({
        courtesyUntil: "2027-01-20T02:59:59.999Z",
        planPrices: read([VIP_TABLE, PREMIUM_199]),
      });

      expect(
        await screen.findByText("Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/cancele este Pix e gere outro/)).not.toBeInTheDocument();
    });

    it("preço da empresa ainda carregando: mostra o valor do Pix, sem dizer de onde veio", async () => {
      api.listPlanCharges.mockResolvedValue({ live: LIVE_199, recent: [LIVE_199] });
      renderSection({ planPrices: { ...read(null), data: undefined } });

      expect(await screen.findByText("Premium · R$ 199,00")).toBeInTheDocument();
      expect(screen.queryByText(/Valor:/)).not.toBeInTheDocument();
      expect(screen.getByAltText("QR Code do Pix")).toBeInTheDocument();
    });
  });
});

describe("PlanPixSection — empresa que já pagou o próximo ciclo (R16)", () => {
  const PAID_TEXT =
    "Esta empresa já pagou o próximo ciclo (até 19/02/2027). Se ela subir de plano por Pix agora, o plano novo vale no dia do pagamento e o fim do ciclo continua em 19/02/2027.";

  it("avisa que o fim do ciclo pago continua, antes de gerar", async () => {
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
    renderSection({
      currentPlan: { code: "VIP", monthlyPriceInCents: 6990 },
      paidAheadUntil: "2027-02-20T02:59:59.999Z",
    });

    expect(await screen.findByText(PAID_TEXT)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 299,00" })).toBeInTheDocument();
  });

  it("sem o sinal: nenhum aviso novo", async () => {
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
    renderSection({ currentPlan: { code: "VIP", monthlyPriceInCents: 6990 } });

    expect(await screen.findByRole("button", { name: "Gerar Pix de R$ 299,00" })).toBeInTheDocument();
    expect(screen.queryByText(/já pagou o próximo ciclo/)).not.toBeInTheDocument();
  });

  it("empresa em cortesia: o aviso não aparece (não dá para gerar)", async () => {
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [] });
    renderSection({
      currentPlan: { code: "VIP", monthlyPriceInCents: 6990 },
      courtesyUntil: "2027-03-20T02:59:59.999Z",
      paidAheadUntil: "2027-02-20T02:59:59.999Z",
    });

    expect(await screen.findByText(/Encerre a cortesia para cobrar por Pix/)).toBeInTheDocument();
    expect(screen.queryByText(/já pagou o próximo ciclo/)).not.toBeInTheDocument();
  });
});

describe("PlanPixSection — cobrança de troca paga no cartão", () => {
  it("mostra 'Cartão' com bandeira e final, e não chama a linha de Pix", async () => {
    const card = closed({
      id: "ch-7",
      status: "PAID",
      displayStatus: "PAID",
      paidAt: "2026-12-20T17:40:00.000Z",
      method: "CARD",
      cardBrand: "VISA",
      cardLast4: "1234",
    });
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [card] });
    renderSection();

    expect(await screen.findByText("Última cobrança no cartão")).toBeInTheDocument();
    expect(screen.getByText("Cartão Visa final 1234")).toBeInTheDocument();
    expect(screen.queryByText("Último Pix")).not.toBeInTheDocument();
  });

  it("troca no cartão esperando o pagamento, contestada ou estornada: a linha diz", async () => {
    const waiting = closed({ id: "ch-8", displayStatus: "AWAITING_PAYMENT", method: "CARD" });
    const disputed = closed({
      id: "ch-6",
      status: "PAID",
      displayStatus: "PAID",
      paidAt: "2026-12-19T12:00:00.000Z",
      method: "CARD",
      chargebackStatus: "REQUESTED",
      refundedAt: "2026-12-20T12:00:00.000Z",
    });
    api.listPlanCharges.mockResolvedValue({ live: null, recent: [waiting, disputed] });
    renderSection();

    expect(await screen.findByText(/esperando o cartão até 21\/12 às 14:32/)).toBeInTheDocument();
    expect(
      screen.getByText(/pago em 19\/12 às 09:00 · contestado no banco · estornado em 20\/12 às 09:00/),
    ).toBeInTheDocument();
  });
});
