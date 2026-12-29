import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MarketingTemplateView } from "@/modules/admin/infrastructure/marketing-templates-api";
import type { Campaign } from "@/modules/admin/infrastructure/referrals-api";
import CampanhasPage from "../page";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => "/campanhas",
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ allowed: true, isChecking: false }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { email: "rebeca@freelaservicos.com.br" } }),
}));
const api = vi.hoisted(() => ({
  getCampaigns: vi.fn(),
  pageParams: vi.fn(),
  getCampaign: vi.fn(),
  getCampaignRecipients: vi.fn(),
  getCampaignEstimate: vi.fn(),
  setCampaignState: vi.fn(),
  unscheduleCampaign: vi.fn(),
  getAudienceOptions: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/referrals-api", async (orig) => ({
  ...(await orig<object>()),
  ...api,
  // A lista em páginas, montada a partir de `api.getCampaigns` (o que cada teste devolve).
  getCampaignsPage: async (params: Record<string, unknown>) => {
    api.pageParams(params);
    const reply = await api.getCampaigns(params);
    return {
      data: reply.data,
      page: { limit: 50, nextCursor: reply.nextCursor ?? null },
      total: params.cursor ? null : { value: reply.total ?? reply.data.length, approx: false },
      meta: { schedulerEnabled: reply.schedulerEnabled },
    };
  },
}));
const mkt = vi.hoisted(() => ({ listMarketingTemplates: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/marketing-templates-api", async (orig) => ({
  ...(await orig<object>()),
  ...mkt,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const row = (over: Partial<Campaign> = {}): Campaign => ({
  id: "camp-1",
  name: "Campanha Rebeca",
  status: "DRAFT",
  audience: "CONTRACTORS_ALL",
  audienceNote: null,
  messagesPerHour: 60,
  dailyCap: 200,
  windowStartHour: 9,
  windowEndHour: 18,
  weekdaysOnly: true,
  nextSendAt: null,
  createdAt: "2026-10-01T12:00:00.000Z",
  startedAt: null,
  completedAt: null,
  _count: { recipients: 425 },
  stats: { PENDING: 425, SENT: 0, FAILED: 0, SKIPPED: 0 },
  marketingTemplateId: "tpl-1",
  marketingTemplate: {
    id: "tpl-1",
    name: "Modelo Rebeca",
    status: "APPROVED",
    metaName: "mkt_modelo_rebeca_v1",
  },
  ...over,
});

const template = (over: Partial<MarketingTemplateView> = {}): MarketingTemplateView => ({
  id: "tpl-1",
  name: "Modelo Rebeca",
  metaName: "mkt_modelo_rebeca_v1",
  version: 1,
  previousVersionId: null,
  body: "Oi, {primeiro_nome}! Tudo bem?",
  paramOrder: ["primeiro_nome"],
  imageKey: null,
  imageUrl: null,
  buttons: [],
  status: "APPROVED",
  metaTemplateId: "1",
  metaCategory: "MARKETING",
  categoryWarning: false,
  rejectedReason: null,
  submittedAt: null,
  approvedAt: null,
  statusCheckedAt: null,
  createdByAdminId: "admin-1",
  createdAt: "2026-10-01T12:00:00.000Z",
  updatedAt: "2026-10-01T12:00:00.000Z",
  ruleErrors: [],
  usage: { campaigns: 1, automatic: 0 },
  ...over,
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CampanhasPage />
    </QueryClientProvider>,
  );
}

describe("CampanhasPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.search = "";
    api.getCampaigns.mockResolvedValue({ data: [row()], schedulerEnabled: true });
    api.getCampaignRecipients.mockResolvedValue({ total: 0, page: 1, pageSize: 50, items: [] });
    api.getCampaignEstimate.mockResolvedValue({
      recipients: { whatsapp: 418, email: 7, total: 425 },
      excludedByOptOut: 12,
      whatsappToSend: 418,
      pricePerMessageBrl: 0.35,
      estimatedCostBrl: 146.3,
      estimate: { perDay: 200, days: 3 },
    });
    api.getAudienceOptions.mockResolvedValue({ total: 0, cities: [] });
    mkt.listMarketingTemplates.mockResolvedValue([template()]);
  });

  it("abas Campanhas e Modelos; DevZapp sumiu da tela e da nova campanha", async () => {
    renderPage();
    expect((await screen.findAllByText("Campanha Rebeca")).length).toBeGreaterThan(0);
    expect(document.body.textContent ?? "").not.toMatch(/devzapp/i);

    fireEvent.click(screen.getByRole("button", { name: "Nova campanha" }));
    expect(screen.getByRole("heading", { name: "Nova campanha" })).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/devzapp/i);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    fireEvent.click(screen.getByRole("button", { name: "Modelos" }));
    expect(await screen.findByRole("button", { name: "Novo modelo" })).toBeInTheDocument();
  });

  it("agendada: 'Agendada para …' na linha e Desagendar", async () => {
    api.getCampaigns.mockResolvedValue({
      data: [
        row({
          id: "camp-2",
          name: "Campanha agendada",
          status: "SCHEDULED",
          scheduledStartAt: "2026-10-02T13:00:00.000Z",
        }),
      ],
      schedulerEnabled: true,
    });
    api.unscheduleCampaign.mockResolvedValue({ campaign: row({ id: "camp-2" }) });
    renderPage();

    expect((await screen.findAllByText("Agendada para 02/10/2026, 10:00")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Desagendar" })[0]);
    await waitFor(() => expect(api.unscheduleCampaign).toHaveBeenCalledWith("camp-2"));
  });

  it("rascunho: 'Revisar e disparar' abre o resumo da campanha (passo 4)", async () => {
    renderPage();
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar e disparar" }))[0]);
    expect(await screen.findByRole("heading", { name: "Revisar campanha" })).toBeInTheDocument();
    await waitFor(() => expect(api.getCampaignEstimate).toHaveBeenCalledWith("camp-1"));
  });

  it("Encerrar pede confirmação (é definitivo) e só então cancela", async () => {
    api.getCampaigns.mockResolvedValue({
      data: [
        row({
          id: "camp-4",
          name: "Campanha rodando",
          status: "RUNNING",
          stats: { PENDING: 300, SENT: 125, FAILED: 0, SKIPPED: 0 },
        }),
      ],
      schedulerEnabled: true,
    });
    let resolveCancel: (value: unknown) => void = () => {};
    api.setCampaignState.mockImplementation(
      () => new Promise((resolve) => (resolveCancel = resolve)),
    );
    renderPage();

    fireEvent.click((await screen.findAllByRole("button", { name: "Encerrar" }))[0]);
    // Abrir a confirmação não manda nada para a API.
    const dialog = screen.getByRole("alertdialog");
    expect(api.setCampaignState).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent("É definitivo");
    expect(screen.getByTestId("campaign-cancel-counts")).toHaveTextContent(
      "125 já saíram e 300 ainda estão na fila — esses 300 não recebem mais.",
    );

    // Voltar fecha sem cancelar.
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.setCampaignState).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Encerrar" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar campanha" }));
    await waitFor(() => expect(api.setCampaignState).toHaveBeenCalledWith("camp-4", "cancel"));
    // Durante o envio os botões travam (sem duplo clique).
    expect(await screen.findByRole("button", { name: /Encerrando/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeDisabled();

    resolveCancel({ campaign: row({ id: "camp-4", status: "CANCELLED" }) });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(api.setCampaignState).toHaveBeenCalledTimes(1);
  });

  it("pausada: mostra o motivo e oferece Retomar", async () => {
    api.getCampaigns.mockResolvedValue({
      data: [row({ id: "camp-3", name: "Campanha pausada", status: "PAUSED", pausedReason: "Qualidade do número caiu na Meta" })],
      schedulerEnabled: true,
    });
    renderPage();
    expect((await screen.findAllByText("Qualidade do número caiu na Meta")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Retomar" }).length).toBeGreaterThan(0);
  });

  it("?campanha= (link do e-mail de resposta) abre o detalhe", async () => {
    nav.search = "campanha=camp-1";
    api.getCampaign.mockResolvedValue({
      campaign: row(),
      stats: { PENDING: 425, SENT: 0, FAILED: 0, SKIPPED: 0 },
      byChannel: { WHATSAPP: 418, EMAIL: 7 },
      total: 425,
      estimate: { perDay: 200, days: 3 },
    });
    renderPage();
    await waitFor(() => expect(api.getCampaign).toHaveBeenCalledWith("camp-1"));
    expect(await screen.findByTestId("detail-meta")).toBeInTheDocument();
  });

  it("campanha antiga (sem modelo) lista e abre o detalhe sem erro", async () => {
    const old = row({ id: "old-1", name: "Campanha antiga", status: "RUNNING", marketingTemplateId: null, marketingTemplate: null });
    api.getCampaigns.mockResolvedValue({ data: [old], schedulerEnabled: true });
    api.getCampaign.mockResolvedValue({
      campaign: old,
      stats: { PENDING: 1, SENT: 0, FAILED: 0, SKIPPED: 0 },
      byChannel: { WHATSAPP: 1, EMAIL: 0 },
      total: 1,
      estimate: { perDay: 200, days: 1 },
    });
    renderPage();
    fireEvent.click((await screen.findAllByTestId("open-campaign-old-1"))[0]);
    expect(await screen.findByTestId("detail-meta")).toBeInTheDocument();
    expect(screen.queryByTestId("detail-template")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Encerrar" }).length).toBeGreaterThan(0);
  });

  it("aviso do agendador desligado continua na página", async () => {
    api.getCampaigns.mockResolvedValue({ data: [row()], schedulerEnabled: false });
    renderPage();
    expect(await screen.findByText(/agendador está/)).toBeInTheDocument();
  });

  it("?campanha= muda com a página aberta: o detalhe abre sem recarregar", async () => {
    api.getCampaign.mockResolvedValue({
      campaign: row({ id: "camp-9" }),
      stats: { PENDING: 1, SENT: 0, FAILED: 0, SKIPPED: 0 },
      byChannel: { WHATSAPP: 1, EMAIL: 0 },
      total: 1,
      estimate: { perDay: 200, days: 1 },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const tree = () => (
      <QueryClientProvider client={qc}>
        <CampanhasPage />
      </QueryClientProvider>
    );
    const { rerender } = render(tree());
    await screen.findAllByText("Campanha Rebeca");
    expect(api.getCampaign).not.toHaveBeenCalled();
    nav.search = "campanha=camp-9";
    rerender(tree());
    await waitFor(() => expect(api.getCampaign).toHaveBeenCalledWith("camp-9"));
  });

  it("'Usar' na aba Modelos abre a nova campanha já com o modelo", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Modelos" }));
    fireEvent.click(await screen.findByRole("button", { name: "Usar" }));

    expect(await screen.findByRole("heading", { name: "Nova campanha" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome da campanha"), { target: { value: "Com modelo" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("radio", { name: /Modelo Rebeca/ })).toBeChecked();
  });

  it("celular: cabeçalho em coluna e alvos de 44 px", async () => {
    renderPage();
    await screen.findAllByText("Campanha Rebeca");
    const header = screen.getByRole("heading", { name: "Campanhas de ativação" }).parentElement?.parentElement;
    expect(header).toHaveClass("flex-col", "sm:flex-row");
    expect(screen.getByRole("button", { name: "Nova campanha" })).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: "Modelos" })).toHaveClass("min-h-11");
  });
});

describe("CampanhasPage — números na lista (spec 2026-10-01 parte 2 §8.4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.search = "";
    api.getAudienceOptions.mockResolvedValue({ total: 0, cities: [] });
    mkt.listMarketingTemplates.mockResolvedValue([template()]);
  });

  it("colunas Entregues, Lidos, Cliques e Custo", async () => {
    api.getCampaigns.mockResolvedValue({
      data: [row({ status: "RUNNING", delivered: 180, read: 120, clicked: 30, costBrl: 63 })],
      schedulerEnabled: true,
    });
    renderPage();
    for (const header of ["Entregues", "Lidos", "Cliques", "Custo"]) {
      expect((await screen.findAllByText(header)).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByTestId("campaign-delivered-camp-1")[0]).toHaveTextContent("180");
    expect(screen.getAllByText("120").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R$ 63,00").length).toBeGreaterThan(0);
  });

  it("API antiga, sem os números: '—'", async () => {
    api.getCampaigns.mockResolvedValue({ data: [row()], schedulerEnabled: true });
    renderPage();
    await screen.findAllByText("Campanha Rebeca");
    expect(screen.getAllByTestId("campaign-delivered-camp-1")[0]).toHaveTextContent("—");
    expect(screen.getAllByTestId("campaign-cost-camp-1")[0]).toHaveTextContent("—");
  });

  it("campanha sem rastreio (números null): '—' em vez de 0 e R$ 0,00", async () => {
    api.getCampaigns.mockResolvedValue({
      data: [row({ delivered: null, read: null, clicked: null, costBrl: null })],
      schedulerEnabled: true,
    });
    renderPage();
    await screen.findAllByText("Campanha Rebeca");
    expect(screen.getAllByTestId("campaign-delivered-camp-1")[0]).toHaveTextContent("—");
    expect(screen.getAllByTestId("campaign-cost-camp-1")[0]).toHaveTextContent("—");
    expect(screen.queryByText("R$ 0,00")).not.toBeInTheDocument();
  });
});

describe("CampanhasPage — busca, situação e páginas vêm da API (L10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.search = "";
    api.getCampaigns.mockResolvedValue({ data: [row()], schedulerEnabled: true });
    mkt.listMarketingTemplates.mockResolvedValue([template()]);
  });
  afterEach(cleanup);

  it("a busca da tela vai para a API (antes não filtrava nada)", async () => {
    renderPage();
    await screen.findByTestId("open-campaign-camp-1");
    const field = screen.getByRole("textbox", { name: "Buscar" });
    fireEvent.change(field, { target: { value: "rebeca" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(api.pageParams).toHaveBeenLastCalledWith(expect.objectContaining({ q: "rebeca" })));
  });

  it("o filtro de situação vai como status", async () => {
    renderPage();
    await screen.findByTestId("open-campaign-camp-1");
    fireEvent.change(screen.getByRole("combobox", { name: "Situação" }), { target: { value: "PAUSED" } });
    await waitFor(() =>
      expect(api.pageParams).toHaveBeenLastCalledWith(expect.objectContaining({ status: "PAUSED" })),
    );
  });

  it("'Carregar mais' pede a página seguinte com o cursor, sem perder a anterior", async () => {
    api.getCampaigns.mockImplementation(async (params: { cursor?: string }) =>
      params.cursor
        ? { data: [row({ id: "camp-9", name: "Campanha antiga" })], schedulerEnabled: true }
        : { data: [row()], nextCursor: "c1", total: 2, schedulerEnabled: true },
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    await screen.findByTestId("open-campaign-camp-9");
    expect(screen.getByTestId("open-campaign-camp-1")).toBeInTheDocument();
  });
});
