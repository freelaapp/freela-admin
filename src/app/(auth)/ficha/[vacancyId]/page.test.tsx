import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useParams: () => ({ vacancyId: "vac-1" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: false }) }));

const api = vi.hoisted(() => ({
  getHiringRecord: vi.fn(),
  printHiringRecord: vi.fn(),
  downloadHiringRecordCsv: vi.fn(),
  listLegalHolds: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/hiring-record-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/hiring-record-api")>()),
  ...api,
}));

import { parseHiringRecord } from "@/modules/admin/infrastructure/hiring-record-api";
import FichaPage from "./page";

function apiError(status: number, code: string, message: string) {
  return new AxiosError(message, "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message } },
  });
}

const SECTION_KEYS = [
  "OFFER",
  "APPLICATIONS",
  "PRESELECTION",
  "INVITATIONS",
  "CHOICE",
  "CONTRACT",
  "ATTENDANCE",
  "PAYMENT",
  "REVIEWS",
  "MESSAGES",
  "OCCURRENCES",
  "TERMS_ROTATION",
];

function view(over: Record<string, unknown> = {}) {
  return parseHiringRecord({
    vacancy: {
      id: "vac-1",
      title: "Garçom",
      startTime: "2026-11-29T21:00:00.000Z",
      endTime: "2026-11-30T02:00:00.000Z",
      valueInCents: 12000,
      contractor: { id: "ctr-1", name: "Bar do Zé", cnpj: "12345678000190", fromVault: false },
    },
    retention: {
      until: "2032-12-31",
      evidenceUntil: "2031-11-29",
      fiscalUntil: "2032-12-31",
      basis: "LAST_SERVICE",
      years: 5,
      held: false,
      text: "Guardada até 29/11/2031: 5 anos depois do último serviço de Maria com Bar do Zé. Documentos fiscais até 31/12/2032.",
    },
    legacyNotice: null,
    // A API manda fora de ordem e sem a seção 12: a tela põe na ordem e a 12 entra vazia.
    sections: [
      {
        key: "APPLICATIONS",
        number: 2,
        title: "Candidaturas",
        empty: true,
        items: [],
      },
      {
        key: "OFFER",
        number: 1,
        title: "Oferta",
        empty: false,
        items: [
          {
            at: "2026-11-22T13:02:00.000Z",
            actor: { kind: "CONTRACTOR", id: "u1", name: "Carla Mendes" },
            channel: "SITE",
            ip: null,
            text: "criou: Garçom, 29/11 18h–23h, R$ 120,00",
            data: {},
          },
        ],
      },
      ...SECTION_KEYS.slice(2, 11).map((key, i) => ({ key, number: i + 3, title: key, empty: true, items: [] })),
    ],
    attachments: { contractHtml: null, rpa: null, insurance: null },
    legalHolds: [],
    exports: [{ format: "VIEW", adminName: "Ana Lima", createdAt: "2026-11-24T17:05:00.000Z" }],
    ...over,
  });
}

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FichaPage />
    </QueryClientProvider>,
  );
}

describe("Ficha da contratação (A4)", () => {
  const printSpy = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    window.print = printSpy;
    api.getHiringRecord.mockResolvedValue({ disabled: false, record: view() });
  });
  afterEach(() => vi.restoreAllMocks());

  it("as 12 seções, na ordem, com h2 e botão aria-expanded", async () => {
    renderIt();
    await screen.findByTestId("ficha");
    const ids = screen.getAllByTestId(/^ficha-section-/).map((el) => el.getAttribute("data-testid"));
    expect(ids).toEqual(SECTION_KEYS.map((k) => `ficha-section-${k}`));
    const offer = screen.getByTestId("ficha-section-OFFER");
    const toggle = within(offer).getByRole("button", { name: /1 Oferta/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.closest("h2")).not.toBeNull();
  });

  it("seção vazia: 'Nada registrado.' (a seção nunca some, nem a 12)", async () => {
    renderIt();
    const twelve = await screen.findByTestId("ficha-section-TERMS_ROTATION");
    expect(within(twelve).getByText("Nada registrado.")).toBeInTheDocument();
  });

  it("'Abrir tudo' abre as 12 e a linha do tempo usa <time dateTime>", async () => {
    renderIt();
    await screen.findByTestId("ficha");
    fireEvent.click(screen.getByRole("button", { name: "Abrir tudo" }));
    for (const key of SECTION_KEYS) {
      expect(within(screen.getByTestId(`ficha-section-${key}`)).getByRole("button")).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    }
    const time = screen.getByText("22/11 10h02");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", "2026-11-22T13:02:00.000Z");
    expect(time.closest("ol")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Fechar tudo" })).toBeInTheDocument();
  });

  it("o cabeçalho com a guarda e o porquê", async () => {
    renderIt();
    expect(await screen.findByTestId("ficha-retention")).toHaveTextContent(
      "Guardada até 29/11/2031: 5 anos depois do último serviço de Maria com Bar do Zé.",
    );
    expect(screen.getByText("Bar do Zé (CNPJ 12.345.678/0001-90) · Garçom")).toBeInTheDocument();
    expect(screen.getByText("dom 29/11/2026, 18h–23h · R$ 120,00")).toBeInTheDocument();
  });

  it("o aviso de vaga antiga", async () => {
    const notice =
      "Esta vaga é de antes de 26/11/2026. Alguns registros, como convites e quem aprovou, ainda não existiam.";
    api.getHiringRecord.mockResolvedValue({ disabled: false, record: view({ legacyNotice: notice }) });
    renderIt();
    expect(await screen.findByTestId("ficha-legacy")).toHaveTextContent(notice);
  });

  it("imprimir chama print DEPOIS do POST, já com o cabeçalho 'gerada em … por …'", async () => {
    let headerAtPrint: string | null = null;
    printSpy.mockImplementation(() => {
      headerAtPrint = screen.queryByTestId("ficha-printed-header")?.textContent ?? null;
    });
    api.printHiringRecord.mockResolvedValue({
      exportId: "exp-1",
      generatedAt: "2026-11-24T17:05:00.000Z",
      generatedByName: "Ana Lima",
    });
    renderIt();
    await screen.findByTestId("ficha");
    fireEvent.click(screen.getByRole("button", { name: /Imprimir \(PDF\)/ }));
    await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));
    expect(api.printHiringRecord).toHaveBeenCalledWith("vac-1");
    expect(api.printHiringRecord.mock.invocationCallOrder[0]).toBeLessThan(printSpy.mock.invocationCallOrder[0]);
    expect(headerAtPrint).toBe("Ficha da contratação · gerada em 24/11/2026 14h05 por Ana Lima");
  });

  it("sem o POST da impressão (erro), não imprime", async () => {
    api.printHiringRecord.mockRejectedValue(apiError(500, "X", "falhou"));
    renderIt();
    await screen.findByTestId("ficha");
    fireEvent.click(screen.getByRole("button", { name: /Imprimir \(PDF\)/ }));
    await waitFor(() => expect(api.printHiringRecord).toHaveBeenCalled());
    expect(printSpy).not.toHaveBeenCalled();
  });

  it("403 mostra 'Seu usuário não tem acesso'", async () => {
    api.getHiringRecord.mockRejectedValue(
      apiError(403, "FORBIDDEN", 'Seu usuário não tem acesso à área "Registros de prova".'),
    );
    renderIt();
    expect(await screen.findByText(/Seu usuário não tem acesso/)).toBeInTheDocument();
  });

  it("chave desligada: 'A ficha da contratação ainda não está ligada.'", async () => {
    api.getHiringRecord.mockResolvedValue({ disabled: true });
    renderIt();
    expect(await screen.findByText("A ficha da contratação ainda não está ligada.")).toBeInTheDocument();
  });

  it("erro: 'Não foi possível montar a ficha.' e Tentar de novo", async () => {
    api.getHiringRecord.mockRejectedValueOnce(apiError(500, "X", "x"));
    renderIt();
    expect(await screen.findByText("Não foi possível montar a ficha.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("a lista 'Exportações'", async () => {
    renderIt();
    expect(await screen.findByText("Abriu a ficha · Ana Lima · 24/11/2026 14h05")).toBeInTheDocument();
  });
});
