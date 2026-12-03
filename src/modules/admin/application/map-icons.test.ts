import { describe, expect, it } from "vitest";
import { NEARBY_ICON_COLOR, esc, houseIconFor, houseIconSvg, personBadge, personIconFor, personIconSvg } from "./map-icons";
import { ROLE_COLOR, STATE_COLOR } from "./map-presentation";

describe("map-icons", () => {
  it("casinha: cor da situação, borda branca, tamanho e rótulo acessível", () => {
    const svg = houseIconFor("CONFIRMED", "Garçom · Casa");
    expect(svg).toContain(`fill="${STATE_COLOR.CONFIRMED}"`);
    expect(svg).toContain('stroke="#fff"');
    expect(svg).toContain('width="30" height="30"');
    expect(svg).toContain('aria-label="Garçom · Casa"');
    expect(svg).toContain("<title>Garçom · Casa</title>");
  });

  it("casinha: selo opcional do canto (\"!\" e \"×\")", () => {
    expect(houseIconSvg({ color: "#2563eb", label: "x", badge: "!" })).toContain(">!</text>");
    expect(houseIconSvg({ color: "#2563eb", label: "x" })).not.toContain("<text");
  });

  it("etiqueta: T do titular, R1/R2 do suplente, R sem ordem, nada em volta", () => {
    expect(personBadge({ role: "TITULAR", position: null })).toBe("T");
    expect(personBadge({ role: "RESERVE", position: 1 })).toBe("R1");
    expect(personBadge({ role: "RESERVE", position: 2 })).toBe("R2");
    expect(personBadge({ role: "RESERVE", position: null })).toBe("R");
    expect(personBadge({ role: "NEARBY", position: null })).toBeNull();
  });

  it("bonequinho do titular e do suplente: cor do papel, 26 px e etiqueta", () => {
    const t = personIconFor({ role: "TITULAR", position: null }, "Ana · Titular");
    expect(t).toContain(`fill="${ROLE_COLOR.TITULAR}"`);
    expect(t).toContain('height="26"');
    expect(t).toContain(">T</text>");
    const r = personIconFor({ role: "RESERVE", position: 2 }, "Bia · Suplente 2");
    expect(r).toContain(`fill="${ROLE_COLOR.RESERVE}"`);
    expect(r).toContain(">R2</text>");
  });

  it("freelancer em volta: menor (18 px), cinza-escuro, sem etiqueta", () => {
    const n = personIconFor({ role: "NEARBY", position: null }, "Carla");
    expect(n).toContain(`fill="${NEARBY_ICON_COLOR}"`);
    expect(n).toContain('height="18"');
    expect(n).not.toContain("<text");
    expect(ROLE_COLOR.NEARBY).toBe(NEARBY_ICON_COLOR);
  });

  it("texto do banco é escapado e cor estranha cai no cinza", () => {
    const svg = personIconSvg({ color: 'red" onload="x', label: '<img src=x onerror="1">' });
    expect(svg).not.toContain("<img");
    expect(svg).toContain("&lt;img");
    expect(svg).not.toContain('onload="x');
    expect(esc(`a&b"c'd`)).toBe("a&amp;b&quot;c&#39;d");
  });
});
