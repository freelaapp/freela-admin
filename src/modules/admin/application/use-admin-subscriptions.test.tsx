import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../infrastructure/subscriptions-api", () => ({
  adjustQuota: vi.fn().mockResolvedValue({}),
  assignPlan: vi.fn().mockResolvedValue({}),
  cancelPlanCharge: vi.fn(),
  extendPeriod: vi.fn().mockResolvedValue({}),
  getSubscription: vi.fn(),
  grantCourtesy: vi.fn().mockResolvedValue({}),
  grantFixedJobTrial: vi.fn().mockResolvedValue({}),
  listActivePlanPrices: vi.fn(),
  listPlanCharges: vi.fn(),
  listSubscriptions: vi.fn(),
  openPlanCharge: vi.fn(),
  revokeCourtesy: vi.fn().mockResolvedValue({}),
  revokeFixedJobTrial: vi.fn().mockResolvedValue({}),
  updateFixedJobTrial: vi.fn().mockResolvedValue({}),
}));

import {
  adjustQuota,
  assignPlan,
  cancelPlanCharge,
  extendPeriod,
  grantCourtesy,
  grantFixedJobTrial,
  listPlanCharges,
  openPlanCharge,
  revokeFixedJobTrial,
  updateFixedJobTrial,
  type AdminPlanCharge,
} from "../infrastructure/subscriptions-api";
import {
  PLAN_CHARGE_POLL_MS,
  planChargesKey,
  planChargesQueryOptions,
  planPricesKey,
  renewalChargeKey,
  usePlanChargeMutations,
  usePlanCharges,
  useSubscriptionMutations,
} from "./use-admin-subscriptions";

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => vi.clearAllMocks());
// Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
// automática da Testing Library só é registrada no primeiro arquivo que a importa, e
// um gancho que ficasse montado seguiria consultando o Pix no teste seguinte.
afterEach(() => cleanup());

/**
 * A API tem whitelist de campos: mandar `storeId` no corpo derrubava a chamada
 * inteira com 'O campo "storeId" não é permitido' (relato do dono, 09/09/2026,
 * no "Aplicar" da cota). O storeId vai na URL; o corpo leva só o que o DTO aceita.
 */
describe("useSubscriptionMutations — corpo sem storeId", () => {
  it("ajustar cota manda só { delta, note }", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.quota.mutate({ storeId: "store-1", delta: 5 });
    });
    await waitFor(() => expect(adjustQuota).toHaveBeenCalled());
    const [storeId, body] = vi.mocked(adjustQuota).mock.calls[0];
    expect(storeId).toBe("store-1");
    expect(body).not.toHaveProperty("storeId");
    expect(body.delta).toBe(5);
  });

  it("estender ciclo manda só { days, note }", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.extend.mutate({ storeId: "store-1", days: 30, note: "x" });
    });
    await waitFor(() => expect(extendPeriod).toHaveBeenCalled());
    const [, body] = vi.mocked(extendPeriod).mock.calls[0];
    expect(body).not.toHaveProperty("storeId");
    expect(body).toMatchObject({ days: 30, note: "x" });
  });

  it("cortesia manda só { planCode, months, note }", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.courtesy.mutate({ storeId: "store-1", months: 1, planCode: "BASIC" });
    });
    await waitFor(() => expect(grantCourtesy).toHaveBeenCalled());
    const [, body] = vi.mocked(grantCourtesy).mock.calls[0];
    expect(body).not.toHaveProperty("storeId");
    expect(body).toMatchObject({ months: 1, planCode: "BASIC" });
  });
});

/** Teste de vaga fixa: mesma regra — storeId na URL, corpo só com o que o DTO aceita. */
describe("useSubscriptionMutations — teste de vaga fixa", () => {
  it("liberar manda só { quota, days, note }", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.trialGrant.mutate({ storeId: "store-1", quota: 1, days: 14 });
    });
    await waitFor(() => expect(grantFixedJobTrial).toHaveBeenCalled());
    const [storeId, body] = vi.mocked(grantFixedJobTrial).mock.calls[0];
    expect(storeId).toBe("store-1");
    expect(body).toEqual({ quota: 1, days: 14 });
  });

  it("alterar manda só os campos preenchidos", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.trialUpdate.mutate({ storeId: "store-1", expiresOn: "2026-10-20" });
    });
    await waitFor(() => expect(updateFixedJobTrial).toHaveBeenCalled());
    const [, body] = vi.mocked(updateFixedJobTrial).mock.calls[0];
    expect(body).toEqual({ expiresOn: "2026-10-20" });
  });

  it("encerrar manda o motivo", async () => {
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.trialRevoke.mutate({ storeId: "store-1", note: "não vai usar" });
    });
    await waitFor(() => expect(revokeFixedJobTrial).toHaveBeenCalledWith("store-1", "não vai usar"));
  });
});

// ─── Pix na troca de plano (20/12/2026, cartão 0f9b8f97) ────────────────────

const DETAIL_KEY = ["admin", "subscriptions", "store-1"];
const LIST_KEY = ["admin", "subscriptions", { page: 1 }];

const PENDING: AdminPlanCharge = {
  id: "ch-1",
  planCode: "VIP",
  amountInCents: 6990,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126",
  qrCodeImage: "https://api.woovi.com/qr/ch-1.png",
  paymentLinkUrl: "https://woovi.com/pay/ch-1",
  expiresAt: "2026-12-21T17:32:00.000Z",
  paidAt: null,
  createdAt: "2026-12-20T17:32:00.000Z",
  createdByAdminEmail: "fulano@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
};
const PAID: AdminPlanCharge = {
  ...PENDING,
  status: "PAID",
  displayStatus: "PAID",
  brCode: null,
  qrCodeImage: null,
  paymentLinkUrl: null,
  paidAt: "2026-12-20T17:40:00.000Z",
};
const CANCELLED: AdminPlanCharge = {
  ...PAID,
  status: "CANCELLED",
  displayStatus: "CANCELLED",
  paidAt: null,
  cancelledAt: "2026-12-20T17:40:00.000Z",
  cancelledByAdminEmail: "system:direct-assign",
};

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

/** Um cliente só por teste, para conferir o que ficou guardado e o que foi invalidado. */
function clientWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, Wrapper };
}

const isInvalidated = (qc: QueryClient, key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated;

describe("trocar direto e cortesia com Pix em aberto", () => {
  it("trocar direto avisa que o Pix em aberto foi cancelado", async () => {
    vi.mocked(assignPlan).mockResolvedValueOnce({ cancelledPendingCharges: 1, cancelledRenewalCharges: 0 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.changePlan.mutate({ storeId: "store-1", planCode: "ENTERPRISE" });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Plano alterado. O Pix em aberto foi cancelado."),
    );
    // O clique de sempre: só a loja e o plano.
    expect(vi.mocked(assignPlan).mock.calls[0]).toEqual(["store-1", "ENTERPRISE"]);
  });

  it("sem Pix em aberto, a mensagem de sempre", async () => {
    vi.mocked(assignPlan).mockResolvedValueOnce({ cancelledPendingCharges: 0, cancelledRenewalCharges: 0 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.changePlan.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plano alterado."));
  });

  it("cortesia com Pix em aberto avisa junto", async () => {
    vi.mocked(grantCourtesy).mockResolvedValueOnce({
      cancelledPendingCharges: 1,
      cancelledRenewalCharges: 0,
      courtesyStartsAt: null,
    });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.courtesy.mutate({ storeId: "store-1", months: 1 });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Um mês de cortesia liberado. O Pix em aberto foi cancelado.",
      ),
    );
  });

  it("trocar direto recarrega também o Pix da loja", async () => {
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(planChargesKey("store-1"), { live: PENDING, recent: [PENDING] });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper: Wrapper });
    await act(async () => {
      result.current.changePlan.mutate({ storeId: "store-1", planCode: "ENTERPRISE" });
    });
    await waitFor(() => expect(isInvalidated(qc, planChargesKey("store-1"))).toBe(true));
  });
});

/**
 * R14 e R11 (08-preco-combinado.md, 8.1.5 e 8.1.7): estender, trocar direto e
 * cortesia cancelam o Pix da renovação que deixou de valer, e a cortesia de quem
 * já pagou o próximo ciclo começa depois dele. Sem os campos (API anterior), o
 * texto de sempre.
 */
describe("Pix da renovação cancelado e cortesia depois do mês pago", () => {
  it("trocar direto com o Pix da renovação cancelado: manda avisar a empresa", async () => {
    vi.mocked(assignPlan).mockResolvedValueOnce({ cancelledPendingCharges: 0, cancelledRenewalCharges: 1 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.changePlan.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Plano alterado. Pix da renovação cancelado: avise a empresa.",
      ),
    );
  });

  it("trocar direto com os dois Pix cancelados: as duas frases", async () => {
    vi.mocked(assignPlan).mockResolvedValueOnce({ cancelledPendingCharges: 1, cancelledRenewalCharges: 1 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.changePlan.mutate({ storeId: "store-1", planCode: "ENTERPRISE" });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Plano alterado. O Pix em aberto foi cancelado. Pix da renovação cancelado: avise a empresa.",
      ),
    );
  });

  it("estender com o Pix da renovação cancelado: manda avisar a empresa", async () => {
    vi.mocked(extendPeriod).mockResolvedValueOnce({ cancelledRenewalCharges: 1 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.extend.mutate({ storeId: "store-1", days: 2 });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ciclo estendido em 2 dias. Pix da renovação cancelado: avise a empresa.",
      ),
    );
  });

  it("estender sem Pix da renovação (ou API anterior): o texto de sempre", async () => {
    vi.mocked(extendPeriod).mockResolvedValueOnce({ cancelledRenewalCharges: 0 });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.extend.mutate({ storeId: "store-1", days: 30 });
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ciclo estendido em 30 dias."));
  });

  it("cortesia numa empresa que já pagou o próximo ciclo: diz quando a cortesia começa", async () => {
    vi.mocked(grantCourtesy).mockResolvedValueOnce({
      cancelledPendingCharges: 0,
      cancelledRenewalCharges: 1,
      // Fim do ciclo pago: 19/02/2027 23:59:59 em Brasília. A cortesia começa em 20/02.
      courtesyStartsAt: "2027-02-20T02:59:59.999Z",
    });
    const { result } = renderHook(() => useSubscriptionMutations("store-1"), { wrapper });
    await act(async () => {
      result.current.courtesy.mutate({ storeId: "store-1", months: 1 });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Um mês de cortesia liberado. A cortesia começa depois do mês já pago, em 20/02/2027. Pix da renovação cancelado: avise a empresa.",
      ),
    );
  });
});

describe("usePlanChargeMutations — gerar o Pix", () => {
  it("manda só a loja e o plano (nenhum valor) e já mostra o Pix gerado", async () => {
    vi.mocked(openPlanCharge).mockResolvedValue({ charge: PENDING, reused: false });
    const { qc, Wrapper } = clientWrapper();
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });

    await act(async () => {
      result.current.generate.mutate({ storeId: "store-1", planCode: "VIP" });
    });

    await waitFor(() => expect(openPlanCharge).toHaveBeenCalledTimes(1));
    expect(vi.mocked(openPlanCharge).mock.calls[0]).toEqual(["store-1", "VIP"]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Pix gerado. O plano só muda quando o pagamento cair.",
      ),
    );
    expect(qc.getQueryData(planChargesKey("store-1"))).toEqual({
      live: PENDING,
      recent: [PENDING],
    });
    // Gerar o Pix não muda o plano: a lista e o detalhe não são tocados.
    expect(assignPlan).not.toHaveBeenCalled();
  });

  it("Pix reaproveitado: diz que é o mesmo", async () => {
    vi.mocked(openPlanCharge).mockResolvedValue({ charge: PENDING, reused: true });
    const { Wrapper } = clientWrapper();
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });
    await act(async () => {
      result.current.generate.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Esta empresa já tinha este Pix em aberto. É o mesmo.",
      ),
    );
  });

  it("erro com código da rota: texto próprio, e o Pix da loja é lido de novo", async () => {
    vi.mocked(openPlanCharge).mockRejectedValue(
      apiError(422, { error: { code: "UNDER_COURTESY", message: "texto da API" } }),
    );
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(planChargesKey("store-1"), { live: null, recent: [] });
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });
    await act(async () => {
      result.current.generate.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
      ),
    );
    expect(isInvalidated(qc, planChargesKey("store-1"))).toBe(true);
  });

  it("falha técnica (Woovi fora, rota que a API ainda não tem): texto simples, nunca a mensagem crua", async () => {
    vi.mocked(openPlanCharge).mockRejectedValue(
      apiError(404, { error: { code: "NOT_FOUND", message: "Cannot POST /v1/admin/subscriptions/x/plan-charge" } }),
    );
    const { Wrapper } = clientWrapper();
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });
    await act(async () => {
      result.current.generate.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível gerar o Pix. Tente de novo em instantes.",
      ),
    );
  });
});

describe("usePlanChargeMutations — loja sem assinatura", () => {
  it("404 da rota: mostra o que a API disse, não 'tente de novo'", async () => {
    vi.mocked(openPlanCharge).mockRejectedValue(
      apiError(404, {
        error: { code: "NOT_FOUND", message: "Nenhuma assinatura encontrada para esta loja." },
      }),
    );
    const { Wrapper } = clientWrapper();
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });
    await act(async () => {
      result.current.generate.mutate({ storeId: "store-1", planCode: "VIP" });
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Nenhuma assinatura encontrada para esta loja."),
    );
  });
});

describe("usePlanChargeMutations — o preço combinado e a renovação andam junto", () => {
  it("cancelar o Pix de troca relê também o preço combinado e o Pix da renovação", async () => {
    // O Pix de troca aparece nos Pix em aberto do preço combinado e trava a
    // renovação (UPGRADE_OPEN): os três são lidos de novo juntos.
    vi.mocked(cancelPlanCharge).mockResolvedValue(CANCELLED);
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(planChargesKey("store-1"), { live: PENDING, recent: [PENDING] });
    qc.setQueryData(planPricesKey("store-1"), { storeId: "store-1", prices: [], openCharges: [] });
    qc.setQueryData(renewalChargeKey("store-1"), { preview: null, blocked: null, live: null, recent: [] });
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });

    await act(async () => {
      result.current.cancel.mutate({ storeId: "store-1", chargeId: "ch-1" });
    });

    await waitFor(() => expect(isInvalidated(qc, planChargesKey("store-1"))).toBe(true));
    expect(isInvalidated(qc, planPricesKey("store-1"))).toBe(true);
    expect(isInvalidated(qc, renewalChargeKey("store-1"))).toBe(true);
  });
});

describe("usePlanChargeMutations — cancelar o Pix", () => {
  it("manda só a loja e a cobrança e lê o Pix de novo", async () => {
    vi.mocked(cancelPlanCharge).mockResolvedValue(CANCELLED);
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(planChargesKey("store-1"), { live: PENDING, recent: [PENDING] });
    qc.setQueryData(DETAIL_KEY, { plan: { code: "FREE" } });
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });

    await act(async () => {
      result.current.cancel.mutate({ storeId: "store-1", chargeId: "ch-1" });
    });

    await waitFor(() => expect(cancelPlanCharge).toHaveBeenCalledTimes(1));
    expect(vi.mocked(cancelPlanCharge).mock.calls[0]).toEqual(["store-1", "ch-1"]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Pix cancelado. O plano não mudou."),
    );
    expect(isInvalidated(qc, planChargesKey("store-1"))).toBe(true);
    // Cancelar não muda o plano: o detalhe da loja fica como está.
    expect(isInvalidated(qc, DETAIL_KEY)).toBe(false);
  });

  it("Pix que já foi pago (409 CHARGE_NOT_PENDING): avisa e recarrega a lista e o detalhe", async () => {
    vi.mocked(cancelPlanCharge).mockRejectedValue(
      apiError(409, { error: { code: "CHARGE_NOT_PENDING", message: "texto da API" } }),
    );
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(planChargesKey("store-1"), { live: PENDING, recent: [PENDING] });
    qc.setQueryData(DETAIL_KEY, { plan: { code: "FREE" } });
    qc.setQueryData(LIST_KEY, { rows: [] });
    const { result } = renderHook(() => usePlanChargeMutations("store-1"), { wrapper: Wrapper });

    await act(async () => {
      result.current.cancel.mutate({ storeId: "store-1", chargeId: "ch-1" });
    });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Este Pix já foi pago. O plano foi trocado e não dá mais para cancelar.",
      ),
    );
    expect(isInvalidated(qc, DETAIL_KEY)).toBe(true);
    expect(isInvalidated(qc, LIST_KEY)).toBe(true);
    expect(isInvalidated(qc, planChargesKey("store-1"))).toBe(true);
  });
});

/** O pedaço da `Query` que a função de ritmo lê. */
const queryWith = (state: { data?: unknown; error?: unknown }) =>
  ({ state: { data: undefined, error: null, ...state } }) as never;

describe("ritmo de consulta do Pix da troca de plano", () => {
  const options = planChargesQueryOptions("store-1");
  const interval = options.refetchInterval as (q: never) => number | false;

  it("a cada 15 s, só enquanto há Pix pendente", () => {
    expect(PLAN_CHARGE_POLL_MS).toBe(15_000);
    expect(interval(queryWith({ data: { live: PENDING, recent: [PENDING] } }))).toBe(15_000);
  });

  it("sem Pix, pago, vencido ou cancelado: para de consultar", () => {
    expect(interval(queryWith({}))).toBe(false);
    expect(interval(queryWith({ data: { live: null, recent: [] } }))).toBe(false);
    expect(interval(queryWith({ data: { live: null, recent: [PAID] } }))).toBe(false);
    expect(interval(queryWith({ data: { live: null, recent: [CANCELLED] } }))).toBe(false);
  });

  it("4xx (sem permissão, rota que a API ainda não tem): para; queda de rede com Pix pendente: segue", () => {
    const data = { live: PENDING, recent: [PENDING] };
    expect(interval(queryWith({ data, error: apiError(404, {}) }))).toBe(false);
    expect(interval(queryWith({ data, error: apiError(403, {}) }))).toBe(false);
    expect(interval(queryWith({ data, error: new Error("Network Error") }))).toBe(15_000);
    expect(interval(queryWith({ data, error: apiError(502, {}) }))).toBe(15_000);
  });

  it("lê de novo toda vez que abre e fica debaixo da chave do detalhe da loja", () => {
    expect(options.staleTime).toBe(0);
    expect(options.queryKey).toEqual(["admin", "subscriptions", "store-1", "plan-charges"]);
    expect(planChargesQueryOptions(null).enabled).toBe(false);
  });

  it("4xx não tenta de novo; outro erro tenta até duas vezes", () => {
    const retry = options.retry as (count: number, error: unknown) => boolean;
    expect(retry(0, apiError(404, {}))).toBe(false);
    expect(retry(0, new Error("Network Error"))).toBe(true);
    expect(retry(2, new Error("Network Error"))).toBe(false);
  });
});

describe("usePlanCharges — só o Pix pago comemora", () => {
  it("Pix visto pendente que aparece pago: avisa uma vez e recarrega a lista e o detalhe", async () => {
    vi.mocked(listPlanCharges)
      .mockResolvedValueOnce({ live: PENDING, recent: [PENDING] })
      .mockResolvedValue({ live: null, recent: [PAID] });
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(DETAIL_KEY, { plan: { code: "FREE" } });
    qc.setQueryData(LIST_KEY, { rows: [] });
    const { result } = renderHook(() => usePlanCharges("store-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.live?.id).toBe("ch-1"));
    expect(toast.success).not.toHaveBeenCalled();

    // A consulta seguinte (a do relógio, aqui adiantada) traz o Pix pago.
    await act(async () => {
      await qc.invalidateQueries({ queryKey: planChargesKey("store-1") });
    });

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Pagamento confirmado. Plano trocado para Vip."),
    );
    expect(isInvalidated(qc, DETAIL_KEY)).toBe(true);
    expect(isInvalidated(qc, LIST_KEY)).toBe(true);

    // As leituras seguintes continuam trazendo o Pix pago: o aviso não se repete.
    await act(async () => {
      await qc.invalidateQueries({ queryKey: planChargesKey("store-1") });
    });
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("Pix que some porque foi cancelado: não comemora nem mexe na lista", async () => {
    vi.mocked(listPlanCharges)
      .mockResolvedValueOnce({ live: PENDING, recent: [PENDING] })
      .mockResolvedValue({ live: null, recent: [CANCELLED] });
    const { qc, Wrapper } = clientWrapper();
    qc.setQueryData(DETAIL_KEY, { plan: { code: "FREE" } });
    const { result } = renderHook(() => usePlanCharges("store-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.live?.id).toBe("ch-1"));

    await act(async () => {
      await qc.invalidateQueries({ queryKey: planChargesKey("store-1") });
    });

    await waitFor(() => expect(result.current.data?.live).toBeNull());
    expect(toast.success).not.toHaveBeenCalled();
    expect(isInvalidated(qc, DETAIL_KEY)).toBe(false);
  });

  it("Pix que já estava pago quando a tela abriu: não comemora de novo", async () => {
    vi.mocked(listPlanCharges).mockResolvedValue({ live: null, recent: [PAID] });
    const { Wrapper } = clientWrapper();
    const { result } = renderHook(() => usePlanCharges("store-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.recent).toHaveLength(1));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
