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
  const map = { setView: () => map, fitBounds: () => map, remove: () => {} };
  (window as unknown as { L: unknown }).L = {
    map: vi.fn(() => map),
    tileLayer: () => chain(),
    layerGroup: () => chain(),
    circleMarker: () => chain(),
    polyline: () => chain(),
  };
  return { tooltips, map };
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
      <LeafletMap vacancies={[]} nearby={[]} selectedId={null} onSelectVacancy={() => {}} onSelectPerson={() => {}} />,
    );
    await waitFor(() => expect(getByTestId("leaflet-map")).toBeInTheDocument());
    expect(getByTestId("leaflet-map").className).toMatch(/\bisolate\b/);
  });
});
