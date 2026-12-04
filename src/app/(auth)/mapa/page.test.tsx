import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MapPerson, MapVacancy } from "@/modules/admin/infrastructure/map-api";

const state = vi.hoisted(() => ({ permissions: ["JOBS", "FREELANCERS"] as string[], enabled: true }));
const api = vi.hoisted(() => ({
  getAdminMap: vi.fn(),
  getMapNearby: vi.fn(),
  getMapContact: vi.fn(),
}));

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
  useMapEnabled: () => ({ enabled: state.enabled, isLoading: false }),
}));
vi.mock("@/modules/admin/infrastructure/map-api", () => api);
// O mapa de verdade carrega o Leaflet por CDN; aqui só importa o que a página passa para ele.
vi.mock("./_components/leaflet-map", () => ({
  LeafletMap: ({
    vacancies, nearby, selectedId, fitKey, onSelectVacancy, onSelectPerson,
  }: {
    vacancies: MapVacancy[]; nearby: MapPerson[]; selectedId: string | null; fitKey: string;
    onSelectVacancy: (id: string) => void; onSelectPerson: (p: MapPerson, v: MapVacancy) => void;
  }) => (
    <div data-testid="fake-map" data-fit-key={fitKey} data-selected={selectedId ?? ""}>
      {vacancies.map((v) => (
        <div key={v.id}>
          <button onClick={() => onSelectVacancy(v.id)}>pino vaga {v.id}</button>
          {[...v.titulars, ...(v.id === selectedId ? nearby : [])].map((p) => (
            <button key={p.userId} onClick={() => onSelectPerson(p, v)}>pino pessoa {p.userId}</button>
          ))}
        </div>
      ))}
    </div>
  ),
}));

import MapaPage from "./page";

const person = (over: Partial<MapPerson>): MapPerson => ({
  role: "TITULAR", position: null, userId: "t1", name: "Tati", phone: "11988887777", avatarUrl: null,
  averageRating: null, totalRatings: 0, city: "Valinhos", neighborhood: null,
  latitude: -23.01, longitude: -46.9, distanceKm: 1, distanceApprox: false, ...over,
});
const vacancy = (over: Partial<MapVacancy> = {}): MapVacancy => ({
  id: "v1", title: "Garçom", serviceType: "garcom", contractorName: "Casa", city: "Valinhos",
  neighborhood: "Centro", startTime: "2026-11-28T22:30:00Z", endTime: "2026-11-29T02:00:00Z",
  state: "EMPTY", latitude: -23, longitude: -46.9, titulars: [person({})], reserves: [], ...over,
});
const mapData = () => ({
  generatedAt: "", date: "", cities: ["Jundiaí", "Valinhos"], vacancies: [vacancy()], withoutLocation: [], truncated: false,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MapaPage />
    </QueryClientProvider>,
  );
}

describe("página do Mapa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["JOBS", "FREELANCERS"];
    state.enabled = true;
    api.getAdminMap.mockImplementation(async () => mapData());
    api.getMapNearby.mockImplementation(async () => [person({ role: "NEARBY", userId: "n1", name: "Nina", phone: null })]);
    api.getMapContact.mockResolvedValue("11977776666");
  });

  // Achado 5: chave desligada = a página não busca nada.
  it("com a chave desligada mostra o aviso e não busca dados", async () => {
    state.enabled = false;
    renderPage();
    expect(await screen.findByTestId("map-disabled")).toBeInTheDocument();
    expect(api.getAdminMap).not.toHaveBeenCalled();
  });

  // Achado 3: o cartão e o mapa vivem num invólucro isolado.
  it("o invólucro do mapa isola as camadas (isolate)", async () => {
    renderPage();
    expect((await screen.findByTestId("map-frame")).className).toMatch(/\bisolate\b/);
  });

  // Achado 10: trocar o dia limpa cidade, vaga selecionada e cartão.
  it("trocar o dia zera a cidade, a vaga selecionada e o cartão da pessoa", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText(/Cidade/), { target: { value: "Valinhos" } });
    fireEvent.click(await screen.findByText("pino pessoa t1"));
    expect(screen.getByTestId("person-card")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Dia do serviço/), { target: { value: "2026-11-29" } });
    expect(screen.queryByTestId("person-card")).not.toBeInTheDocument();
    expect((screen.getByLabelText(/Cidade/) as HTMLSelectElement).value).toBe("");
    await waitFor(() => {
      const last = api.getAdminMap.mock.calls.at(-1)!;
      expect(last[0]).toEqual({ date: "2026-11-29", city: undefined });
    });
  });

  // Achado 11: "Abrir perfil" só com a permissão da ficha.
  it("Abrir perfil aparece só para quem tem Freelancers", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("pino pessoa t1"));
    expect(screen.getByRole("link", { name: "Abrir perfil" })).toHaveAttribute("href", "/engajamento/freelancer/t1");
  });
  it("sem Freelancers não há link de perfil nem busca de freelancers em volta", async () => {
    state.permissions = ["JOBS"];
    renderPage();
    fireEvent.click(await screen.findByText("pino pessoa t1"));
    expect(screen.queryByRole("link", { name: "Abrir perfil" })).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(api.getMapNearby).not.toHaveBeenCalled();
  });

  // Achados 2 e 4: vizinhos só da vaga selecionada; raio com pausa; telefone só no clique.
  it("busca os freelancers em volta só da vaga selecionada e só aplica o raio depois de parar de arrastar", async () => {
    renderPage();
    await screen.findByText("pino vaga v1");
    expect(api.getMapNearby).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("pino vaga v1"));
    await waitFor(() => expect(api.getMapNearby).toHaveBeenCalledWith("v1", 15, expect.anything()));
    const slider = screen.getByLabelText(/Raio em volta/);
    for (const v of ["20", "30", "40"]) fireEvent.change(slider, { target: { value: v } });
    await waitFor(() => expect(api.getMapNearby).toHaveBeenCalledWith("v1", 40, expect.anything()), { timeout: 2000 });
    const radii = api.getMapNearby.mock.calls.map((c) => c[1]);
    expect(radii).not.toContain(20);
    expect(radii).not.toContain(30);
    // A busca do mapa em si não depende do raio.
    expect(api.getAdminMap.mock.calls.every((c) => !("radiusKm" in c[0]))).toBe(true);
  });

  it("o telefone de quem está em volta só é pedido ao clicar em Mandar mensagem; titular já traz o dele", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("pino vaga v1"));
    fireEvent.click(await screen.findByText("pino pessoa n1"));
    expect(api.getMapContact).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Mandar mensagem/ }));
    await waitFor(() => expect(api.getMapContact).toHaveBeenCalledWith("v1", "n1"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  // Achado 9: o diálogo não diz que a plataforma enviou.
  it("o diálogo do mapa diz 'Abrir no WhatsApp', não 'Enviar pela plataforma'", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("pino pessoa t1"));
    fireEvent.click(screen.getByRole("button", { name: /Mandar mensagem/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Abrir no WhatsApp");
    expect(dialog).not.toHaveTextContent(/pela plataforma/i);
  });

  // Reunião de 30/11 (A3): o mapa ficava preso numa vaga, sem jeito de voltar à visão geral.
  it("\"Ver todas\" tira a vaga escolhida e o cartão da pessoa e pede ao mapa para enquadrar tudo de novo", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("pino pessoa t1"));
    expect(screen.getByTestId("person-card")).toBeInTheDocument();
    const mapa = screen.getByTestId("fake-map");
    expect(mapa).toHaveAttribute("data-selected", "v1");
    const chaveAntes = mapa.getAttribute("data-fit-key");

    fireEvent.click(screen.getByRole("button", { name: /Ver todas/ }));
    expect(screen.queryByTestId("person-card")).not.toBeInTheDocument();
    expect(screen.getByTestId("fake-map")).toHaveAttribute("data-selected", "");
    expect(screen.getByTestId("fake-map").getAttribute("data-fit-key")).not.toBe(chaveAntes);
  });

  it("trocar o dia muda a chave de enquadramento (o mapa enquadra os pinos do dia novo)", async () => {
    renderPage();
    const antes = (await screen.findByTestId("fake-map")).getAttribute("data-fit-key");
    fireEvent.change(screen.getByLabelText(/Dia do serviço/), { target: { value: "2026-11-29" } });
    const depois = screen.getByTestId("fake-map").getAttribute("data-fit-key");
    expect(depois).not.toBe(antes);
    expect(depois).toContain("2026-11-29");
  });

  it("a recarga de 60 s não muda a chave de enquadramento (o mapa não pula sozinho)", async () => {
    renderPage();
    await screen.findByText("pino vaga v1");
    const antes = screen.getByTestId("fake-map").getAttribute("data-fit-key");
    fireEvent.click(screen.getByRole("button", { name: /Atualizar/ }));
    await waitFor(() => expect(api.getAdminMap).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("fake-map").getAttribute("data-fit-key")).toBe(antes);
  });

  // Lote de 01/12, item 1: `awaitingConfirmation` (só com a chave da API) muda o texto da vaga na
  // lista e ganha uma linha na legenda, com a mesma cor do "Em andamento".
  it("sem o campo novo: a vaga em andamento diz 'Em andamento' e a legenda é a de hoje", async () => {
    api.getAdminMap.mockImplementation(async () => ({ ...mapData(), vacancies: [vacancy({ state: "IN_PROGRESS" })] }));
    renderPage();
    await screen.findByText("pino vaga v1");
    expect(screen.getByText(/Casa · Centro · Em andamento/)).toBeInTheDocument();
    expect(screen.queryByTestId("legenda-turno-acabou")).toBeNull();
    expect(screen.queryByText(/Turno acabou · falta confirmar/)).toBeNull();
  });

  it("com o campo: turno acabado diz 'Turno acabou · falta confirmar' na lista e a legenda explica o '!'", async () => {
    api.getAdminMap.mockImplementation(async () => ({
      ...mapData(),
      vacancies: [
        vacancy({ state: "IN_PROGRESS", awaitingConfirmation: true }),
        vacancy({ id: "v2", state: "IN_PROGRESS", awaitingConfirmation: false, neighborhood: "Vila" }),
      ],
    }));
    renderPage();
    await screen.findByText("pino vaga v1");
    expect(screen.getByText("! Turno acabou · falta confirmar")).toBeInTheDocument();
    expect(screen.getByText(/Casa · Vila · Em andamento/)).toBeInTheDocument();
    const legenda = screen.getByTestId("legenda-turno-acabou");
    expect(legenda).toHaveTextContent("!Turno acabou · falta confirmar");
    expect(legenda.querySelector("i")).toHaveStyle({ background: "#2563eb" });
  });

  it("legenda mostra os ícones novos: casinha = vaga, bonequinho T/R1 e freelancer por perto", async () => {
    renderPage();
    await screen.findByText("pino vaga v1");
    expect(screen.getByTestId("legenda-vaga")).toHaveTextContent("Casinha = vaga");
    expect(screen.getByTestId("legenda-titular").querySelector("svg")?.innerHTML).toContain(">T</text>");
    expect(screen.getByTestId("legenda-suplente").querySelector("svg")?.innerHTML).toContain(">R1</text>");
    expect(screen.getByTestId("legenda-em-volta")).toHaveTextContent("Freelancer por perto");
  });
});

