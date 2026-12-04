import "@testing-library/jest-dom";
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MapPerson, MapVacancy } from "@/modules/admin/infrastructure/map-api";
import { LeafletMap } from "./leaflet-map";

const PAYLOAD = '<img src=x onerror="window.__xss=1">';

/**
 * Leaflet falso com o mesmo comportamento que importa aqui: no Leaflet 1.9.4,
 * `bindTooltip(string)` grava `innerHTML`; com um nó DOM, só anexa o nó.
 */
function installFakeLeaflet() {
  const tooltips: HTMLElement[] = [];
  const chain = () => {
    const o: Record<string, unknown> = {};
    o.addTo = () => o;
    o.on = () => o;
    o.clearLayers = () => o;
    o.bindTooltip = (content: string | HTMLElement) => {
      const box = document.createElement("div");
      if (typeof content === "string") box.innerHTML = content;
      else box.appendChild(content);
      document.body.appendChild(box);
      tooltips.push(box);
      return o;
    };
    return o;
  };
  const map: Record<string, ReturnType<typeof vi.fn>> = {};
  map.setView = vi.fn(() => map);
  map.fitBounds = vi.fn(() => map);
  map.invalidateSize = vi.fn();
  map.remove = vi.fn();
  const L = {
    map: vi.fn(() => map),
    tileLayer: () => chain(),
    layerGroup: () => chain(),
    // Os parâmetros só dão tipo a `mock.calls` (o teste lê o raio de cada círculo).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    circleMarker: vi.fn((_latlng: unknown, _opts: { radius: number }) => chain()),
    polyline: () => chain(),
    marker: vi.fn(() => chain()),
    // Devolve as opções: o teste confere o que o mapa pediu ao Leaflet.
    divIcon: vi.fn((opts: Record<string, unknown>) => opts),
  };
  (window as unknown as { L: unknown }).L = L;
  return { tooltips, map, L };
}

/** ResizeObserver falso (o jsdom não tem): guarda o callback para o teste "redimensionar". */
class FakeResizeObserver {
  static last: FakeResizeObserver | null = null;
  observed: Element[] = [];
  disconnected = false;
  constructor(public cb: () => void) {
    FakeResizeObserver.last = this;
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
}

const person = (over: Partial<MapPerson>): MapPerson => ({
  role: "TITULAR", position: null, userId: "u1", name: "Ana", phone: null, avatarUrl: null,
  averageRating: null, totalRatings: 0, city: null, neighborhood: null,
  latitude: -23.01, longitude: -46.9, distanceKm: 1, distanceApprox: false, ...over,
});
const vacancy = (over: Partial<MapVacancy>): MapVacancy => ({
  id: "v1", title: "Garçom", serviceType: "garcom", contractorName: "Casa", city: "Valinhos",
  neighborhood: "Centro", startTime: "2026-11-28T22:30:00Z", endTime: "2026-11-29T02:00:00Z",
  state: "EMPTY", latitude: -23, longitude: -46.9, titulars: [], reserves: [], ...over,
});

describe("LeafletMap", () => {
  beforeEach(() => {
    (window as unknown as { __xss?: number }).__xss = undefined;
  });
  afterEach(() => {
    delete (window as unknown as { L?: unknown }).L;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    FakeResizeObserver.last = null;
  });

  // Achado 1 (grave): nome de empresa, título e nome do freelancer vêm do banco e entravam no tooltip como HTML.
  it("não executa HTML vindo do banco nos tooltips dos pinos (<img onerror>)", async () => {
    const { tooltips } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[
          vacancy({
            title: PAYLOAD,
            contractorName: PAYLOAD,
            titulars: [person({ name: PAYLOAD })],
          }),
        ]}
        nearby={[person({ role: "NEARBY", userId: "u2", name: PAYLOAD })]}
        selectedId="v1"
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(tooltips.length).toBeGreaterThanOrEqual(3));
    // Nenhum <img> foi criado a partir do texto e nada rodou.
    expect(document.querySelectorAll("img")).toHaveLength(0);
    expect(tooltips.every((t) => t.querySelector("img") === null)).toBe(true);
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
    // O texto aparece como texto, inteiro.
    expect(tooltips.some((t) => t.textContent?.includes(PAYLOAD))).toBe(true);
  });

  // Achado 3: os z-index do Leaflet (400-1000) ficam presos dentro do mapa.
  it("o contêiner do mapa isola as camadas (isolation: isolate) para não passar por cima de diálogos", async () => {
    installFakeLeaflet();
    const { getByTestId } = render(
      <LeafletMap vacancies={[]} nearby={[]} selectedId={null} fitKey="k" onSelectVacancy={() => {}} onSelectPerson={() => {}} />,
    );
    await waitFor(() => expect(getByTestId("leaflet-map")).toBeInTheDocument());
    expect(getByTestId("leaflet-map").className).toMatch(/\bisolate\b/);
  });
});

describe("LeafletMap — reunião de 30/11 (A3): enquadrar, redimensionar e vagas no mesmo local", () => {
  afterEach(() => {
    delete (window as unknown as { L?: unknown }).L;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    FakeResizeObserver.last = null;
  });

  const props = {
    nearby: [] as MapPerson[],
    onSelectVacancy: () => {},
    onSelectPerson: () => {},
  };
  /** Quantas vezes o mapa centralizou numa vaga (o `setView` do nascimento é zoom 10). */
  const centralizou = (map: Record<string, ReturnType<typeof vi.fn>>) =>
    map.setView.mock.calls.filter((c) => c[1] === 13).length;
  const tick = () => new Promise((r) => setTimeout(r, 20));

  it("enquadra todos os pinos na primeira carga e não pula de novo na recarga de 60 s", async () => {
    const { map } = installFakeLeaflet();
    const { rerender } = render(
      <LeafletMap {...props} vacancies={[vacancy({ id: "v1" })]} selectedId={null} fitKey="2026-11-30||0" />,
    );
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(1));
    // A recarga traz uma lista NOVA (outro array, uma vaga a mais), com a mesma chave.
    rerender(
      <LeafletMap
        {...props}
        vacancies={[vacancy({ id: "v1" }), vacancy({ id: "v2", latitude: -23.2 })]}
        selectedId={null}
        fitKey="2026-11-30||0"
      />,
    );
    await tick();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it("dia novo: espera os pinos do dia chegarem e enquadra de novo; \"Ver todas\" (chave nova) também", async () => {
    const { map } = installFakeLeaflet();
    const um = [vacancy({ id: "v1" })];
    const { rerender } = render(<LeafletMap {...props} vacancies={um} selectedId={null} fitKey="2026-11-30||0" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(1));
    // Trocou o dia: a lista some enquanto carrega — nada a enquadrar ainda.
    rerender(<LeafletMap {...props} vacancies={[]} selectedId={null} fitKey="2026-12-01||0" />);
    await tick();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    // Os pinos do dia novo chegaram: enquadra neles.
    const novo = [vacancy({ id: "v9", latitude: -22.5, longitude: -47.1 })];
    rerender(<LeafletMap {...props} vacancies={novo} selectedId={null} fitKey="2026-12-01||0" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(2));
    expect(map.fitBounds.mock.calls[1][0]).toEqual([[-22.5, -47.1]]);
    // "Ver todas" com nada escolhido: só a chave muda, e o mapa enquadra de novo.
    rerender(<LeafletMap {...props} vacancies={novo} selectedId={null} fitKey="2026-12-01||1" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(3));
  });

  it("escolher uma vaga centraliza uma vez; a recarga não puxa o mapa de volta; \"Ver todas\" enquadra tudo", async () => {
    const { map } = installFakeLeaflet();
    const lista = () => [vacancy({ id: "v1" }), vacancy({ id: "v2", latitude: -23.3, longitude: -47 })];
    const { rerender } = render(<LeafletMap {...props} vacancies={lista()} selectedId={null} fitKey="d||0" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(1));

    rerender(<LeafletMap {...props} vacancies={lista()} selectedId="v2" fitKey="d||0" />);
    await waitFor(() => expect(centralizou(map)).toBe(1));
    expect(map.setView).toHaveBeenLastCalledWith([-23.3, -47], 13);
    // Recarga de 60 s com a vaga escolhida: lista nova, mesma escolha — não centraliza de novo.
    rerender(<LeafletMap {...props} vacancies={lista()} selectedId="v2" fitKey="d||0" />);
    await tick();
    expect(centralizou(map)).toBe(1);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    // "Ver todas": a página tira a escolha e muda a chave.
    rerender(<LeafletMap {...props} vacancies={lista()} selectedId={null} fitKey="d||1" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(2));
    expect(map.fitBounds.mock.calls[1][0]).toEqual([
      [-23, -46.9],
      [-23.3, -47],
    ]);
  });

  it("avisa o Leaflet quando o quadro muda de tamanho e para de observar ao sair da tela", async () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const { map } = installFakeLeaflet();
    const { getByTestId, unmount } = render(
      <LeafletMap {...props} vacancies={[]} selectedId={null} fitKey="k" />,
    );
    await waitFor(() => expect(FakeResizeObserver.last).not.toBeNull());
    const observer = FakeResizeObserver.last!;
    expect(observer.observed).toEqual([getByTestId("leaflet-map")]);
    observer.cb();
    expect(map.invalidateSize).toHaveBeenCalledTimes(1);
    unmount();
    expect(observer.disconnected).toBe(true);
    expect(map.remove).toHaveBeenCalled();
  });

  it("sem ResizeObserver no navegador o mapa abre do mesmo jeito", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { map } = installFakeLeaflet();
    render(<LeafletMap {...props} vacancies={[vacancy({ id: "v1" })]} selectedId={null} fitKey="k" />);
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(1));
  });

  it("vagas no mesmo local viram casinhas deslocadas (nó DOM, sem HTML em texto); vaga sozinha também é casinha", async () => {
    const { L, tooltips } = installFakeLeaflet();
    render(
      <LeafletMap
        {...props}
        vacancies={[
          vacancy({ id: "a", title: PAYLOAD, startTime: "2026-11-28T20:00:00Z" }),
          vacancy({ id: "b", startTime: "2026-11-28T22:00:00Z" }),
          vacancy({ id: "sozinha", latitude: -23.5, longitude: -46.6 }),
        ]}
        selectedId={null}
        fitKey="k"
      />,
    );
    await waitFor(() => expect(L.marker).toHaveBeenCalledTimes(3));
    const icons = L.divIcon.mock.calls.map((c) => c[0] as { html: HTMLElement; className: string; iconAnchor: number[]; iconSize: number[] });
    expect(icons).toHaveLength(3);
    expect(icons.every((i) => i.html instanceof HTMLElement && i.className === "")).toBe(true);
    expect(icons.every((i) => i.html.querySelector("svg") !== null)).toBe(true);
    // Os dois do mesmo local têm âncoras diferentes e fora do centro; a sozinha fica centrada (30 px).
    expect(icons[0].iconAnchor).not.toEqual(icons[1].iconAnchor);
    expect(icons.slice(0, 2).every((i) => i.iconAnchor[0] !== 14 || i.iconAnchor[1] !== 14)).toBe(true);
    expect(icons[2].iconSize).toEqual([30, 30]);
    expect(icons[2].iconAnchor).toEqual([15, 15]);
    // Só o pontinho do local de verdade é círculo.
    expect(L.circleMarker.mock.calls.map((c) => c[1].radius)).toEqual([3]);
    expect(tooltips.some((t) => t.textContent?.includes("2 vagas no mesmo local"))).toBe(true);
    expect(document.querySelectorAll("img")).toHaveLength(0);
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
  });
});

describe("LeafletMap — mapa v2 (lote de 30/11): reposição e canceladas", () => {
  afterEach(() => {
    delete (window as unknown as { L?: unknown }).L;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    FakeResizeObserver.last = null;
  });

  /** O texto do selo: no SVG é o <text>; o <title> é só rótulo. */
  const marca = (el: HTMLElement) => el.querySelector("text")?.textContent ?? (el.querySelector("svg") ? "" : el.textContent);
  const textos = (L: ReturnType<typeof installFakeLeaflet>["L"]) =>
    L.divIcon.mock.calls.map((c) => marca((c[0] as { html: HTMLElement }).html));

  it("reposição: freelancers numerados na ordem da lista, quem saiu com ×, e a vaga vira a casa", async () => {
    const { L, tooltips } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[vacancy({})]}
        nearby={[
          person({ role: "NEARBY", userId: "a", name: "Carla" }),
          { ...person({ role: "NEARBY", userId: "b", name: PAYLOAD }), relation: "WITHDREW" } as MapPerson,
        ]}
        selectedId="v1"
        fitKey="k"
        numbered
        houseId="v1"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(3));
    // Numerados e ×: pinos redondos de sempre; a vaga vira a casinha (SVG).
    expect(textos(L).slice(0, 2)).toEqual(["1", "×"]);
    const casa = (L.divIcon.mock.calls[2][0] as { html: HTMLElement }).html;
    expect(casa.querySelector("svg")?.getAttribute("aria-label")).toContain("Garçom");
    expect(tooltips.some((t) => t.textContent === "1. Carla, 1,0 km")).toBe(true);
    // Nome do banco continua texto (sem HTML).
    expect(document.querySelectorAll("img")).toHaveLength(0);
  });

  it("vaga cancelada: casinha cinza com × e 'Cancelada' no balão", async () => {
    const { L, tooltips } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[vacancy({ id: "vc", state: "CANCELLED" })]}
        nearby={[]}
        selectedId={null}
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(1));
    expect(textos(L)).toEqual(["×"]);
    const svg = (L.divIcon.mock.calls[0][0] as { html: HTMLElement }).html.querySelector("svg");
    expect(svg?.innerHTML).toContain("#9ca3af");
    expect(tooltips.some((t) => t.textContent?.endsWith("· Cancelada"))).toBe(true);
  });

  it("sem reposição, os freelancers em volta são bonequinhos cinza (18 px), sem círculos", async () => {
    const { L } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[vacancy({})]}
        nearby={[person({ role: "NEARBY", userId: "a" })]}
        selectedId="v1"
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(2));
    expect(L.circleMarker).not.toHaveBeenCalled();
    const nearby = (L.divIcon.mock.calls[0][0] as { html: HTMLElement; iconSize: number[] });
    expect(nearby.iconSize).toEqual([18, 18]);
    expect(nearby.html.innerHTML).toContain("#475569");
  });

  it("titular e suplente: bonequinho na cor do papel com T e R2; linha tracejada mantida", async () => {
    const { L } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[
          vacancy({
            titulars: [person({ role: "TITULAR", userId: "t" })],
            reserves: [person({ role: "RESERVE", userId: "r", position: 2, latitude: -23.02 })],
          }),
        ]}
        nearby={[]}
        selectedId={null}
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(3));
    const html = L.divIcon.mock.calls.map((c) => (c[0] as { html: HTMLElement }).html.innerHTML);
    expect(html.some((h) => h.includes("#0f766e") && h.includes(">T</text>"))).toBe(true);
    expect(html.some((h) => h.includes("#7c3aed") && h.includes(">R2</text>"))).toBe(true);
  });
});

// Lote de 01/12, item 1: em andamento com o turno acabado = mesma cor do "Em andamento" (a legenda
// não ganha cor nova), "!" no pino e "Turno acabou · falta confirmar" no balão.
describe("LeafletMap — turno acabou · falta confirmar", () => {
  afterEach(() => {
    delete (window as unknown as { L?: unknown }).L;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    FakeResizeObserver.last = null;
  });

  const marca = (el: HTMLElement) => el.querySelector("text")?.textContent ?? "";
  const icones = (L: ReturnType<typeof installFakeLeaflet>["L"]) =>
    L.divIcon.mock.calls.map((c) => (c[0] as { html: HTMLElement }).html as HTMLElement);

  it("vaga sozinha: casinha azul com '!' e o texto no balão; a em andamento sem o campo é só a casinha", async () => {
    const { L, tooltips } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[
          vacancy({ id: "acabou", state: "IN_PROGRESS", awaitingConfirmation: true }),
          vacancy({ id: "correndo", state: "IN_PROGRESS", awaitingConfirmation: false, latitude: -23.5, longitude: -46.6 }),
        ]}
        nearby={[]}
        selectedId={null}
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    // A vaga com turno acabado leva o "!"; a outra (em andamento) é só a casinha azul.
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(2));
    const [pino, normal] = icones(L);
    expect(marca(pino)).toBe("!");
    expect(pino.innerHTML).toContain("#2563eb");
    expect(marca(normal)).toBe("");
    expect(tooltips.some((t) => t.textContent === "Garçom · Casa · Turno acabou · falta confirmar")).toBe(true);
    // A outra (turno correndo) é a casinha azul de sempre, sem o texto novo.
    expect(tooltips.some((t) => t.textContent === "Garçom · Casa")).toBe(true);
  });

  it("vagas no mesmo local: o pino deslocado também leva o '!', na mesma cor", async () => {
    const { L } = installFakeLeaflet();
    render(
      <LeafletMap
        vacancies={[
          vacancy({ id: "a", state: "IN_PROGRESS", awaitingConfirmation: true, startTime: "2026-11-28T20:00:00Z" }),
          vacancy({ id: "b", state: "IN_PROGRESS", startTime: "2026-11-28T22:00:00Z" }),
        ]}
        nearby={[]}
        selectedId={null}
        fitKey="k"
        onSelectVacancy={() => {}}
        onSelectPerson={() => {}}
      />,
    );
    await waitFor(() => expect(L.divIcon).toHaveBeenCalledTimes(2));
    const pinos = icones(L);
    expect(pinos.map((p) => marca(p)).sort()).toEqual(["", "!"]);
    expect(pinos.every((p) => p.innerHTML.includes("#2563eb"))).toBe(true);
  });
});

