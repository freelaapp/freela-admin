import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ records: false }));
const api = vi.hoisted(() => ({ getInvitations: vi.fn(), exportInvitations: vi.fn() }));

vi.mock("@/modules/admin/application/use-records-access", () => ({
  useRecordsAccess: () => access.records,
}));
// O seletor de empresa procura na API; sem o mock, o teste ia à rede (localhost:3001).
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({
  getContractorOptions: async () => ({
    data: [{ id: "ctr-1", userId: "u-1", name: "Bar do Zé", contactName: null, city: null, uf: null }],
    hasMore: false,
  }),
}));
vi.mock("@/modules/admin/infrastructure/invitations-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/invitations-api")>()),
  getInvitations: api.getInvitations,
  exportInvitations: api.exportInvitations,
}));
// O diálogo de exportação tem teste próprio; aqui só a sonda de que abriu.
vi.mock("@/components/admin/records/export-records-dialog", () => ({
  ExportRecordsDialog: ({ target }: { target: string }) => <div data-testid="export-probe">{target}</div>,
}));

import { InvitationsDialog } from "./invitations-dialog";

const summary = {
  invitations: 14,
  accepted: 6,
  declined: 5,
  noResponse: 3,
  withdrawnAfterAccept: 1,
  pending: 0,
  closed: 0,
  period: { from: "2026-08-26", to: "2026-11-24" },
  firstRecordAt: "2026-11-26T12:00:00.000Z",
  text: "14 convites · 6 aceitos · 5 recusados · 3 sem resposta. Recusar não muda a nota.",
  source: "Fonte: registro de convites, 26/08 a 24/11.",
};

const declined = {
  key: "PRESELECTION:1",
  type: "PRESELECTION",
  typeLabel: 'Pré-seleção ("Ainda pode ir?")',
  sentAt: "2026-11-22T17:05:00.000Z",
  deadlineAt: "2026-11-22T17:30:00.000Z",
  channel: "WHATSAPP",
  vacancy: { id: "vac-1", title: "Garçom", startTime: "2026-11-29T21:00:00.000Z" },
  contractor: { id: "ctr-1", name: "Bar do Zé" },
  provider: { providerGlobalId: "pg-1", name: "Maria Souza" },
  result: {
    outcome: "DECLINED",
    label: 'Recusou ("Não posso")',
    at: "2026-11-22T17:20:00.000Z",
    channel: "WHATSAPP",
    hoursBefore: null,
    points: 0,
  },
};

function list(items: unknown[]) {
  return { disabled: false, list: { summary, items, page: 1, pageSize: 50, total: items.length } };
}

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <InvitationsDialog
        open
        onOpenChange={() => {}}
        subject={{ kind: "provider", providerGlobalId: "pg-1" }}
        subjectName="Maria Souza"
      />
    </QueryClientProvider>,
  );
}

describe("InvitationsDialog (A1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.records = false;
  });

  it("carregando: 3 linhas de esqueleto", () => {
    api.getInvitations.mockReturnValue(new Promise(() => {}));
    renderIt();
    expect(screen.getAllByTestId("invitation-skeleton")).toHaveLength(3);
  });

  it("vazio: 'Nenhum convite neste período.'", async () => {
    api.getInvitations.mockResolvedValue(list([]));
    renderIt();
    expect(await screen.findByText("Nenhum convite neste período.")).toBeInTheDocument();
  });

  it("erro: a frase e Tentar de novo, que busca de novo", async () => {
    api.getInvitations.mockRejectedValueOnce(new Error("rede")).mockResolvedValue(list([]));
    renderIt();
    expect(await screen.findByText("Não foi possível carregar os convites.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Nenhum convite neste período.")).toBeInTheDocument();
    expect(api.getInvitations).toHaveBeenCalledTimes(2);
  });

  it("a linha da recusa em Brasília: 'Recusou às 14h20 (\"Não posso\")'", async () => {
    api.getInvitations.mockResolvedValue(list([declined]));
    renderIt();
    expect(await screen.findByText('Recusou às 14h20 ("Não posso")')).toBeInTheDocument();
    expect(screen.getByText("22/11 14h05 · Bar do Zé · Garçom")).toBeInTheDocument();
    expect(screen.getByText("turno dom 29/11, 18h")).toBeInTheDocument();
    expect(screen.getByText('Pré-seleção ("Ainda pode ir?") · WhatsApp')).toBeInTheDocument();
  });

  it("o resumo é a conta e a fonte", async () => {
    api.getInvitations.mockResolvedValue(list([declined]));
    renderIt();
    const box = await screen.findByTestId("invitations-summary");
    expect(box).toHaveTextContent(summary.text);
    expect(box).toHaveTextContent("Fonte: registro de convites, 26/08 a 24/11.");
  });

  it("sem RECORDS, sem Baixar CSV", async () => {
    api.getInvitations.mockResolvedValue(list([declined]));
    renderIt();
    await screen.findByTestId("invitations-summary");
    expect(screen.queryByRole("button", { name: /Baixar CSV/ })).not.toBeInTheDocument();
  });

  it("com RECORDS, Baixar CSV abre a exportação dos convites (com motivo)", async () => {
    access.records = true;
    api.getInvitations.mockResolvedValue(list([declined]));
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: /Baixar CSV/ }));
    expect(screen.getByTestId("export-probe")).toHaveTextContent("invitations");
  });

  it("404 FEATURE_DISABLED: 'O registro de convites ainda não está ligado.'", async () => {
    api.getInvitations.mockResolvedValue({ disabled: true });
    renderIt();
    expect(await screen.findByText("O registro de convites ainda não está ligado.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("invitations-summary")).not.toBeInTheDocument());
  });
});
