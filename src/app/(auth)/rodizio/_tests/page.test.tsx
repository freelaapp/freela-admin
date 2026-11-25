import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ isSuperAdmin: true, allowed: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: auth.isSuperAdmin }) }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: auth.allowed }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/rotation-api", () => ({
  getRotationSummary: vi.fn(),
  getRotationReport: vi.fn(),
  getRotationEmployers: vi.fn(),
  listRotationReleases: vi.fn(),
  createRotationRelease: vi.fn(),
  revokeRotationRelease: vi.fn(),
  createRotationSplit: vi.fn(),
  revokeRotationSplit: vi.fn(),
  downloadRotationReportCsv: vi.fn(),
}));

import {
  createRotationSplit,
  getRotationEmployers,
  getRotationReport,
  getRotationSummary,
  listRotationReleases,
} from "@/modules/admin/infrastructure/rotation-api";
import RodizioPage from "../page";

const PARAMS = { shortLimit: 3, shortDays: 7, longLimit: 15, longDays: 30, warnPct: 75 };
const GROUP = {
  key: "CNPJ:11222333",
  kind: "CNPJ_ROOT",
  label: "Rede Bar do Zé",
  cnpjRoot: "11.222.333",
  stores: [
    { contractorId: "c1", name: "Bar do Zé Pinheiros" },
    { contractorId: "c2", name: "Bar do Zé Moema" },
  ],
};

function summary(mode: "OFF" | "SHADOW" | "ENFORCE") {
  return mode === "OFF"
    ? { mode, shadowSince: null, params: null, warnAt: null, sentence: null }
    : { mode, shadowSince: "2026-11-25T12:00:00.000Z", params: PARAMS, warnAt: { short: 3, long: 12 }, sentence: "x" };
}

const REPORT = {
  mode: "SHADOW",
  window: "LONG",
  params: PARAMS,
  page: 1,
  total: 1,
  summary: {
    atLimit: 14,
    warn: 23,
    over: 2,
    released: 1,
    excludedNoJob: 0,
    source: { from: "2026-10-26", to: "2027-01-21", readAt: "2026-11-25T17:05:00.000Z" },
    shadowSummary: { events: 9, pairs: 5, vacancies: 6, byEntryPoint: { ROUND_ASK: 5, CANDIDATE_LIST: 3, RESERVE_RANK: 1 } },
    warnAt: { short: 3, long: 12 },
    readFor: "2026-11-25",
  },
  byEmployer: [{ employerGroup: GROUP, pairsAtLimit: 6, pairsWarn: 3 }],
  items: [
    {
      providerGlobalId: "p1",
      providerName: "Maria Souza",
      employerGroup: GROUP,
      short: { peak: 1, limit: 3, days: 7 },
      long: { peak: 15, limit: 15, days: 30 },
      status: "LIMIT",
      availableFrom: "2026-12-12",
      shifts: [
        { vacancyId: "v1", day: "2026-11-14", storeName: "Bar do Zé Pinheiros", state: "DONE" },
        { vacancyId: "v2", day: "2026-11-28", storeName: "Bar do Zé Moema", state: "UPCOMING" },
      ],
      pendingLotAnswer: false,
      release: null,
    },
  ],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RodizioPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.isSuperAdmin = true;
  auth.allowed = true;
  vi.mocked(listRotationReleases).mockResolvedValue([]);
});

describe("página Rodízio (A2)", () => {
  it("desligado: só a faixa, nada de relatório nem erro", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("OFF"));
    renderPage();
    expect(await screen.findByText("Rodízio desligado. Nada é contado.")).toBeInTheDocument();
    expect(screen.getByText("Situação: desligado")).toBeInTheDocument();
    expect(getRotationReport).not.toHaveBeenCalled();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("só contando: faixa do modo, resumo com a conta e a fonte, por empresa e o cartão do par", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("SHADOW"));
    vi.mocked(getRotationReport).mockResolvedValue(REPORT as never);
    renderPage();
    expect(await screen.findByText("14 pares no limite · 23 perto")).toBeInTheDocument();
    expect(
      screen.getByText("O rodízio está só contando. Ninguém sai de lista. A página mostra quem teria saído."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Par = freelancer \+ empresa\. No limite: 15 turnos/)).toBeInTheDocument();
    expect(screen.getByText(/Perto: 12\./)).toBeInTheDocument();
    expect(screen.getByText(/Fonte: candidaturas aceitas de 26\/10 a 21\/01/)).toBeInTheDocument();
    expect(screen.getByText(/Teriam ficado de fora: 9 escolhas em 6 vagas \(pré-seleção 5 · lista 3 · suplente 1\)/)).toBeInTheDocument();
    const pair = screen.getByTestId("rotation-pair");
    expect(within(pair).getByText("Maria Souza · Rede Bar do Zé")).toBeInTheDocument();
    expect(within(pair).getByText("30 dias: 15 de 15 · 7 dias: 1 de 3")).toBeInTheDocument();
    expect(within(pair).getByText("No limite")).toBeInTheDocument();
    expect(within(pair).getByText("Volta a partir de 12/12")).toBeInTheDocument();
    expect(within(pair).getByText("Turnos: 14/11 (feitos) · 28/11 (confirmados)")).toBeInTheDocument();
    expect(within(pair).getByText(/mesmo CNPJ raiz 11\.222\.333/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Janela de 30 dias" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Janela de 7 dias" })).toBeInTheDocument();
  });

  it("trocar para 7 dias pede a janela curta à API", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("SHADOW"));
    vi.mocked(getRotationReport).mockResolvedValue(REPORT as never);
    renderPage();
    await screen.findByTestId("rotation-pair");
    fireEvent.click(screen.getByRole("button", { name: "Janela de 7 dias" }));
    await waitFor(() =>
      expect(getRotationReport).toHaveBeenLastCalledWith(expect.objectContaining({ window: "SHORT", page: 1 })),
    );
  });

  it("vazio, e erro com 'Tentar de novo'", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValueOnce({ ...REPORT, total: 0, items: [], byEmployer: [] } as never);
    renderPage();
    expect(await screen.findByText("Nenhum par perto do limite agora.")).toBeInTheDocument();
  });

  it("erro do relatório mostra a mensagem e tenta de novo", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("SHADOW"));
    vi.mocked(getRotationReport).mockRejectedValueOnce(new Error("boom")).mockRejectedValueOnce(new Error("boom")).mockResolvedValue(REPORT as never);
    renderPage();
    expect(await screen.findByText("Não foi possível carregar o relatório.", {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByTestId("rotation-pair")).toBeInTheDocument();
  });

  it("Liberar com motivo abre o diálogo da empresa", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValue({ ...REPORT, mode: "ENFORCE" } as never);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Liberar com motivo" }));
    expect(screen.getByText("Liberar Maria em Rede Bar do Zé?")).toBeInTheDocument();
    expect(screen.getByText("Hoje: 15 de 15 em 30 dias (no limite)")).toBeInTheDocument();
  });

  it("par com liberação mostra quem liberou e o Desfazer", async () => {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValue({
      ...REPORT,
      items: [
        {
          ...REPORT.items[0],
          release: { id: "r1", extraShifts: 1, validUntil: "2026-12-10", byName: "Ana Lima", reason: "Evento fechado" },
        },
      ],
    } as never);
    renderPage();
    expect(await screen.findByText(/Liberado até 10\/12 por Ana Lima: "Evento fechado"/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desfazer liberação" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
  });
});

describe("filtro por freelancer (A6: Ver no rodízio)", () => {
  it("?providerGlobalId= filtra o relatório e deixa Ver todos", async () => {
    window.history.pushState({}, "", "/rodizio?providerGlobalId=pg-9");
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValue(REPORT as never);
    renderPage();
    expect(await screen.findByText("Mostrando só um freelancer.")).toBeInTheDocument();
    await waitFor(() =>
      expect(getRotationReport).toHaveBeenLastCalledWith(expect.objectContaining({ providerGlobalId: "pg-9" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    await waitFor(() =>
      expect(vi.mocked(getRotationReport).mock.calls.at(-1)?.[0]).not.toHaveProperty("providerGlobalId"),
    );
    window.history.pushState({}, "", "/");
  });
});

describe("?window=SHORT (Ver no rodízio de quem está barrado na janela curta)", () => {
  it("abre já na janela de 7 dias", async () => {
    window.history.pushState({}, "", "/rodizio?providerGlobalId=pg-9&window=SHORT");
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValue(REPORT as never);
    renderPage();
    await waitFor(() =>
      expect(getRotationReport).toHaveBeenLastCalledWith(expect.objectContaining({ window: "SHORT", providerGlobalId: "pg-9" })),
    );
    window.history.pushState({}, "", "/");
  });
});

describe("aba Empregadores (A2, T23/T28)", () => {
  const EMPLOYERS = {
    groups: [{ employerGroup: GROUP, stores: [] }],
    divergences: [
      { contractorId: "c1", name: "Bar do Zé Pinheiros", contractorCnpj: "11222333000181", contractorDocument: "CPF", storeCnpj: null, storeCnpjRoot: null },
    ],
    networksWithoutCnpj: [],
    networksWithManyRoots: [
      {
        organizationId: "o1",
        name: "Rede Coco",
        networkKey: "ORG:o1",
        stores: [
          { contractorId: "c9", name: "Coco Franquia", cnpjRoot: "99.888.777", separated: false, canSeparate: true },
          { contractorId: "c8", name: "Coco Matriz", cnpjRoot: "11.222.333", separated: false, canSeparate: false },
        ],
      },
    ],
    rootInManyEmployers: [],
    ineffectiveSplits: [],
    sameCpfPairs: [],
    splits: [],
  };

  async function openTab() {
    vi.mocked(getRotationSummary).mockResolvedValue(summary("ENFORCE"));
    vi.mocked(getRotationReport).mockResolvedValue(REPORT as never);
    vi.mocked(getRotationEmployers).mockResolvedValue(EMPLOYERS as never);
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Empregadores" }));
  }

  it("mostra o texto 'Como a empresa soma' e as seções", async () => {
    await openTab();
    expect(await screen.findByText(/lojas da mesma rede somam, salvo a conta marcada como separada/)).toBeInTheDocument();
    expect(screen.getByText("Divergências de CNPJ")).toBeInTheDocument();
    expect(screen.getByText("Redes com mais de uma raiz de CNPJ")).toBeInTheDocument();
  });

  it("super-admin vê Marcar só onde a API diz que cabe e marca com motivo", async () => {
    vi.mocked(createRotationSplit).mockResolvedValue({ id: "s1", activeReleasesInNetwork: 0 } as never);
    await openTab();
    const buttons = await screen.findAllByRole("button", { name: "Marcar como conta separada" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Franquia de outro dono, contrato conferido" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Marcar como conta separada" }).pop()!);
    await waitFor(() =>
      expect(createRotationSplit).toHaveBeenCalledWith("c9", "Franquia de outro dono, contrato conferido"),
    );
  });

  it("quem não é super-admin não vê o botão de marcar", async () => {
    auth.isSuperAdmin = false;
    await openTab();
    await screen.findByText("Redes com mais de uma raiz de CNPJ");
    expect(screen.queryByRole("button", { name: "Marcar como conta separada" })).not.toBeInTheDocument();
  });

  it("422 da marca mostra a mensagem da API", async () => {
    vi.mocked(createRotationSplit).mockRejectedValue(
      new AxiosError("x", "ERR", undefined, undefined, {
        status: 422,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: "ROTATION_SPLIT_INVALID", message: "Esta loja não tem CNPJ próprio diferente do da rede." } },
      }),
    );
    await openTab();
    fireEvent.click((await screen.findAllByRole("button", { name: "Marcar como conta separada" }))[0]);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Franquia de outro dono, contrato conferido" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Marcar como conta separada" }).pop()!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta loja não tem CNPJ próprio diferente do da rede.");
  });
});
