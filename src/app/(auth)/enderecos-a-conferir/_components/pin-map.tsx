"use client";

import { useEffect, useRef, useState } from "react";
import { loadLeaflet } from "@/app/(auth)/mapa/_components/leaflet-map";
import type { LatLng } from "@/modules/admin/application/address-review-presentation";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * O pino arrastável: nó DOM com estilo inline (nunca string HTML — o Leaflet gravaria `innerHTML`,
 * o mesmo cuidado do mapa do Admin) e `className: ""` para tirar a caixa branca do divIcon.
 */
function pinIcon(L: any): any {
  const pin = document.createElement("div");
  Object.assign(pin.style, {
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    background: "#eca826",
    border: "3px solid #fff",
    boxSizing: "border-box",
    boxShadow: "0 0 0 2px #1d1d1b, 0 2px 6px rgba(15, 23, 42, 0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  });
  const dot = document.createElement("div");
  Object.assign(dot.style, { width: "6px", height: "6px", borderRadius: "50%", background: "#1d1d1b" });
  pin.appendChild(dot);
  return L.divIcon({ className: "", html: pin, iconSize: [28, 28], iconAnchor: [14, 14] });
}

function textTip(text: string): HTMLElement {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}

/**
 * Mapa do "Fixar no mapa" (lote de 01/12, item 7): o Leaflet do mapa do Admin, com UM pino que se
 * arrasta (ou vai para onde se toca no mapa) e, quando existe, o local de hoje em cinza. Quem manda
 * no local é o pai (`point`); o mapa só avisa os movimentos por `onMove`.
 */
export function PinMap({
  start,
  zoom,
  point,
  oldPoint,
  onMove,
}: {
  /** Centro inicial do mapa. */
  start: LatLng;
  /** Zoom inicial. */
  zoom: number;
  /** Onde o pino está agora (muda também quando a pessoa cola a latitude e a longitude). */
  point: LatLng;
  /** O local de hoje (cinza, parado); nulo quando a empresa não tem local. */
  oldPoint: LatLng | null;
  onMove: (p: LatLng) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  // Os valores do primeiro desenho; os seguintes chegam pelo efeito de `point`.
  const initialRef = useRef({ start, zoom, oldPoint });
  // O pino de agora (colado antes de o mapa terminar de carregar já nasce no lugar certo).
  const pointRef = useRef(point);
  pointRef.current = point;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let resize: ResizeObserver | null = null;
    let settle: ReturnType<typeof setTimeout> | null = null;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !el.current || mapRef.current) return;
        const init = initialRef.current;
        const map = L.map(el.current).setView(
          [init.start.latitude, init.start.longitude],
          init.zoom,
        );
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);
        if (init.oldPoint) {
          L.circleMarker([init.oldPoint.latitude, init.oldPoint.longitude], {
            radius: 7,
            color: "#fff",
            weight: 2,
            fillColor: "#737373",
            fillOpacity: 0.9,
          })
            .addTo(map)
            .bindTooltip(textTip("Local de hoje"));
        }
        const marker = L.marker([pointRef.current.latitude, pointRef.current.longitude], {
          draggable: true,
          autoPan: true,
          icon: pinIcon(L),
          title: "Local novo da empresa (arraste)",
        }).addTo(map);
        marker.on("dragend", () => {
          const ll = marker.getLatLng();
          onMoveRef.current({ latitude: ll.lat, longitude: ll.lng });
        });
        // Tocar no mapa leva o pino até lá (no celular é mais fácil que arrastar).
        map.on("click", (e: any) => {
          marker.setLatLng(e.latlng);
          onMoveRef.current({ latitude: e.latlng.lat, longitude: e.latlng.lng });
        });
        mapRef.current = map;
        markerRef.current = marker;
        // Dentro do diálogo o quadro só tem o tamanho final depois do primeiro desenho.
        settle = setTimeout(() => mapRef.current?.invalidateSize(), 0);
        if (typeof ResizeObserver !== "undefined") {
          resize = new ResizeObserver(() => mapRef.current?.invalidateSize());
          resize.observe(el.current);
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (settle) clearTimeout(settle);
      resize?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // O pino veio de fora (latitude e longitude coladas): move o pino e centraliza.
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    const ll = marker.getLatLng();
    if (ll && ll.lat === point.latitude && ll.lng === point.longitude) return;
    marker.setLatLng([point.latitude, point.longitude]);
    mapRef.current?.setView([point.latitude, point.longitude], Math.max(mapRef.current?.getZoom?.() ?? 16, 16));
  }, [point.latitude, point.longitude]);

  return (
    <div className="relative isolate z-0 h-56 w-full overflow-hidden rounded-md border border-[#e5e5e5] sm:h-72">
      <div ref={el} className="h-full w-full" data-testid="pin-map" />
      {error && (
        <p role="alert" className="absolute inset-x-2 top-2 rounded bg-white/95 p-2 text-xs text-red-700">
          {error} Cole a latitude e a longitude abaixo para fixar sem o mapa.
        </p>
      )}
    </div>
  );
}
