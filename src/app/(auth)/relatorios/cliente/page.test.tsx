import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { REPORT_FIXTURE } from "@/modules/admin/application/client-report.fixture";

const { get, download } = vi.hoisted(() => ({ get: vi.fn(), download: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => ({ get }) }));
vi.mock("@/modules/admin/infrastructure/client-report-pdf", () => ({ downloadClientReportPdf: download }));

import ClientReportPage from "./page";

const CLIENTS = [
  REPORT_FIXTURE.client,
  { ...REPORT_FIXTURE.client, id: "c2", name: "Bistrô Azul", city: "Santos", planCode: "VIP", planName: "Vip" },
  { ...REPORT_FIXTURE.client, id: "c3", name: "Bistrô Azul", city: null, uf: null },
  { ...REPORT_FIXTURE.client, id: "c4", name: "Grill Norte", city: "Recife", uf: "PE", otherNames: ["Norte Alimentos Ltda"], document: "12345678000190", eligible: true },
  { ...REPORT_FIXTURE.client, id: "c5", name: "Rede Gigante", city: "Santos", uf: "SP", planCode: "ENTERPRISE", planName: "Premium", eligible: false },
];
const httpError = (status: number, code: string, message: string) =>
  new AxiosError("x", undefined, undefined, undefined, {
    status,
    data: { error: { code, message } },
  } as AxiosResponse);

let reportAnswer: () => unknown;
beforeEach(() => {
  download.mockReset().mockResolvedValue(undefined);
  reportAnswer = () => REPORT_FIXTURE;
  get.mockReset().mockImplementation(async (url: string) => {
    if (url === "/client-reports/clients") return { data: { data: CLIENTS } };
    return { data: { data: reportAnswer() } };
  });
});

function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ClientReportPage />
    </QueryClientProvider>,
  );
}
async function choose(text: string, index = 0) {
  const box = await screen.findByRole("combobox", { name: "Cliente" });
  await waitFor(() => expect(box).toBeEnabled());
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click(screen.getAllByRole("option")[index]);
}
const generate = () => fireEvent.click(screen.getByRole("button", { name: "Gerar relatório" }));
const exportButton = () => screen.getByRole("button", { name: "Exportar PDF" });

describe("Relatório do cliente", () => {
  it("gera com o cliente e o período escolhidos e baixa o PDF com o nome combinado", async () => {
    open();
    expect(exportButton()).toBeDisabled();
    await choose("joao");
    generate();

    const sheet = await screen.findByRole("article");
    expect(get).toHaveBeenLastCalledWith("/client-reports/c1", { params: { period: "this_month" } });
    const inSheet = within(sheet);
    expect(inSheet.getByText("Padaria do João")).toBeInTheDocument();
    expect(inSheet.getByText("01/12/2026 a 15/12/2026")).toBeInTheDocument();
    expect(inSheet.getByText("R$ 4.680,00")).toBeInTheDocument();
    expect(inSheet.getByText("+12% sobre o período anterior")).toBeInTheDocument();
    expect(inSheet.getByText("Freela por vaga: R$ 26,00")).toBeInTheDocument();
    expect(inSheet.getByText("6 vagas não concluídas:").parentElement).toHaveTextContent(
      "4 faltas de freelancer e 2 cancelamentos feitos pelo cliente.",
    );
    expect(inSheet.getByText("Habitual")).toBeInTheDocument();
    expect(inSheet.getByText("sem dado")).toBeInTheDocument();
    expect(inSheet.getByText("sem avaliações no período")).toBeInTheDocument();
    expect(inSheet.getByText("Gerado pelo painel admin em 15/12/2026")).toBeInTheDocument();

    fireEvent.click(exportButton());
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith(
        sheet,
        "Relatorio-Padaria-do-Joao-2026-12-01-a-2026-12-15.pdf",
      ),
    );
  });

  it("clientes com o mesmo nome aparecem com a cidade e o plano", async () => {
    open();
    const box = await screen.findByRole("combobox", { name: "Cliente" });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "bistro" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Bistrô AzulSantos/SP · plano Vip",
      "Bistrô AzulCidade não informada · plano Grátis",
    ]);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText(/Nenhum cliente encontrado. Tente o nome da loja, a razão social, o CNPJ ou a cidade./)).toBeInTheDocument();
  });

  it("acha pela razão social e pelo CNPJ, mostrando o que casou", async () => {
    open();
    const box = await screen.findByRole("combobox", { name: "Cliente" });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "alimentos recife" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Também: Norte Alimentos Ltda");
    fireEvent.change(box, { target: { value: "12.345.678/0001-90" } });
    expect(screen.getByRole("option")).toHaveTextContent("Também: CNPJ 12.345.678/0001-90");
    fireEvent.click(screen.getByRole("option"));
    expect(box).toHaveValue("Grill Norte");
  });

  it("cliente que não gera o relatório aparece no fim, com o motivo, e não pode ser escolhido", async () => {
    open();
    const box = await screen.findByRole("combobox", { name: "Cliente" });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "santos" } });
    const [ok, blocked] = screen.getAllByRole("option");
    expect(ok).toHaveTextContent("Bistrô Azul");
    expect(blocked).toHaveTextContent("Rede Gigante");
    expect(blocked).toHaveTextContent("Premium");
    expect(blocked).toHaveTextContent("O plano Premium não gera este relatório.");
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    expect(ok).not.toHaveAttribute("aria-disabled");
    fireEvent.click(blocked);
    expect(box).toHaveValue("santos");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(box).toHaveAttribute("aria-activedescendant", blocked.id);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box).toHaveValue("santos");
    fireEvent.click(ok);
    expect(box).toHaveValue("Bistrô Azul");
  });

  it("sem cliente ou sem as datas não pergunta nada à API e diz o que falta", async () => {
    open();
    generate();
    expect(screen.getByText("Escolha um cliente.")).toBeInTheDocument();
    await choose("joao");
    fireEvent.click(screen.getByRole("button", { name: "Personalizado" }));
    generate();
    expect(screen.getByText("Preencha a data inicial e a final.")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Data inicial"), { target: { value: "2026-11-25" } });
    fireEvent.change(screen.getByLabelText("Data final"), { target: { value: "2026-12-04" } });
    generate();
    await screen.findByRole("article");
    expect(get).toHaveBeenLastCalledWith("/client-reports/c1", {
      params: { period: "custom", from: "2026-11-25", to: "2026-12-04" },
    });
  });

  it("mudou o filtro depois de gerar: avisa que a folha ainda é a anterior", async () => {
    open();
    await choose("joao");
    generate();
    await screen.findByRole("article");
    expect(screen.queryByText(/Os filtros mudaram/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mês passado" }));
    expect(screen.getByText(/Os filtros mudaram/)).toHaveTextContent("Padaria do João, 01/12/2026 a 15/12/2026");
  });

  it.each([
    [() => { throw httpError(422, "REPORT_CLIENT_NOT_ELIGIBLE", "Cliente do plano Premium."); }, "Cliente do plano Premium."],
    [() => { throw httpError(404, "NOT_FOUND", "Cannot GET"); }, "ainda não está disponível no servidor"],
  ])("erro da API vira frase e o PDF fica desligado", async (answer, text) => {
    reportAnswer = answer;
    open();
    await choose("joao");
    generate();
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
  });

  it("resposta incompleta não vira relatório pela metade", async () => {
    reportAnswer = () => ({ ...REPORT_FIXTURE, totals: { ...REPORT_FIXTURE.totals, feeCents: undefined } });
    open();
    await choose("joao");
    generate();
    expect(
      await screen.findByText(/A resposta veio incompleta/, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("sem vagas: traços, sem faixa e a frase única", async () => {
    const none = { kind: "NONE" as const };
    reportAnswer = () => ({
      ...REPORT_FIXTURE,
      totals: { open: 0, completed: 0, freelancerCents: 0, feeCents: 0, efficiencyPct: null, ticketCents: null, feePerVacancyCents: null },
      changes: { freelancerCents: none, feeCents: none, ticketCents: none, open: none, completed: none, efficiencyPct: none },
      notCompleted: { count: 0, parts: [] },
      profiles: [],
      noShows: { count: 0, ratePct: null, covered: 0, reasons: [] },
      occurrences: { rows: [], more: 0 },
      observations: ["Nenhuma vaga no período."],
    });
    open();
    await choose("joao");
    generate();
    const sheet = within(await screen.findByRole("article"));
    expect(sheet.getAllByText("Nenhuma vaga no período.")).toHaveLength(2);
    expect(sheet.getByText("Nenhuma ocorrência no período.")).toBeInTheDocument();
    expect(sheet.queryByText(/não concluída/)).not.toBeInTheDocument();
    expect(sheet.getByText("Freela por vaga: –")).toBeInTheDocument();
  });
});
