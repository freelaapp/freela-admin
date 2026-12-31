import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeeWaiverDialog } from "./fee-waiver-dialog";

const grant = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock("@/modules/admin/application/use-admin-networks", () => ({
  useFeeWaiverBatch: () => ({ grant, revoke: { mutateAsync: vi.fn(), isPending: false } }),
}));

const store = (storeId: string, name: string, extra: Record<string, unknown> = {}) => ({
  storeId,
  contractorUserId: storeId,
  name,
  displayName: name,
  cnpj: null,
  city: null,
  uf: null,
  planCode: "FREE",
  planStatus: "ACTIVE",
  feeWaiver: null,
  effectiveFeePercent: 20,
  isMatriz: false,
  isActive: true,
  hasOwnLogin: true,
  ...extra,
});

const STORES = [
  store("antiga", "Loja Antiga"),
  store("nova", "Loja Nova", { priceTable: "nova_v2", display: { name: "Premium 15" } }),
];

function open(initialSelected?: string[]) {
  render(
    <FeeWaiverDialog
      organizationId="org1"
      networkName="Açaí"
      initialNote="combinado"
      initialSelected={initialSelected}
      stores={STORES}
      onClose={vi.fn()}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  grant.mutateAsync.mockRejectedValue(new Error("sem resposta"));
});
afterEach(cleanup);

describe("Semana sem taxa: loja da tabela nova", () => {
  it("não dá para marcar, e o motivo aparece uma vez", () => {
    open();
    const box = screen.getByRole("checkbox", { name: /Loja Nova/ });
    expect(box).toBeDisabled();
    expect(box).not.toBeChecked();
    expect(screen.getAllByText(/a semana sem taxa não vale/i)).toHaveLength(1);
    expect(screen.getByText("Premium 15")).toBeInTheDocument();
  });

  it("vinda do fim do assistente já marcada: fica de fora da conta, do resumo e do envio", async () => {
    open(["antiga", "nova"]);
    expect(screen.getByRole("checkbox", { name: /Loja Nova/ })).not.toBeChecked();
    expect(screen.getByText(/^1 loja\(s\) ficam sem taxa/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tirar a taxa de 1 loja(s)" }));
    await waitFor(() =>
      expect(grant.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ storeIds: ["antiga"] })),
    );
  });
});
