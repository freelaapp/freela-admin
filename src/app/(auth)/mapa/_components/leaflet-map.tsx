"use client";

import { useEffect, useRef, useState } from "react";
import type { MapPerson, MapVacancy } from "@/modules/admin/infrastructure/map-api";
import {
  AWAITING_CONFIRMATION_LABEL,
  AWAITING_CONFIRMATION_MARK,
  ROLE_COLOR,
  formatKm,
  isAwaitingConfirmation,
  personRoleLabel,
  stackOffsets,
} from "@/modules/admin/application/map-presentation";
import { houseIconFor, personIconFor } from "@/modules/admin/application/map-icons";

/* eslint-disable @typescript-eslint/no-explicit-any */
const LEAFLET_VERSION = "1.9.4";
const CSS_HASH = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
const JS_HASH = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

let loading: Promise<any> | null = null;

/**
 * Leaflet 1.9.4 por CDN (unpkg, com integrity): o admin não tem biblioteca de mapa. Exportado para
 * o "Fixar no mapa" (Endereços a conferir) usar o mesmo carregamento.
 */
export function loadLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;
    css.integrity = CSS_HASH;
    css.crossOrigin = "";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
    js.integrity = JS_HASH;
    js.crossOrigin = "";
    js.onload = () => resolve(w.L);
    js.onerror = () => {
      loading = null;
      reject(new Error("Não foi possível carregar o mapa."));
    };
    document.body.appendChild(js);
  });
  return loading;
}

/**
 * Tooltip como NÓ DOM com `textContent`. O Leaflet grava `innerHTML` quando recebe string, e
 * título da vaga, nome da empresa e nome do freelancer vêm do banco (cadastro livre): string
 * aqui seria XSS armazenado no painel, com o token do admin no localStorage.
 */
function textTip(text: string): HTMLElement {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}

/**
 * Ícone SVG (casinha ou bonequinho) num `divIcon`. O SVG vem das funções puras de `map-icons`
 * (só cores das constantes e rótulos curtos, tudo escapado); o rótulo com nome do banco entra
 * escapado em atributo, nunca como HTML solto. `dx`/`dy` deslocam o pino em pixels (vagas no mesmo
 * local); a âncora puxada ao contrário é que desloca. `className: ""` tira a caixa branca do divIcon.
 */
function svgIcon(L: any, svg: string, width: number, height: number, dx = 0, dy = 0): any {
  const box = document.createElement("div");
  box.innerHTML = svg;
  box.style.lineHeight = "0";
  return L.divIcon({
    className: "",
    html: box,
    iconSize: [width, height],
    iconAnchor: [width / 2 - dx, height / 2 - dy],
  });
}

/**
 * Pino com um texto curto dentro (número da lista na reposição, "×" da cancelada, "⌂" da empresa).
 * Mesmo cuidado do `stackedPinIcon`: nó DOM com `textContent`, nunca string HTML.
 */
function labelPinIcon(L: any, text: string, color: string, diameter: number): any {
  const pin = document.createElement("div");
  pin.textContent = text;
  Object.assign(pin.style, {
    width: `${diameter}px`,
    height: `${diameter}px`,
    borderRadius: "50%",
    background: color,
    color: "#fff",
    border: "2px solid #fff",
    boxSizing: "border-box",
    boxShadow: "0 0 0 1px rgba(15, 23, 42, 0.35)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: `${Math.round(diameter * 0.5)}px`,
    fontWeight: "700",
    lineHeight: "1",
  });
  return L.divIcon({ className: "", html: pin, iconSize: [diameter, diameter], iconAnchor: [diameter / 2, diameter / 2] });
}

/** Saiu desta vaga (desistiu, saiu ou recusado): pino cinza com "×" na reposição. */
const GONE = new Set(["WITHDREW", "REMOVED", "REJECTED"]);

export function LeafletMap({
  vacancies,
  nearby,
  selectedId,
  fitKey,
  onSelectVacancy,
  onSelectPerson,
  numbered = false,
  houseId = null,
}: {
  vacancies: MapVacancy[];
  /** Freelancers em volta da vaga selecionada (carregados à parte, sob demanda). */
  nearby: MapPerson[];
  selectedId: string | null;
  /**
   * Quando muda, o mapa volta a enquadrar todas as vagas (assim que houver pinos e nenhuma vaga
   * escolhida): novo dia, nova cidade, "Ver todas". A recarga de 60 s NÃO muda a chave — o mapa
   * fica onde a pessoa deixou, sem pular sozinho.
   */
  fitKey: string;
  onSelectVacancy: (id: string) => void;
  onSelectPerson: (person: MapPerson, vacancy: MapVacancy) => void;
  /** Modo reposição (mapa v2): os freelancers em volta numerados na ordem da lista. */
  numbered?: boolean;
  /** Modo reposição: a vaga escolhida vira um pino de casa (a empresa). */
  houseId?: string | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  // Enquadrar todos os pinos está pendente (primeira carga ou `fitKey` novo).
  const pendingFitRef = useRef(true);
  // Vaga em que o mapa já centralizou: a recarga traz uma lista nova, mas não centraliza de novo.
  const centeredRef = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let resize: ResizeObserver | null = null;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !el.current || mapRef.current) return;
        const map = L.map(el.current).setView([-23.0, -46.9], 10);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);
        layerRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        // O Leaflet mede o quadro uma vez só, ao nascer. Quando o quadro muda de tamanho (tela
        // girada, janela redimensionada, a lista do lado aparecendo), sem isto sobravam faixas
        // cinzas e o mapa aparecia só em parte.
        if (typeof ResizeObserver !== "undefined") {
          resize = new ResizeObserver(() => mapRef.current?.invalidateSize());
          resize.observe(el.current);
        }
        setReady(true);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      resize?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Antes do desenho e do enquadramento: a chave nova marca o enquadramento como pendente.
  useEffect(() => {
    pendingFitRef.current = true;
  }, [fitKey]);

  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    // Casinha da vaga (30 px; 36 quando escolhida) e bonequinho da pessoa (26 / 18 px em volta).
    const house = (v: MapVacancy, label: string, size: number, badge?: string, dx = 0, dy = 0) =>
      L.marker([v.latitude, v.longitude], {
        icon: svgIcon(L, houseIconFor(v.state, label, { size, badge }), size, size, dx, dy),
        keyboard: false,
      })
        .bindTooltip(textTip(label))
        .addTo(layer);

    // Vagas no mesmo local: cada uma ganha um deslocamento, para nenhuma ficar escondida.
    const stacks = stackOffsets(vacancies);
    const stackCenters = new Set<string>();

    for (const v of vacancies) {
      if (v.latitude === null || v.longitude === null) continue;
      const selected = v.id === selectedId;
      const people = [...v.titulars, ...v.reserves, ...(selected && !numbered ? nearby : [])];
      if (selected && numbered) {
        nearby.forEach((p, i) => {
          if (p.latitude === null || p.longitude === null) return;
          const gone = GONE.has(String((p as { relation?: string | null }).relation ?? ""));
          L.marker([p.latitude, p.longitude], {
            icon: labelPinIcon(L, gone ? "×" : String(i + 1), gone ? "#9ca3af" : "#475569", 24),
          })
            .bindTooltip(textTip(`${i + 1}. ${p.name ?? "Freelancer"}, ${formatKm(p)}`))
            .on("click", () => onSelectPerson(p, v))
            .addTo(layer);
        });
      }
      for (const p of people) {
        if (p.latitude === null || p.longitude === null) continue;
        if (p.role !== "NEARBY") {
          L.polyline([[v.latitude, v.longitude], [p.latitude, p.longitude]], {
            color: ROLE_COLOR[p.role],
            weight: 2,
            dashArray: "4 6",
          }).addTo(layer);
        }
        const personTip = `${p.name ?? "Freelancer"} · ${personRoleLabel(p)} · ${formatKm(p)}`;
        const w = p.role === "NEARBY" ? 18 : 34;
        const h = p.role === "NEARBY" ? 18 : 26;
        L.marker([p.latitude, p.longitude], {
          icon: svgIcon(L, personIconFor(p, personTip), w, h),
          keyboard: false,
          // Titular/suplente por cima de quem está em volta.
          zIndexOffset: p.role === "NEARBY" ? 0 : 200,
        })
          .bindTooltip(textTip(personTip))
          .on("click", () => onSelectPerson(p, v))
          .addTo(layer);
      }
      // Lote de 01/12, item 1: em andamento com o turno acabado = mesma cor, "!" no pino e o texto
      // no balão (só quando a API manda o campo).
      const turnoAcabou = isAwaitingConfirmation(v);
      const tip = `${v.title} · ${v.contractorName ?? ""}${turnoAcabou ? ` · ${AWAITING_CONFIRMATION_LABEL}` : ""}`;
      const stack = stacks.get(v.id);
      // Mapa v2: a cancelada é um pino cinza com "×" (abre só os detalhes, pela lista).
      if (v.state === "CANCELLED") {
        house(v, `${tip} · Cancelada`, 24, "×");
        continue;
      }
      // Modo reposição: a vaga é a casa (a empresa), na cor da situação.
      if (houseId && v.id === houseId) {
        house(v, tip, 36).on("click", () => onSelectVacancy(v.id));
        continue;
      }
      if (!stack) {
        house(v, tip, selected ? 36 : 30, turnoAcabou ? AWAITING_CONFIRMATION_MARK : undefined).on("click", () =>
          onSelectVacancy(v.id),
        );
        continue;
      }
      // Um pontinho escuro marca o local de verdade; os pinos das vagas ficam em volta dele.
      const centerKey = `${v.latitude.toFixed(5)},${v.longitude.toFixed(5)}`;
      if (!stackCenters.has(centerKey)) {
        stackCenters.add(centerKey);
        L.circleMarker([v.latitude, v.longitude], {
          radius: 3,
          color: "#0F172A",
          weight: 1,
          fillColor: "#0F172A",
          fillOpacity: 1,
          interactive: false,
        }).addTo(layer);
      }
      const stackTip = `${tip} · ${stack.count} vagas no mesmo local`;
      house(v, stackTip, selected ? 34 : 28, turnoAcabou ? AWAITING_CONFIRMATION_MARK : undefined, stack.dx, stack.dy).on(
        "click",
        () => onSelectVacancy(v.id),
      );
    }
  }, [ready, vacancies, nearby, selectedId, onSelectPerson, onSelectVacancy, numbered, houseId]);

  // Enquadra todas as vagas quando está pendente, há pinos e nenhuma vaga escolhida. Fora disso
  // (a recarga de 60 s) o mapa não se mexe sozinho.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !pendingFitRef.current || selectedId) return;
    const bounds: [number, number][] = vacancies
      .filter((v) => v.latitude !== null && v.longitude !== null)
      .map((v) => [v.latitude as number, v.longitude as number]);
    if (!bounds.length) return;
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    pendingFitRef.current = false;
  }, [ready, fitKey, selectedId, vacancies]);

  // Centraliza na vaga escolhida UMA vez por escolha (a recarga de 60 s não puxa o mapa de volta).
  useEffect(() => {
    if (!selectedId) {
      centeredRef.current = null;
      return;
    }
    const map = mapRef.current;
    if (!ready || !map || centeredRef.current === selectedId) return;
    const v = vacancies.find((x) => x.id === selectedId);
    if (v && v.latitude !== null && v.longitude !== null) {
      map.setView([v.latitude, v.longitude], 13);
      centeredRef.current = selectedId;
    }
  }, [ready, selectedId, vacancies]);

  if (error) return <div className="flex h-full items-center justify-center p-4 text-sm text-red-600">{error}</div>;
  // `isolate`: os z-index do Leaflet (400 a 1000) ficam presos aqui dentro e não passam por cima de
  // diálogos (`z-[60]`) nem da gaveta do menu no celular.
  return <div ref={el} className="relative isolate z-0 h-full w-full" data-testid="leaflet-map" />;
}
