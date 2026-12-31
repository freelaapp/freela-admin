import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeesToReviewTab } from "./fees-to-review-tab";

const api = vi.hoisted(() => ({ listFeesToReview: vi.fn(), returnFee: vi.fn() }));

vi.mock("@/modules/admin/infrastructure/offers-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

const auth = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => auth.permissions.includes(p) }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const item = (over: Record<string, unknown>) => ({
  vacancyId: "v-1",
  reviewReason: "TO_RETURN",
  storeName: "Bar do Zé",
  title: "Garçom",
  serviceDate: "2027-01-10",
  amountInCents: 1490,
  ...over,
});

const LIST = {
  items: [
    item({}),
    item({ vacancyId: "v-2", reviewReason: "FROZEN", title: "Cozinheiro" }),
    item({ vacancyId: "v-3", reviewReason: "NO_OUTCOME", title: "Barman" }),
  ],
  unreadable: 0,
};

const BUTTON = /Devolver R\$\s14,90/;
const CONFIRM = /Confirmar devolução de R\$\s14,90/;

function renderTab() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <FeesToReviewTab />
    </QueryClientProvider>,
  );
}

async function openReturn() {
  fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
  return screen.getByRole("dialog");
}

const writeReason = (text: string) =>
  fireEvent.change(screen.getByLabelText("Motivo da devolução"), { target: { value: text } });

beforeEach(() => {
  vi.clearAllMocks();
  auth.permissions = ["SUBSCRIPTIONS", "FINANCE"];
  api.listFeesToReview.mockResolvedValue(LIST);
  api.returnFee.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("Taxas a conferir", () => {
  it("carregando", () => {
    api.listFeesToReview.mockReturnValue(new Promise(() => {}));
    renderTab();
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
  });

  it("mostra os três motivos, a empresa, a vaga e o dia do turno", async () => {
    renderTab();

    expect(await screen.findByText("A devolver")).toBeInTheDocument();
    expect(screen.getByText("Congelada: sem prova e sem resposta")).toBeInTheDocument();
    expect(screen.getByText("Sem desfecho há 7 dias")).toBeInTheDocument();
    expect(screen.getAllByText("Bar do Zé")).toHaveLength(3);
    expect(screen.getAllByText(/Turno em 10\/01\/2027/)).toHaveLength(3);
  });

  it("só a taxa 'a devolver' tem o botão", async () => {
    renderTab();
    expect(await screen.findAllByRole("button", { name: BUTTON })).toHaveLength(1);
  });

  it("sem a permissão Financeiro o botão não aparece", async () => {
    auth.permissions = ["SUBSCRIPTIONS"];
    renderTab();

    await screen.findByText("A devolver");
    expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
    expect(screen.getByText(/permissão Financeiro/)).toBeInTheDocument();
  });

  it("vazio", async () => {
    api.listFeesToReview.mockResolvedValue({ items: [], unreadable: 0 });
    renderTab();
    expect(await screen.findByText("Nenhuma taxa para conferir.")).toBeInTheDocument();
  });

  it("erro: diz que não carregou, sem dizer que está vazio", async () => {
    api.listFeesToReview.mockRejectedValue(new Error("500"));
    renderTab();

    expect(await screen.findByText("Não conseguimos carregar as taxas a conferir.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma taxa para conferir.")).not.toBeInTheDocument();
  });

  it("item fora do formato: avisa quantos, e não diz que está vazio", async () => {
    api.listFeesToReview.mockResolvedValue({ items: [], unreadable: 2 });
    renderTab();

    expect(await screen.findByText(/2 taxa\(s\) vieram em formato que o painel não lê/)).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma taxa para conferir.")).not.toBeInTheDocument();
  });

  it("sem motivo não envia", async () => {
    renderTab();
    const dialog = await openReturn();

    expect(within(dialog).getByRole("button", { name: CONFIRM })).toBeDisabled();
    writeReason("   ");
    fireEvent.click(within(dialog).getByRole("button", { name: CONFIRM }));
    expect(api.returnFee).not.toHaveBeenCalled();
  });

  it("confirma dizendo a empresa e a vaga, e envia o motivo", async () => {
    renderTab();
    const dialog = await openReturn();
    expect(within(dialog).getByText(/Bar do Zé/)).toHaveTextContent("Garçom");
    expect(api.returnFee).not.toHaveBeenCalled();

    writeReason("  Sobrou lugar no ciclo  ");
    fireEvent.click(within(dialog).getByRole("button", { name: CONFIRM }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.returnFee).toHaveBeenCalledWith("v-1", "Sobrou lugar no ciclo");
    await waitFor(() => expect(api.listFeesToReview).toHaveBeenCalledTimes(2));
  });

  it("duplo clique envia uma vez só", async () => {
    api.returnFee.mockReturnValue(new Promise(() => {}));
    renderTab();
    const dialog = await openReturn();
    writeReason("Sobrou lugar no ciclo");

    const confirm = within(dialog).getByRole("button", { name: CONFIRM });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(api.returnFee).toHaveBeenCalled());
    expect(api.returnFee).toHaveBeenCalledTimes(1);
  });

  it("erro na devolução: o quadro fica, com o motivo, e não diz que devolveu", async () => {
    const config = { headers: new AxiosHeaders() };
    api.returnFee.mockRejectedValue(
      new AxiosError("x", "500", config, {}, {
        status: 500,
        statusText: "",
        headers: {},
        config,
        data: {},
      }),
    );
    renderTab();
    const dialog = await openReturn();
    writeReason("Sobrou lugar no ciclo");
    fireEvent.click(within(dialog).getByRole("button", { name: CONFIRM }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não conseguimos confirmar a devolução.",
    );
    expect(screen.getByLabelText("Motivo da devolução")).toHaveValue("Sobrou lugar no ciclo");
    expect(within(dialog).getByRole("button", { name: CONFIRM })).toBeEnabled();
  });
});
