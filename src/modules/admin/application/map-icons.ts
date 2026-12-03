import type { MapPerson, MapVacancyState } from "../infrastructure/map-api";
import { STATE_COLOR, ROLE_COLOR } from "./map-presentation";

/**
 * Ícones do mapa em SVG inline (casinha da vaga, bonequinho de titular/suplente/freelancer em volta).
 * Funções puras: devolvem uma string SVG. Só entram aqui cores das constantes, números e rótulos
 * curtos ("T", "R1", "!", "×"); mesmo assim tudo que vira texto/atributo passa por `esc`.
 */

const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const FALLBACK_COLOR = "#64748b";

/** Cinza-escuro (slate-600) dos freelancers em volta: contraste bom sobre o mapa claro. */
export const NEARBY_ICON_COLOR = "#475569";

/** Escapa texto para dentro de SVG/atributo. */
export function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(color: string): string {
  return SAFE_COLOR.test(color) ? color : FALLBACK_COLOR;
}

const SHADOW = "filter:drop-shadow(0 1px 2px rgba(15,23,42,0.45));display:block;overflow:visible";

/** Selo redondo no canto (o "!" do turno acabado, o "×" da cancelada). */
function cornerBadge(text: string, color: string, cx: number, cy: number): string {
  return (
    `<circle cx="${cx}" cy="${cy}" r="6" fill="${color}" stroke="#fff" stroke-width="1.5"/>` +
    `<text x="${cx}" y="${cy + 3.4}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">${esc(text)}</text>`
  );
}

export interface HouseIconOptions {
  /** Cor da situação da vaga (`STATE_COLOR`). */
  color: string;
  /** Lado em pixels (padrão 30). */
  size?: number;
  /** Texto curto no selo do canto: "!" (turno acabou) ou "×" (cancelada). */
  badge?: string;
  /** Texto para leitor de tela e balão nativo. */
  label: string;
}

/** Casinha (a vaga/empresa) preenchida na cor da situação, borda branca e sombra leve. */
export function houseIconSvg({ color, size = 30, badge, label }: HouseIconOptions): string {
  const c = safeColor(color);
  const name = esc(label);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" role="img" aria-label="${name}" style="${SHADOW}">` +
    `<title>${name}</title>` +
    `<path d="M12 2.2 1.8 11.2h2.9V21.5h5.4v-6h3.8v6h5.4V11.2h2.9Z" fill="${c}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke"/>` +
    (badge ? cornerBadge(badge, c, 19, 5) : "") +
    `</svg>`
  );
}

/** Etiqueta do bonequinho: "T" do titular, "R1"/"R2" do suplente ("R" sem a ordem); sem etiqueta em volta. */
export function personBadge(p: Pick<MapPerson, "role" | "position">): string | null {
  if (p.role === "TITULAR") return "T";
  if (p.role === "RESERVE") return p.position ? `R${p.position}` : "R";
  return null;
}

export interface PersonIconOptions {
  color: string;
  /** Altura em pixels (titular/suplente ~26, em volta ~18). */
  size?: number;
  /** Etiqueta pequena ("T", "R1"). */
  badge?: string | null;
  label: string;
}

/** Bonequinho (cabeça + tronco) na cor do papel, borda branca, com etiqueta opcional ao lado. */
export function personIconSvg({ color, size = 26, badge, label }: PersonIconOptions): string {
  const c = safeColor(color);
  const name = esc(label);
  const width = badge ? Math.round(size * 1.3) : size;
  const vbW = badge ? 32 : 24;
  const pillW = badge ? Math.max(14, 7 + badge.length * 6) : 0;
  const pill = badge
    ? `<rect x="${vbW - pillW}" y="14" width="${pillW}" height="11" rx="5.5" fill="#fff" stroke="${c}" stroke-width="1.2"/>` +
      `<text x="${vbW - pillW / 2}" y="22.4" text-anchor="middle" font-size="8.5" font-weight="700" fill="${c}" font-family="system-ui,sans-serif">${esc(badge)}</text>`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} 24" width="${width}" height="${size}" role="img" aria-label="${name}" style="${SHADOW}">` +
    `<title>${name}</title>` +
    `<g fill="${c}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke">` +
    `<circle cx="12" cy="6.5" r="4.6"/>` +
    `<path d="M3 22.5c0-5.6 3.6-9 9-9s9 3.4 9 9Z"/>` +
    `</g>` +
    pill +
    `</svg>`
  );
}

/** Bonequinho de uma pessoa do mapa, já com cor e etiqueta do papel. */
export function personIconFor(p: Pick<MapPerson, "role" | "position">, label: string): string {
  if (p.role === "NEARBY") {
    return personIconSvg({ color: NEARBY_ICON_COLOR, size: 18, label });
  }
  return personIconSvg({ color: ROLE_COLOR[p.role], size: 26, badge: personBadge(p), label });
}

/** Casinha de uma vaga na cor da situação. */
export function houseIconFor(state: MapVacancyState, label: string, opts: { size?: number; badge?: string } = {}): string {
  return houseIconSvg({ color: STATE_COLOR[state], label, ...opts });
}
