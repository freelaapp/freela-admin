import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useIsMobile } from "./use-mobile";

function Probe() {
  return <p>{String(useIsMobile())}</p>;
}

function fakeViewport(width: number) {
  const listeners = new Set<() => void>();
  window.innerWidth = width;
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return (next: number) => {
    window.innerWidth = next;
    act(() => listeners.forEach((fn) => fn()));
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.innerWidth = 1024;
});

describe("useIsMobile", () => {
  it("no servidor (primeira pintura) devolve null: ainda não sei", () => {
    expect(renderToString(<Probe />)).toContain("null");
  });

  it("sem matchMedia devolve false", () => {
    render(<Probe />);
    expect(screen.getByText("false")).toBeInTheDocument();
  });

  it("360 é celular, 1280 não; acompanha a virada", () => {
    const resize = fakeViewport(360);
    render(<Probe />);
    expect(screen.getByText("true")).toBeInTheDocument();
    resize(1280);
    expect(screen.getByText("false")).toBeInTheDocument();
  });
});
