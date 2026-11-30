import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ensure: vi.fn(),
  applyDetails: vi.fn(),
  sync: vi.fn(),
  detail: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({ useParams: () => ({ contractorUserId: "u1" }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../../_components/vip-guard", () => ({ VipGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: false }) }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipRole: () => ({ canAdmin: true, canApprove: false, canBackground: false, readOnly: false, canView: true }),
  useVipMemberActivity: () => ({ data: undefined }),
}));
vi.mock("@/modules/admin/application/use-vip-groups", () => ({
  useVipGroupDetail: () => ({ data: h.detail, isLoading: false, isError: false, refetch: vi.fn() }),
  useVipGroups: () => ({ data: [] }),
  useVipGroupMutations: () => {
    const m = (fn: typeof h.ensure) => ({ mutate: fn, isPending: false, variables: undefined });
    return {
      ensure: m(h.ensure),
      applyDetails: m(h.applyDetails),
      sync: m(h.sync),
      deleteGroup: m(vi.fn()),
      addStore: m(vi.fn()),
      removeStore: m(vi.fn()),
      remove: m(vi.fn()),
      markRemoved: m(vi.fn()),
    };
  },
}));
vi.mock("../../_components/add-vip-dialog", () => ({ AddVipDialog: () => null }));

import VipGroupStorePage from "./page";

const group = (status: string) => ({
  id: "g1",
  contractorUserId: "u1",
  storeUserIds: ["u1"],
  groupJid: "j",
  groupName: "VIP Loja",
  status,
  lastError: null,
});
const member = (whatsappState: string) => ({
  id: "m1", providerGlobalId: "p1", source: "TEAM", whatsappState, lastError: null, name: "Ana", city: "SP",
  phone: "x", providerActive: true, createdAt: "2026-11-01T00:00:00Z",
});
const TEXT = "VIP Loja: regras do grupo";
const details = { warnings: ['Não consegui trocar a descrição do grupo. Copie o texto e cole em "Informações do grupo".'], description: TEXT, manualDescription: TEXT, admins: [] };

describe("tela da loja do Grupo VIP", () => {
  beforeEach(() => {
    h.ensure.mockReset();
    h.applyDetails.mockReset();
    h.sync.mockReset();
    h.detail = { contractorUserId: "u1", storeName: "Loja", group: group("ACTIVE"), members: [member("IN_GROUP")], pendingRemovals: [] };
  });

  it("achado 1: 'Aplicar descrição e admins' mostra o texto para copiar quando o WhatsApp recusou", async () => {
    h.applyDetails.mockImplementation((_p, opts) => opts.onSuccess(details));
    render(<VipGroupStorePage />);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar descrição e admins" }));
    await waitFor(() => expect(screen.getByLabelText("Descrição para colar no grupo")).toHaveValue(TEXT));
    expect(screen.getByRole("button", { name: "Copiar descrição" })).toBeInTheDocument();
  });

  it("achado 1: 'Tentar criar de novo' também mostra o texto", async () => {
    h.detail = { ...h.detail, group: group("FAILED") };
    h.ensure.mockImplementation((_v, opts) => opts.onSuccess({ group: group("ACTIVE"), details }));
    render(<VipGroupStorePage />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar criar de novo" }));
    await waitFor(() => expect(screen.getByLabelText("Descrição para colar no grupo")).toHaveValue(TEXT));
  });

  it("achado 1: sem texto manual (WhatsApp aceitou), nada aparece", async () => {
    h.applyDetails.mockImplementation((_p, opts) => opts.onSuccess({ ...details, warnings: [], manualDescription: null }));
    render(<VipGroupStorePage />);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar descrição e admins" }));
    expect(screen.queryByLabelText("Descrição para colar no grupo")).not.toBeInTheDocument();
  });

  it("achado 5: com só convites enviados (INVITED), o botão de conferir quem entrou aparece", () => {
    h.detail = { ...h.detail, members: [member("INVITED")] };
    render(<VipGroupStorePage />);
    fireEvent.click(screen.getByRole("button", { name: /Conferir quem entrou \(1\)/ }));
    expect(h.sync).toHaveBeenCalled();
  });
});
