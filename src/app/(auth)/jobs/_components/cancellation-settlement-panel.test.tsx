import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CancellationSettlement } from "@/modules/admin/infrastructure/cancellation-settlement-api";
import {
  CancellationSettlementPanel,
  parseReaisToCents,
  PAYOUT_STATE_LABEL,
  type SettlementActionHandlers,
} from "./cancellation-settlement-panel";

const FORBIDDEN = /demiss|multa|desligar|desligad|subordina|sal[aá]rio|patr[aã]o|emprego|v[ií]nculo/i;

const base: CancellationSettlement = {
  id: "orig1",
  tier: "SHORT_NOTICE",
  initiatorKind: "CONTRACTOR",
  cancelledAt: "2026-11-28T16:30:00.000Z",
  noticeMinutes: 90,
  minNoticeHoursApplied: 3,
  reason: "VACANCY_CANCELLED",
  adminOverrideReason: null,
  planCode: "FREE",
  paymentMethod: "PIX",
  amounts: {
    paymentInCents: 12485,
    netInCents: 10000,
    feeInCents: 2000,
    paymentCostInCents: 185,
    insuranceInCents: 300,
    freelancerInCents: 5000,
    appRetainedInCents: 1000,
    refundInCents: 6485,
    costsRetainedInCents: 0,
    platformTopUpInCents: 0,
    refundReturnedInCents: 6485,
  },
  calc: "F = 50% de R$ 100,00 = R$ 50,00",
  paramsSnapshot: { "cancellation.freelancer_share_pct": 50 },
  compensationIsRemuneration: true,
  refundState: "DONE",
  refundFailureReason: null,
  payoutState: "SENT",
  payoutFailureReason: null,
  payoutAttempts: 1,
  payoutSentAt: null,
  adjustments: [],
  freelancerTotalInCents: 5000,
  actions: { retry: false, paidExternally: false, adjust: true },
};

const handlers = (): SettlementActionHandlers => ({
  onRetry: vi.fn(async () => {}),
  onPaidExternally: vi.fn(async () => {}),
  onAdjust: vi.fn(async () => {}),
});

describe("CancellationSettlementPanel", () => {
  it("mostra a conta, os valores com a origem e o estado do estorno e do Pix", () => {
    render(<CancellationSettlementPanel settlement={base} handlers={handlers()} />);
    const amounts = screen.getByTestId("settlement-amounts");
    expect(amounts).toHaveTextContent("Freelancer: R$ 50,00");
    expect(amounts).toHaveTextContent("Freela retém: R$ 10,00");
    expect(amounts).toHaveTextContent("Devolvido à empresa: R$ 64,85");
    expect(amounts).toHaveTextContent("Parte combinada da remuneração R$ 100,00");
    expect(screen.getByTestId("settlement-calc")).toHaveTextContent("F = 50% de R$ 100,00");
    expect(screen.getByText("Em cima da hora")).toBeInTheDocument();
    expect(screen.getByText(/Devolvido à empresa$/, { selector: "p" })).toBeInTheDocument();
    expect(screen.getByTestId("payout-state")).toHaveTextContent("Pix enviado ao freelancer");
  });

  it.each(["DUE", "SENT", "PAID", "FAILED", "UNCERTAIN", "HELD_UNTIL_INVOICE", "SENDING", "NOT_DUE"])(
    "estado %s tem texto próprio e sem palavra de vínculo",
    (state) => {
      render(<CancellationSettlementPanel settlement={{ ...base, payoutState: state }} handlers={handlers()} />);
      expect(screen.getByTestId("payout-state")).toHaveTextContent(PAYOUT_STATE_LABEL[state]);
      expect(PAYOUT_STATE_LABEL[state]).not.toMatch(FORBIDDEN);
    },
  );

  it("os botões seguem o que a API permite", () => {
    const { rerender } = render(<CancellationSettlementPanel settlement={base} handlers={handlers()} />);
    expect(screen.queryByRole("button", { name: "Pagar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pago por fora" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajustar" })).toBeInTheDocument();
    rerender(
      <CancellationSettlementPanel
        settlement={{ ...base, payoutState: "UNCERTAIN", actions: { retry: true, paidExternally: true, adjust: true } }}
        handlers={handlers()}
      />,
    );
    expect(screen.getByRole("button", { name: "Pagar de novo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pago por fora" })).toBeInTheDocument();
  });

  it("sem a área Financeiro (canAct=false): nenhum botão que mexe em dinheiro, nem nos ajustes", () => {
    render(
      <CancellationSettlementPanel
        settlement={{
          ...base,
          payoutState: "FAILED",
          actions: { retry: true, paidExternally: true, adjust: true },
          adjustments: [
            {
              id: "a1",
              createdAt: "2026-11-28T17:00:00.000Z",
              reason: "trabalhou 1 h",
              freelancerDeltaInCents: 1000,
              payoutState: "FAILED",
              payoutFailureReason: null,
              actions: { retry: true, paidExternally: true },
            },
          ],
        }}
        handlers={handlers()}
        canAct={false}
      />,
    );
    for (const name of [/Pagar de novo/, /Pago por fora/, "Ajustar", /Pagar o ajuste/, /Ajuste pago por fora/]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.getByTestId("settlement-needs-finance")).toBeInTheDocument();
  });

  it("pagar de novo: pede o motivo (5 letras) e chama a ação com ele", async () => {
    const h = handlers();
    render(
      <CancellationSettlementPanel
        settlement={{ ...base, payoutState: "FAILED", actions: { retry: true, paidExternally: true, adjust: false } }}
        handlers={h}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pagar de novo" }));
    const confirm = screen.getAllByRole("button", { name: "Pagar de novo" }).pop()!;
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "abc" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "conferi na Woovi, não saiu" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(h.onRetry).toHaveBeenCalledWith("orig1", "conferi na Woovi, não saiu"));
  });

  it("pago por fora: chama a ação com o motivo", async () => {
    const h = handlers();
    render(
      <CancellationSettlementPanel
        settlement={{ ...base, payoutState: "UNCERTAIN", actions: { retry: true, paidExternally: true, adjust: false } }}
        handlers={h}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pago por fora" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pix feito pelo banco" } });
    const confirm = screen.getAllByRole("button", { name: "Marcar como pago" }).pop()!;
    fireEvent.click(confirm);
    await waitFor(() => expect(h.onPaidExternally).toHaveBeenCalledWith("orig1", "Pix feito pelo banco"));
  });

  it("ajustar: valor em reais vira centavos, passa a chave do pedido e respeita o máximo", async () => {
    const h = handlers();
    render(<CancellationSettlementPanel settlement={base} handlers={h} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
    expect(screen.getByText(/no máximo R\$ 50,00/)).toBeInTheDocument();
    const confirm = screen.getAllByRole("button", { name: "Ajustar e pagar" }).pop()!;
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "trabalhou mais uma hora" } });
    fireEvent.change(screen.getByLabelText("Valor do ajuste em reais"), { target: { value: "60,00" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Passa do máximo permitido.");
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Valor do ajuste em reais"), { target: { value: "12,50" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(h.onAdjust).toHaveBeenCalledTimes(1));
    const [id, body] = (h.onAdjust as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(id).toBe("orig1");
    expect(body).toMatchObject({ reason: "trabalhou mais uma hora", freelancerDeltaInCents: 1250 });
    expect(typeof body.requestId).toBe("string");
    expect(body.requestId.length).toBeGreaterThan(5);
  });

  it("os ajustes aparecem e o total do freelancer soma o acerto e os ajustes", () => {
    render(
      <CancellationSettlementPanel
        settlement={{
          ...base,
          freelancerTotalInCents: 6000,
          adjustments: [{ id: "a1", createdAt: "2026-11-29T10:00:00Z", reason: "trabalhou 1 h", freelancerDeltaInCents: 1000, payoutState: "SENT", payoutFailureReason: null, actions: { retry: false, paidExternally: false } }],
        }}
        handlers={handlers()}
      />,
    );
    const amounts = screen.getByTestId("settlement-amounts");
    expect(amounts).toHaveTextContent("Ajuste ao freelancer: R$ 10,00");
    expect(amounts).toHaveTextContent("Freelancer, no total: R$ 60,00");
  });

  it("a lista de parâmetros rola por dentro (max-h-[55vh]) e o texto da tela não usa termo proibido", () => {
    const { container } = render(<CancellationSettlementPanel settlement={base} handlers={handlers()} />);
    expect(container.querySelector("details ul")?.className).toContain("max-h-[55vh]");
    expect(container.textContent).not.toMatch(FORBIDDEN);
  });
});

describe("painel: faturado e ajustes", () => {
  it("faturado: diz o que entra na fatura e não fala em devolução", () => {
    render(
      <CancellationSettlementPanel
        settlement={{ ...base, paymentMethod: "INVOICE", actions: { retry: false, paidExternally: false, adjust: true } }}
        handlers={handlers()}
      />,
    );
    const amounts = screen.getByTestId("settlement-amounts");
    expect(amounts).toHaveTextContent("Valor da vaga (faturada, não foi paga): R$ 124,85");
    expect(amounts).toHaveTextContent("Entra na fatura da empresa: R$ 60,00");
    expect(amounts).toHaveTextContent("Deixa de ser cobrado na fatura: R$ 64,85");
    expect(amounts).not.toHaveTextContent("Devolvido à empresa");
    expect(amounts).not.toHaveTextContent("Pago pela empresa");
  });

  it("um ajuste incerto tem as próprias saídas e age sobre o id do ajuste", async () => {
    const h = handlers();
    render(
      <CancellationSettlementPanel
        settlement={{
          ...base,
          freelancerTotalInCents: 6000,
          adjustments: [
            { id: "adj1", createdAt: "2026-11-29T10:00:00Z", reason: "trabalhou 1 h", freelancerDeltaInCents: 1000, payoutState: "UNCERTAIN", payoutFailureReason: null, actions: { retry: true, paidExternally: true } },
          ],
        }}
        handlers={h}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ajuste pago por fora" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pix conferido na Woovi" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Marcar como pago" }).pop()!);
    await waitFor(() => expect(h.onPaidExternally).toHaveBeenCalledWith("adj1", "Pix conferido na Woovi"));
  });
});

describe("parseReaisToCents", () => {
  it("aceita vírgula ou ponto e recusa o que não é valor", () => {
    expect(parseReaisToCents("12,50")).toBe(1250);
    expect(parseReaisToCents("R$ 3")).toBe(300);
    expect(parseReaisToCents("0,1")).toBe(10);
    expect(parseReaisToCents("0")).toBeNull();
    expect(parseReaisToCents("-5")).toBeNull();
    expect(parseReaisToCents("1,234")).toBeNull();
    expect(parseReaisToCents("abc")).toBeNull();
  });
});
