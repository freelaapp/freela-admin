import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import type {
  ContractorLocationView,
  LocationIssueContractor,
  LocationIssuesView,
} from "@/modules/admin/infrastructure/address-review-api";

type ListState = {
  data?: LocationIssuesView;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  isFetching?: boolean;
};

const h = vi.hoisted(() => ({
  enabled: true,
  isAdmin: true,
  listFor: (() => ({})) as (page: number) => ListState,
  listCalls: [] as Array<{ page: number; enabled: boolean }>,
  refetch: vi.fn(),
  mutateAsync: vi.fn(),
  contractors: [] as ContractorItem[],
  detailError: null as unknown,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { name: "Bruna" }, isAdmin: h.isAdmin }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: () => ({ enabled: h.enabled, isLoading: false }),
  useLocationIssues: (page: number, enabled: boolean) => {
    h.listCalls.push({ page, enabled });
    return { isLoading: false, isError: false, isFetching: false, refetch: h.refetch, ...h.listFor(page) };
  },
  usePinContractorLocation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/modules/admin/application/use-admin-contractors", () => ({
  useAdminContractor: (id: string) => {
    const data = h.contractors.find((c) => c.id === id);
    const error = data ? null : (h.detailError ?? axiosError(404, { error: { code: "CONTRACTOR_NOT_FOUND" } }));
    return { data, isError: !data, error, refetch: h.refetch };
  },
  useAdminUpdateContractor: () => ({ mutateAsync: h.mutateAsync, isPending: false }),
}));
// Sonda: prova com que empresa e local o "Fixar no mapa" abriu (o mapa tem teste próprio).
vi.mock("../_components/pin-location-dialog", () => ({
  PinLocationDialog: ({ target }: { target: { contractorId: string; location: { label: string }; cityRecognized: boolean | null } }) => (
    <div data-testid="pin-probe">{`${target.contractorId} · ${target.location.label} · ${String(target.cityRecognized)}`}</div>
  ),
}));

import EnderecosAConferirPage from "../page";

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, { status, statusText: "", headers: {}, config, data });
}

const loc = (over: Partial<ContractorLocationView>): ContractorLocationView => ({
  latitude: -23.0,
  longitude: -46.9,
  precision: "CITY",
  level: "CITY",
  label: "Só a cidade",
  exact: false,
  checked: false,
  basis: null,
  ...over,
});

const empresa = (over: Partial<LocationIssueContractor>): LocationIssueContractor => ({
  id: "c1",
  userId: "u1",
  companyName: "Bar do Zé",
  networkName: null,
  address: { cep: "13270-000", street: "Rua A", number: null, neighborhood: "Centro", city: "Valinhos", uf: "SP", complement: null },
  missingFields: ["NUMBER"],
  missingFieldsLabel: "Falta: número",
  cityRecognized: true,
  location: loc({}),
  upcomingVacancies: { total: 2, filled: 1, autoStartPossible: 0, withoutAutoStart: 2, nextStartAt: "2026-12-05T22:30:00.000Z" },
  ...over,
});

const view = (items: LocationIssueContractor[], over: Partial<LocationIssuesView["contractors"]> = {}): LocationIssuesView => ({
  generatedAt: "2026-12-01T15:00:00.000Z",
  summary: {
    activeContractors: 390,
    contractorsWithoutExactAddress: 118,
    contractorsWithoutExactAddressByLevel: { NONE: 40, CITY: 50, APPROXIMATE: 28 },
    contractorsWithUpcomingVacancies: 7,
    contractorsWithUpcomingVacanciesWithoutExactAddress: 2,
    upcomingVacancies: 32,
    upcomingVacanciesWithoutAutoStart: 3,
    upcomingVacanciesFilled: 20,
    upcomingVacanciesFilledWithoutAutoStart: 1,
    upcomingVacanciesWithOwnAddressWithoutAutoStart: 1,
    upcomingVacanciesTruncated: false,
  },
  contractors: { items, page: 1, pageSize: 30, total: items.length, totalPages: 1, ...over },
  vacancies: {
    total: 1,
    items: [
      {
        id: "v9",
        contractorId: "c7",
        companyName: "Rede X — Loja 2",
        title: "Cozinheiro",
        startTime: "2026-12-03T12:00:00.000Z",
        status: "OPEN",
        filled: false,
        address: "Av. B, 200 - Campinas/SP",
        place: { kind: "OWN_CITY", label: "Endereço próprio da vaga: só a cidade", ownAddress: true, autoStartPossible: false },
      },
    ],
  },
});

const fullContractor: ContractorItem = {
  id: "c1",
  userId: "u1",
  companyName: "Bar do Zé",
  contactName: "Zé",
  contactEmail: "contato@bardoze.com.br",
  registrationEmail: "ze@bardoze.com.br",
  contactPhone: "+5511999990000",
  city: "Valinhos",
  uf: "SP",
  cep: "13270-000",
  street: "Rua A",
  number: null,
  neighborhood: "Centro",
  complement: null,
  segment: "Bar",
  cnpj: "12.345.678/0001-90",
  cpf: null,
  isActive: true,
  createdAt: "2026-09-01T12:00:00.000Z",
  jobs: 3,
  ticketMedio: null,
  avaliacao: null,
};

describe("Endereços a conferir", () => {
  beforeEach(() => {
    h.enabled = true;
    h.isAdmin = true;
    h.listCalls = [];
    h.mutateAsync.mockReset();
    h.contractors = [fullContractor];
    h.detailError = null;
    h.refetch.mockReset();
    h.listFor = () => ({ data: view([empresa({})]) });
  });

  it("chave da API desligada: só o aviso, sem erro, e a lista nem é pedida", () => {
    h.enabled = false;
    render(<EnderecosAConferirPage />);
    expect(screen.getByTestId("enderecos-desligado")).toHaveTextContent("ainda não foi ligada");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(h.listCalls.every((c) => c.enabled === false)).toBe(true);
  });

  it("a lista responde 404 FEATURE_DISABLED (desligaram depois): o mesmo aviso, sem erro vermelho", () => {
    h.listFor = () => ({ isError: true, error: axiosError(404, { error: { code: "FEATURE_DISABLED" } }) });
    render(<EnderecosAConferirPage />);
    expect(screen.getByTestId("enderecos-desligado")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("outro erro: a mensagem de erro", () => {
    h.listFor = () => ({ isError: true, error: axiosError(500, {}) });
    render(<EnderecosAConferirPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar a lista.");
  });

  it("explica o que é endereço exato e por que importa; números do topo com a conta e a fonte", () => {
    render(<EnderecosAConferirPage />);
    expect(screen.getByText(/O que é endereço exato:/).parentElement).toHaveTextContent("achado pela rua e pelo número");
    expect(screen.getByText(/Por que importa:/).parentElement).toHaveTextContent(
      "O início automático pela localização do freelancer só funciona com o endereço exato",
    );
    const resumo = screen.getByTestId("enderecos-resumo");
    expect(resumo).toHaveTextContent("Empresas com vaga próxima e sem endereço exato");
    expect(resumo).toHaveTextContent("2 de 7");
    expect(resumo).toHaveTextContent("3 de 32");
    expect(resumo).toHaveTextContent("Conta: 40 sem local no mapa + 50 só a cidade + 28 só o bairro = 118.");
    expect(screen.getByText(/Fonte: cadastro das empresas ativas e das vagas, lido na hora/)).toBeInTheDocument();
  });

  it("linha da empresa: nível no mapa, o que falta, as vagas próximas com a conta e as ações (ADMIN)", () => {
    render(<EnderecosAConferirPage />);
    const row = screen.getByTestId("enderecos-empresa");
    expect(row).toHaveTextContent("Bar do Zé");
    expect(within(row).getByText("Só a cidade")).toBeInTheDocument();
    expect(row).toHaveTextContent("Falta: número");
    expect(row).toHaveTextContent("Vagas próximas sem início automático: 2 de 2");
    expect(row).toHaveTextContent("2 = vagas desta empresa a partir de agora, ainda não iniciadas (1 já com freelancer escolhido)");
    expect(within(row).getByRole("button", { name: "Corrigir endereço" })).toBeEnabled();
    expect(within(row).getByRole("button", { name: "Fixar no mapa" })).toBeEnabled();
  });

  it("vagas com endereço próprio não exato: lista à parte, com o motivo e o aviso de que corrigir a empresa não resolve", () => {
    render(<EnderecosAConferirPage />);
    expect(screen.getByText("Vagas próximas com endereço próprio não exato (1)")).toBeInTheDocument();
    const vaga = screen.getByTestId("enderecos-vaga");
    expect(vaga).toHaveTextContent("Cozinheiro · Rede X — Loja 2");
    expect(vaga).toHaveTextContent("Aberta");
    expect(vaga).toHaveTextContent("Endereço próprio da vaga: só a cidade");
    expect(screen.getByText(/corrigir a empresa não muda o local dela/)).toBeInTheDocument();
  });

  it("recrutador (não ADMIN): sem o 'Fixar no mapa' e com o aviso de quem pode", () => {
    h.isAdmin = false;
    render(<EnderecosAConferirPage />);
    expect(screen.queryByRole("button", { name: "Fixar no mapa" })).not.toBeInTheDocument();
    expect(screen.getByText(/“Fixar no mapa” é só para administrador/)).toBeInTheDocument();
  });

  it("cidade fora da lista do IBGE: 'Fixar no mapa' desligado e o aviso para corrigir antes", () => {
    h.listFor = () => ({ data: view([empresa({ cityRecognized: false })]) });
    render(<EnderecosAConferirPage />);
    expect(screen.getByRole("button", { name: "Fixar no mapa" })).toBeDisabled();
    expect(screen.getByTestId("enderecos-empresa")).toHaveTextContent("corrija em “Corrigir endereço” antes de fixar no mapa");
  });

  it("'Fixar no mapa' abre com a empresa e o local de hoje", () => {
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Fixar no mapa" }));
    expect(screen.getByTestId("pin-probe")).toHaveTextContent("c1 · Só a cidade · true");
  });

  it("paginação: 'Próxima' pede a página 2; página vazia depois de corrigir volta uma", async () => {
    h.listFor = (page) =>
      page === 1
        ? { data: view([empresa({})], { total: 31, totalPages: 2 }) }
        : { data: view([], { page: 2, total: 30, totalPages: 1 }) };
    render(<EnderecosAConferirPage />);
    expect(screen.getByTestId("enderecos-paginacao")).toHaveTextContent("Mostrando 1–30 de 31 empresas · página 1 de 2");
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() => expect(h.listCalls.some((c) => c.page === 2)).toBe(true));
    // A página 2 veio vazia: volta para a 1 sozinha.
    await waitFor(() => expect(h.listCalls[h.listCalls.length - 1].page).toBe(1));
  });

  it("'Corrigir endereço': abre o Editar Empresa com a empresa inteira; com o local na resposta, mostra antes e depois", async () => {
    h.mutateAsync.mockResolvedValueOnce({
      data: fullContractor,
      location: {
        before: loc({}),
        after: loc({ precision: "APPROXIMATE", level: "APPROXIMATE", label: "Só o bairro" }),
        changed: true,
        upcomingVacancies: null,
      },
    });
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    expect(screen.getByText("Editar Empresa")).toBeInTheDocument();
    // O e-mail de contato veio da lista de Empresas (salvar com ele vazio apagaria o e-mail).
    expect(screen.getByLabelText("E-mail de contato")).toHaveValue("contato@bardoze.com.br");
    fireEvent.change(screen.getByLabelText("Número"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    const result = await screen.findByTestId("resultado-local");
    expect(h.mutateAsync).toHaveBeenCalledWith({
      id: "c1",
      payload: expect.objectContaining({ number: "10", contactEmail: "contato@bardoze.com.br" }),
    });
    expect(result).toHaveTextContent("Só achamos o bairro");
    expect(result).toHaveTextContent("Antes: Só a cidade");
    expect(result).toHaveTextContent("Depois: Só o bairro");
    expect(result).toHaveTextContent("Confira o CEP e o número da empresa, ou fixe o local no mapa.");

    // Do resultado, "Fixar no mapa" (ADMIN) abre o pino com o local novo; a API confere a cidade.
    fireEvent.click(within(result).getByRole("button", { name: "Fixar no mapa" }));
    expect(screen.getByTestId("pin-probe")).toHaveTextContent("c1 · Só o bairro · null");
  });

  it("Editar Empresa com a chave desligada (sem o local na resposta): fecha como hoje", async () => {
    h.mutateAsync.mockResolvedValueOnce({ data: fullContractor, location: null });
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(screen.queryByText("Editar Empresa")).not.toBeInTheDocument());
    expect(screen.queryByTestId("resultado-local")).not.toBeInTheDocument();
  });

  it("achou o endereço exato: verde, sem próximo passo e sem 'Fixar no mapa'", async () => {
    h.mutateAsync.mockResolvedValueOnce({
      data: fullContractor,
      location: {
        before: loc({}),
        after: loc({ precision: "ADDRESS", level: "ADDRESS_CHECKED", label: "Endereço exato (conferido)", exact: true, checked: true, basis: "CEP" }),
        changed: true,
        upcomingVacancies: { total: 2, filled: 1, autoStartPossible: 2, withoutAutoStart: 0, nextStartAt: null, items: [], truncated: false },
      },
    });
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    const result = await screen.findByTestId("resultado-local");
    expect(result).toHaveTextContent("Achamos o endereço exato no mapa");
    expect(result).toHaveTextContent("Vagas próximas que o sistema consegue iniciar sozinho: 2 de 2");
    expect(within(result).queryByRole("button", { name: "Fixar no mapa" })).not.toBeInTheDocument();
  });

  it("empresa que não existe mais (404): aviso no lugar do formulário", () => {
    h.contractors = [];
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Esta empresa não existe mais.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("outro erro ao ler a empresa: diz que não carregou e oferece tentar de novo", () => {
    h.contractors = [];
    h.detailError = axiosError(500, {});
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar os dados da empresa.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it("404 sem o código da empresa (rota que a API ainda não tem): não diz que a empresa sumiu", () => {
    h.contractors = [];
    h.detailError = axiosError(404, { message: "Cannot GET /v1/bars-restaurants/admin/contractors/c1" });
    render(<EnderecosAConferirPage />);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir endereço" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar os dados da empresa.");
  });
});
