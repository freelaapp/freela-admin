import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { ChooseConfirmDialog } from "./choose-confirm-dialog";

/** Troca automática (Diego, 25/11): o aviso na confirmação do "Escolher titular e suplentes" do suporte. */
vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

type Props = ComponentProps<typeof ChooseConfirmDialog>;
const props = (over: Partial<Props> = {}): Props => ({
  vacancyId: "v1",
  subtitle: "Atendente · sex 06/11, das 17h",
  company: "Empresa Teste",
  valueLabel: "R$ 160,00",
  way: "INVOICE",
  principal: { id: "c1", name: "Ana Souza" },
  reserves: [{ id: "c2", name: "João Lima" }],
  maxReserves: 2,
  autoFill: false,
  othersCount: 0,
  roundInProgress: false,
  submit: vi.fn(),
  busy: false,
  onFail: vi.fn(),
  onClose: vi.fn(),
  onDone: vi.fn(),
  ...over,
});
const renderIt = (p: Props) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChooseConfirmDialog {...p} />
    </QueryClientProvider>,
  );

describe("ChooseConfirmDialog: troca automática", () => {
  it("com suplentes: o aviso em terceira pessoa, sem o complemento quando o OK da empresa está desligado", () => {
    renderIt(props());
    expect(screen.getByRole("note", { name: "Troca automática entre os suplentes" })).toBeInTheDocument();
    expect(screen.queryByText(/OK da empresa/)).not.toBeInTheDocument();
  });

  it("com o OK da empresa ativo: o complemento aparece", () => {
    renderIt(props({ approvalActive: true }));
    expect(screen.getByText("Se a lista acabar, o Freela só confirma outra pessoa com o OK da empresa.")).toBeInTheDocument();
  });

  it("só o titular (sem suplentes): nenhum aviso", () => {
    renderIt(props({ reserves: [] }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
