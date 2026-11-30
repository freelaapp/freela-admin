import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { CancelChoice, CancellationPreview } from "@/modules/admin/infrastructure/cancellation-settlement-api";
import {
  CancellationRulePicker,
  cancellationResultMessage,
  needsOverrideReason,
} from "./cancellation-rule-picker";

const FORBIDDEN = /demiss|multa|desligar|desligad|subordina|sal[aá]rio|patr[aã]o|emprego|v[ií]nculo/i;

const short: CancellationPreview = {
  tier: "SHORT_NOTICE",
  minNoticeHours: 3,
  startsAt: "2026-11-28T20:00:00-03:00",
  freeUntil: "2026-11-28T17:00:00-03:00",
  minutesToStart: 95,
  paid: true,
  method: "PIX",
  planCode: "FREE",
  freelancerReceivesInCents: 5000,
  refundToContractorInCents: 6485,
  appRetainsInCents: 1000,
  waivedInCents: null,
  chargedOnInvoiceInCents: null,
  breakdown: { paymentInCents: 12485, netInCents: 10000, feeInCents: 2000, paymentCostInCents: 185, insuranceInCents: 300 },
  ruleApplies: true,
  texts: { title: "Cancelamento em cima da hora", body: "x" },
};

function Harness({ preview, invoiced = false }: { preview: CancellationPreview; invoiced?: boolean }) {
  const [choice, setChoice] = useState<CancelChoice>("RULE");
  const [reason, setReason] = useState("");
  return (
    <>
      <CancellationRulePicker
        preview={preview}
        choice={choice}
        onChoice={setChoice}
        overrideReason={reason}
        onOverrideReason={setReason}
        invoiced={invoiced}
      />
      <span data-testid="choice">{choice}</span>
    </>
  );
}

describe("CancellationRulePicker", () => {
  it("em cima da hora: a regra vem marcada e cada número diz o que é e a conta", () => {
    render(<Harness preview={short} />);
    expect(screen.getByRole("button", { name: /Pela regra do contrato/ })).toHaveAttribute("aria-pressed", "true");
    const lines = screen.getByTestId("rule-lines");
    expect(lines).toHaveTextContent("Pago pela empresa: R$ 124,85");
    expect(lines).toHaveTextContent("remuneração R$ 100,00 + taxa de serviço R$ 20,00");
    expect(lines).toHaveTextContent("O freelancer recebe R$ 50,00");
    expect(lines).toHaveTextContent("A Freela retém R$ 10,00");
    expect(lines).toHaveTextContent("A empresa recebe de volta R$ 64,85 = pago R$ 124,85 − freelancer − retenção");
    expect(screen.getByText(/faltam 1 h 35 min/)).toBeInTheDocument();
    expect(lines.className).toContain("max-h-[55vh]");
    expect(lines.className).toContain("overflow-y-auto");
  });

  it("sem custo: devolução integral e o texto não fala em freelancer receber", () => {
    render(
      <Harness
        preview={{ ...short, tier: "FREE", freelancerReceivesInCents: 0, appRetainsInCents: 0, refundToContractorInCents: 12485, minutesToStart: 400 }}
      />,
    );
    expect(screen.getByTestId("rule-lines")).toHaveTextContent("Devolução integral: R$ 124,85");
  });

  it("faturado: diz quanto entra na fatura e quanto deixa de ser cobrado", () => {
    render(
      <Harness
        invoiced
        preview={{ ...short, refundToContractorInCents: 0, waivedInCents: 6485, chargedOnInvoiceInCents: 6000 }}
      />,
    );
    expect(screen.getByTestId("rule-lines")).toHaveTextContent("Entram na fatura da empresa R$ 60,00");
    expect(screen.getByTestId("rule-lines")).toHaveTextContent("R$ 64,85 deixam de ser cobrados");
  });

  it("outra opção: mostra o seletor de hoje e o motivo obrigatório", () => {
    render(<Harness preview={short} />);
    expect(screen.queryByTestId("override-area")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Outra opção" }));
    expect(screen.getByTestId("choice")).toHaveTextContent("FULL");
    expect(screen.getByTestId("override-area")).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de não seguir a regra")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Nenhum/ }));
    expect(screen.getByTestId("choice")).toHaveTextContent("NONE");
    fireEvent.click(screen.getByRole("button", { name: /Pela regra do contrato/ }));
    expect(screen.getByTestId("choice")).toHaveTextContent("RULE");
  });

  it("sem pagamento: mostra só o texto da prévia, sem valores", () => {
    render(<Harness preview={{ ...short, paid: false, breakdown: null, texts: { title: "t", body: "Esta vaga ainda não foi paga." } }} />);
    expect(screen.getByTestId("rule-lines")).toHaveTextContent("Esta vaga ainda não foi paga.");
  });

  it("nenhum texto da tela usa palavra de vínculo", () => {
    const { container } = render(<Harness preview={short} />);
    fireEvent.click(screen.getByRole("button", { name: "Outra opção" }));
    expect(container.textContent).not.toMatch(FORBIDDEN);
    for (const t of [
      cancellationResultMessage({ tier: "SHORT_NOTICE", freelancerReceivesInCents: 5000, refundToContractorInCents: 6485, appRetainsInCents: 1000 }, false),
      cancellationResultMessage({ tier: "SHORT_NOTICE", freelancerReceivesInCents: 5000, refundToContractorInCents: 0, appRetainsInCents: 1000 }, true),
      cancellationResultMessage({ tier: "FREE", freelancerReceivesInCents: 0, refundToContractorInCents: 12485, appRetainsInCents: 0 }, false),
    ]) {
      expect(t).not.toMatch(FORBIDDEN);
    }
  });
});

describe("serviço já começado (ruleApplies=false)", () => {
  const started: CancellationPreview = {
    ...short,
    ruleApplies: false,
    texts: { title: "O serviço já começou", body: "A regra das 3 horas vale só antes do início." },
  };

  it("não oferece a regra nem o \"recomendado\": só o aviso e a escolha do valor com motivo", () => {
    render(<Harness preview={started} />);
    expect(screen.getByTestId("rule-not-applicable")).toHaveTextContent("O serviço já começou");
    expect(screen.queryByText(/recomendado/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Outra opção" })).not.toBeInTheDocument();
    expect(screen.getByTestId("override-area")).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de não seguir a regra")).toBeInTheDocument();
  });

  it("qualquer valor pede o motivo, até Integral", () => {
    expect(needsOverrideReason("FULL", started)).toBe(true);
    expect(needsOverrideReason("PARTIAL_50", started)).toBe(true);
    expect(needsOverrideReason("NONE", started)).toBe(true);
  });
});

describe("needsOverrideReason", () => {
  it("só pede motivo quando o valor escolhido diverge da regra", () => {
    expect(needsOverrideReason("RULE", short)).toBe(false);
    expect(needsOverrideReason("FULL", short)).toBe(true);
    expect(needsOverrideReason("PARTIAL_50", short)).toBe(true);
    expect(needsOverrideReason("NONE", short)).toBe(true);
    expect(needsOverrideReason("FULL", { ...short, tier: "FREE" })).toBe(false);
    expect(needsOverrideReason("NONE", { ...short, tier: "FREE" })).toBe(true);
    expect(needsOverrideReason("NONE", { ...short, paid: false })).toBe(false);
    expect(needsOverrideReason("NONE", null)).toBe(false);
  });
});

describe("cancellationResultMessage", () => {
  it("diz o que cada parte recebe, com os valores", () => {
    expect(
      cancellationResultMessage({ tier: "SHORT_NOTICE", freelancerReceivesInCents: 5000, refundToContractorInCents: 6485, appRetainsInCents: 1000 }, false),
    ).toBe("Vaga cancelada em cima da hora. O freelancer recebe R$ 50,00, a Freela retém R$ 10,00 e a empresa recebe de volta R$ 64,85.");
    expect(
      cancellationResultMessage({ tier: "SHORT_NOTICE", freelancerReceivesInCents: 5000, refundToContractorInCents: 0, appRetainsInCents: 1000 }, true),
    ).toContain("entram na fatura da empresa R$ 60,00");
    expect(
      cancellationResultMessage({ tier: "FREE", freelancerReceivesInCents: 0, refundToContractorInCents: 12485, appRetainsInCents: 0 }, false),
    ).toBe("Vaga cancelada sem custo. A empresa recebe de volta R$ 124,85.");
  });
});
