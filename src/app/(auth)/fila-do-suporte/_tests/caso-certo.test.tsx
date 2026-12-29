import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna Lima" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  getVacancyOperations: vi.fn().mockResolvedValue(null),
}));

import {
  brt,
  supportCaseItem,
  supportCaseList,
} from "@/modules/admin/application/support-queue.test-fixtures";
import { listSupportCases } from "@/modules/admin/infrastructure/support-cases-api";
import { listSupportRequests } from "@/modules/admin/infrastructure/support-requests-api";
import FilaDoSuportePage from "../page";

/** Um caso de 07/11, visto em 09/11: a fila de "hoje" o esconderia. */
const scrollIntoView = vi.fn();

function renderPage(search: string) {
  window.history.replaceState({}, "", `/fila-do-suporte${search}`);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FilaDoSuportePage />
    </QueryClientProvider>,
  );
}
const item = supportCaseItem();
const marked = () => document.querySelector("[data-marked-case]");
const gone = () => screen.queryByText("Este caso já saiu da Fila.");

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.mocked(listSupportRequests).mockRejectedValue(
    new AxiosError("x", "ERR", undefined, undefined, {
      status: 404,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "FEATURE_DISABLED" } },
    }),
  );
  vi.mocked(listSupportCases).mockResolvedValue(supportCaseList({ items: [item] }));
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-11-09T10:00:00") });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
});

const todos = () => screen.getByRole("button", { name: /^Todos/ });
const hoje = () => screen.getByRole("button", { name: /^Hoje/ });

describe("Fila do suporte, ?caso= (Central de casos, fatia 3c)", () => {
  it("abre em Todos, rola até o cartão, marca e põe o foco", async () => {
    renderPage(`?caso=${item.id}`);
    await waitFor(() => expect(marked()).not.toBeNull());
    expect(marked()).toHaveTextContent(item.vacancy.companyName!);
    expect(marked()).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(todos()).toHaveAttribute("aria-pressed", "true");
    expect(gone()).toBeNull();
  });

  it("mexer em um filtro desliga a marca", async () => {
    renderPage(`?caso=${item.id}`);
    await waitFor(() => expect(marked()).not.toBeNull());
    fireEvent.click(todos());
    expect(marked()).toBeNull();
  });

  it("caso que não está na lista: diz que saiu e volta para a fila de hoje", async () => {
    renderPage("?caso=outro-caso");
    expect(await screen.findByText("Este caso já saiu da Fila.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver a fila de hoje" }));
    expect(gone()).toBeNull();
    expect(hoje()).toHaveAttribute("aria-pressed", "true");
  });

  it("enquanto a lista carrega, não diz que saiu", () => {
    vi.mocked(listSupportCases).mockReturnValue(new Promise(() => {}));
    renderPage("?caso=outro-caso");
    expect(gone()).toBeNull();
  });

  it("sem o parâmetro, ou com valor estranho, a tela é a de hoje", async () => {
    renderPage("?caso=<x>");
    await waitFor(() => expect(hoje()).toBeInTheDocument());
    expect(hoje()).toHaveAttribute("aria-pressed", "true");
    expect(marked()).toBeNull();
    expect(gone()).toBeNull();
  });
});
