import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminMap,
  MapFreelancerProfile,
  MapNearbyPerson,
  MapPerson,
  MapVacancy,
} from "@/modules/admin/infrastructure/map-api";

/**
 * Mapa v2 (lote da reunião de 30/11; telas.md c.1 e c.2): contador do dia, canceladas opcionais e
 * modo reposição. Tudo só quando a API manda o contador (`counts`, chave MAP_ADMIN_V2_ENABLED);
 * sem ele, o mapa é o de antes e nenhum parâmetro novo é enviado.
 */
const state = vi.hoisted(() => ({ permissions: ["JOBS", "FREELANCERS"] as string[] }));
const api = vi.hoisted(() => ({
  getAdminMap: vi.fn(),
  getMapNearby: vi.fn(),
  getMapNearbyV2: vi.fn(),
  getMapContact: vi.fn(),
  getMapProfile: vi.fn(),
}));
const mapa = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => state.permissions.includes(p) }),
}));
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: true, isLoading: false }),
}));
vi.mock("@/modules/admin/infrastructure/map-api", () => api);
vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getProviderHistory: vi.fn(async () => []),
}));
vi.mock("./_components/leaflet-map", () => ({
  LeafletMap: (props: {
    vacancies: MapVacancy[];
    nearby: MapPerson[];
    numbered?: boolean;
    houseId?: string | null;
    onSelectVacancy: (id: string) => void;
    onSelectPerson: (p: MapPerson, v: MapVacancy) => void;
  }) => {
    mapa.last = props as unknown as Record<string, unknown>;
    return (
      <div data-testid="fake-map" data-numbered={String(!!props.numbered)} data-house={props.houseId ?? ""}>
        {props.vacancies.map((v) => (
          <button key={v.id} onClick={() => props.onSelectVacancy(v.id)}>pino vaga {v.id}</button>
        ))}
        {props.nearby.map((p, i) => (
          <button key={p.userId} onClick={() => props.onSelectPerson(p, props.vacancies[0])}>
            pino {i + 1} {p.userId}
          </button>
        ))}
      </div>
    );
  },
}));

import MapaPage from "./page";

const vaga = (over: Partial<MapVacancy> = {}): MapVacancy => ({
  id: "v1", title: "Garçom", serviceType: "garcom", contractorName: "Coco Bambu", city: "Campinas",
  neighborhood: "Cambuí", startTime: "2026-11-29T21:00:00Z", endTime: "2026-11-30T02:00:00Z",
  state: "PROBLEM", latitude: -22.9, longitude: -47.06, titulars: [], reserves: [], ...over,
});
const dados = (over: Partial<AdminMap> = {}): AdminMap => ({
  generatedAt: "", date: "2026-11-29", cities: ["Campinas"], vacancies: [vaga()], withoutLocation: [], truncated: false,
  counts: { total: 7, onMap: 2, withoutLocation: 0, cancelled: 5 },
  ...over,
});
const pessoa = (over: Partial<MapNearbyPerson>): MapNearbyPerson => ({
  role: "NEARBY", position: null, userId: "n1", name: "Carla Dias", phone: null, avatarUrl: null,
  averageRating: 4.9, totalRatings: 31, city: "Campinas", neighborhood: null, latitude: -22.9, longitude: -47.05,
  distanceKm: 2.1, distanceApprox: false, providerId: "p-n1", jobTitle: "Garçom", tier: "OURO", reputationScore: 95,
  totalCompletedServices: 40, hasVideo: true, roleMatch: "SAME_ROLE", relation: null, relationLabel: null, relationAt: null,
  ...over,
});
const perfil: MapFreelancerProfile = {
  userId: "n1", providerId: "p-n1", name: "Carla Dias", avatarUrl: null, presentationVideoUrl: null, curriculum: null,
  bio: null, jobTitle: "Garçom", specialties: ["Cumim"], city: "Campinas", neighborhood: null, uf: "SP", age: 28,
  distanceKm: 2.1, distanceApprox: false, averageRating: 4.9, totalRatings: 31, completedServices: 5, totalCompletedServices: 40,
  tier: "OURO", tierLabel: "Ouro", reputationScore: 95, lowPriority: false, relation: null, relationLabel: null, relationAt: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MapaPage />
    </QueryClientProvider>,
  );
}

async function abrirReposicao() {
  renderPage();
  fireEvent.click(await screen.findByText("pino vaga v1"));
  fireEvent.click(await screen.findByRole("button", { name: /Achar substituto/ }));
  return screen.findByTestId("faixa-reposicao");
}

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = ["JOBS", "FREELANCERS"];
  window.history.replaceState(null, "", "/mapa");
  api.getAdminMap.mockImplementation(async () => dados());
  api.getMapNearby.mockResolvedValue([]);
  api.getMapNearbyV2.mockResolvedValue({
    radiusKm: 15,
    limit: 30,
    roleFilterApplied: true,
    people: [
      pessoa({}),
      pessoa({ userId: "n2", name: "Davi Reis", distanceKm: 3.4, relation: "CANDIDATE", relationLabel: "Candidato a esta vaga" }),
      pessoa({ userId: "n3", name: "Ana Souza", distanceKm: 4.2, relation: "WITHDREW", relationLabel: "Desistiu desta vaga", relationAt: "2026-11-29T20:40:00Z" }),
    ],
  });
  api.getMapContact.mockResolvedValue("11977776666");
  api.getMapProfile.mockResolvedValue(perfil);
});

describe("mapa v2 desligado (sem contador)", () => {
  it("sem contador, sem caixa de canceladas, sem 'Achar substituto' e sem parâmetros novos", async () => {
    api.getAdminMap.mockImplementation(async () => {
      const d = dados();
      delete d.counts;
      return d;
    });
    renderPage();
    fireEvent.click(await screen.findByText("pino vaga v1"));
    expect(screen.queryByTestId("contador-do-dia")).toBeNull();
    expect(screen.queryByLabelText(/Mostrar canceladas/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Achar substituto/ })).toBeNull();
    expect(screen.queryByText("Cancelada")).toBeNull();
    expect(api.getAdminMap.mock.calls.every((c) => !("includeCancelled" in c[0]))).toBe(true);
    expect(api.getMapNearbyV2).not.toHaveBeenCalled();
  });
});

describe("mapa v2: contador e canceladas", () => {
  it("contador que fecha a conta, com o (?) explicando de onde vem", async () => {
    renderPage();
    const contador = await screen.findByTestId("contador-do-dia");
    expect(contador).toHaveTextContent("7 vagas no dia: 2 no mapa, 5 canceladas, 0 sem localização");
    fireEvent.click(within(contador).getByRole("button", { name: "O que o contador conta" }));
    expect(screen.getByRole("note")).toHaveTextContent("horário de Brasília");
  });

  it("'Mostrar canceladas' pede as canceladas e lista no fim, sem escolher a vaga cancelada", async () => {
    api.getAdminMap.mockImplementation(async (params: { includeCancelled?: boolean }) =>
      params.includeCancelled
        ? dados({ vacancies: [vaga(), vaga({ id: "vc", title: "Cumim", state: "CANCELLED" })] })
        : dados(),
    );
    renderPage();
    fireEvent.click(await screen.findByLabelText("Mostrar canceladas (5)"));
    await waitFor(() => expect(api.getAdminMap.mock.calls.at(-1)![0]).toMatchObject({ includeCancelled: true }));
    const lista = await screen.findByTestId("lista-canceladas");
    expect(lista).toHaveTextContent("Cumim");
    expect(lista).toHaveTextContent("Cancelada");
    expect(screen.getByText(/Canceladas \(1\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("pino vaga vc"));
    expect(screen.queryByRole("button", { name: /Achar substituto/ })).toBeNull();
  });

  it("sem canceladas no dia a caixa fica desabilitada", async () => {
    api.getAdminMap.mockImplementation(async () => dados({ counts: { total: 2, onMap: 2, withoutLocation: 0, cancelled: 0 } }));
    renderPage();
    expect(await screen.findByLabelText("Mostrar canceladas (0)")).toBeDisabled();
  });
});

describe("mapa v2: modo reposição", () => {
  it("abre com 15 km e 'Só Garçom', em três grupos numerados na mesma ordem dos pinos", async () => {
    await abrirReposicao();
    await waitFor(() => expect(api.getMapNearbyV2).toHaveBeenCalledWith("v1", { radiusKm: 15, sameRole: true }, expect.anything()));
    const lista = await screen.findByTestId("lista-reposicao");
    expect(lista).toHaveTextContent("3 freelancers de Garçom a até 15 km");
    expect(lista).toHaveTextContent("Já se candidataram (1)");
    expect(lista).toHaveTextContent("Outros da região (1)");
    expect(lista).toHaveTextContent("Já saíram desta vaga (1)");
    expect(lista).toHaveTextContent("Desistiu desta vaga às 17h40");
    const ordem = screen.getAllByTestId("linha-reposicao").map((li) => li.id);
    expect(ordem).toEqual(["repor-n2", "repor-n1", "repor-n3"]);
    // O mapa recebe a mesma ordem, numerada, com a casa na vaga.
    expect(screen.getByTestId("fake-map")).toHaveAttribute("data-numbered", "true");
    expect(screen.getByTestId("fake-map")).toHaveAttribute("data-house", "v1");
    expect(screen.getByText("pino 1 n2")).toBeInTheDocument();
    // O telefone NÃO foi buscado só por abrir.
    expect(api.getMapContact).not.toHaveBeenCalled();
  });

  it("raio e cargo refazem a busca", async () => {
    await abrirReposicao();
    fireEvent.click(await screen.findByRole("button", { name: "30 km" }));
    await waitFor(() => expect(api.getMapNearbyV2).toHaveBeenCalledWith("v1", { radiusKm: 30, sameRole: true }, expect.anything()));
    fireEvent.click(screen.getByLabelText("Só Garçom"));
    await waitFor(() => expect(api.getMapNearbyV2).toHaveBeenCalledWith("v1", { radiusKm: 30, sameRole: false }, expect.anything()));
  });

  it("WhatsApp busca o telefone no clique (com o registro do mapa) e reaproveita na segunda vez", async () => {
    await abrirReposicao();
    await screen.findByTestId("lista-reposicao");
    fireEvent.click(screen.getByRole("button", { name: "WhatsApp de Carla Dias" }));
    await waitFor(() => expect(api.getMapContact).toHaveBeenCalledWith("v1", "n1", "MAP_NEARBY"));
    expect(await screen.findByText("Mensagem pelo WhatsApp")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ligar para Carla Dias" }));
    expect(await screen.findByTestId("caixa-ligar")).toHaveTextContent("11977776666");
    expect(api.getMapContact).toHaveBeenCalledTimes(1);
  });

  it("telefone que falhou: aviso e Tentar de novo", async () => {
    api.getMapContact.mockRejectedValueOnce(new Error("503"));
    await abrirReposicao();
    await screen.findByTestId("lista-reposicao");
    fireEvent.click(screen.getByRole("button", { name: "Ligar para Carla Dias" }));
    expect(await screen.findByText(/Não foi possível buscar o telefone deste freelancer/)).toBeInTheDocument();
  });

  it("sem telefone válido (404 MAP_CONTACT_NOT_FOUND): 'Sem telefone no cadastro.', não erro", async () => {
    api.getMapContact.mockRejectedValueOnce(
      Object.assign(new Error("Not Found"), {
        isAxiosError: true,
        response: { status: 404, data: { error: { code: "MAP_CONTACT_NOT_FOUND", message: "Contato não disponível para esta vaga." } } },
      }),
    );
    await abrirReposicao();
    await screen.findByTestId("lista-reposicao");
    fireEvent.click(screen.getByRole("button", { name: "Ligar para Carla Dias" }));
    expect(await screen.findByText("Sem telefone no cadastro.")).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível buscar o telefone/)).toBeNull();
    expect(screen.queryByTestId("caixa-ligar")).toBeNull();
  });

  it("Perfil abre o diálogo de hoje como 'Perfil do freelancer', sem telefone até o clique", async () => {
    await abrirReposicao();
    await screen.findByTestId("lista-reposicao");
    fireEvent.click(screen.getByRole("button", { name: "Perfil de Carla Dias" }));
    await waitFor(() => expect(api.getMapProfile).toHaveBeenCalledWith("v1", "n1"));
    expect(await screen.findByText("Perfil do freelancer")).toBeInTheDocument();
    expect(screen.getByText("Cargos: Garçom, Cumim")).toBeInTheDocument();
    expect(api.getMapContact).not.toHaveBeenCalled();
    const dialogo = screen.getByRole("dialog", { name: "Perfil de Carla Dias" });
    fireEvent.click(within(dialogo).getByRole("button", { name: /WhatsApp/ }));
    await waitFor(() => expect(api.getMapContact).toHaveBeenCalledWith("v1", "n1", "MAP_PROFILE"));
    expect(await within(dialogo).findByTestId("telefone-revelado")).toHaveTextContent("11977776666");
  });

  it("clicar num pino numerado destaca a linha", async () => {
    await abrirReposicao();
    await screen.findByTestId("lista-reposicao");
    fireEvent.click(screen.getByText("pino 2 n1"));
    expect(document.getElementById("repor-n1")?.className).toMatch(/border-\[#eca826\]/);
  });

  it("vazio com o cargo: oferece 30 km e todos os cargos", async () => {
    api.getMapNearbyV2.mockResolvedValue({ radiusKm: 15, limit: 30, roleFilterApplied: true, people: [] });
    await abrirReposicao();
    expect(await screen.findByText("Nenhum freelancer de Garçom a até 15 km.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aumentar para 30 km" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver todos os cargos" })).toBeInTheDocument();
  });

  it("'Sair da reposição' volta ao mapa normal com a vaga escolhida", async () => {
    await abrirReposicao();
    fireEvent.click(screen.getByRole("button", { name: "Sair da reposição" }));
    expect(screen.queryByTestId("faixa-reposicao")).toBeNull();
    expect(screen.getByRole("button", { name: /Achar substituto/ })).toBeInTheDocument();
  });

  it("link direto /mapa?vaga=&dia=&repor=1 abre o dia e a reposição; sem Freelancers, só o aviso", async () => {
    state.permissions = ["JOBS"];
    window.history.replaceState(null, "", "/mapa?vaga=v1&dia=2026-11-29&repor=1");
    renderPage();
    expect(await screen.findByTestId("faixa-reposicao")).toBeInTheDocument();
    expect(screen.getByText("Para ver os freelancers em volta, peça acesso à área Freelancers.")).toBeInTheDocument();
    await waitFor(() => expect(api.getAdminMap.mock.calls.at(-1)![0]).toMatchObject({ date: "2026-11-29" }));
    expect(api.getMapNearbyV2).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });
});
