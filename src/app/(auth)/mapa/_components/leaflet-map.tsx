"use client";

import { useEffect, useRef, useState } from "react";
import type { MapPerson, MapVacancy } from "@/modules/admin/infrastructure/map-api";
import { ROLE_COLOR, STATE_COLOR, formatKm, personRoleLabel } from "@/modules/admin/application/map-presentation";

/* eslint-disable @typescript-eslint/no-explicit-any */
const LEAFLET_VERSION = "1.9.4";
const CSS_HASH = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
const JS_HASH = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

let loading: Promise<any> | null = null;

/** Leaflet 1.9.4 por CDN (unpkg, com integrity): o admin não tem biblioteca de mapa. */
function loadLeaflet(): Promise<any> {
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

export function LeafletMap({
  vacancies,
  selectedId,
  onSelectVacancy,
  onSelectPerson,
}: {
  vacancies: MapVacancy[];
  selectedId: string | null;
  onSelectVacancy: (id: string) => void;
  onSelectPerson: (person: MapPerson, vacancy: MapVacancy) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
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
        setReady(true);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    const dot = (lat: number, lng: number, color: string, radius: number, tip: string) =>
      L.circleMarker([lat, lng], { radius, color: "#fff", weight: 2, fillColor: color, fillOpacity: 0.95 })
        .bindTooltip(tip)
        .addTo(layer);

    for (const v of vacancies) {
      if (v.latitude === null || v.longitude === null) continue;
      const selected = v.id === selectedId;
      bounds.push([v.latitude, v.longitude]);
      const people = [...v.titulars, ...v.reserves, ...(selected ? v.nearby : [])];
      for (const p of people) {
        if (p.latitude === null || p.longitude === null) continue;
        if (p.role !== "NEARBY") {
          L.polyline([[v.latitude, v.longitude], [p.latitude, p.longitude]], {
            color: ROLE_COLOR[p.role],
            weight: 2,
            dashArray: "4 6",
          }).addTo(layer);
        }
        dot(
          p.latitude,
          p.longitude,
          ROLE_COLOR[p.role],
          p.role === "NEARBY" ? 6 : 9,
          `${p.name ?? "Freelancer"} · ${personRoleLabel(p)} · ${formatKm(p)}`,
        ).on("click", () => onSelectPerson(p, v));
      }
      dot(v.latitude, v.longitude, STATE_COLOR[v.state], selected ? 15 : 12, `${v.title} · ${v.contractorName ?? ""}`).on(
        "click",
        () => onSelectVacancy(v.id),
      );
    }
    if (!selectedId && bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  }, [ready, vacancies, selectedId, onSelectPerson, onSelectVacancy]);

  useEffect(() => {
    const v = vacancies.find((x) => x.id === selectedId);
    if (mapRef.current && v && v.latitude !== null && v.longitude !== null) {
      mapRef.current.setView([v.latitude, v.longitude], 13);
    }
  }, [selectedId, vacancies]);

  if (error) return <div className="flex h-full items-center justify-center p-4 text-sm text-red-600">{error}</div>;
  return <div ref={el} className="h-full w-full" data-testid="leaflet-map" />;
}
