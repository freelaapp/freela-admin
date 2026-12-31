import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandLogo } from "./brand-logo";

describe("BrandLogo", () => {
  it("no menu preto: logo mostarda, 48 px de altura, com Admin escrito ao lado", () => {
    render(<BrandLogo fundo="escuro" rotulo="Admin" />);
    const img = screen.getByRole("img", { name: "Freela Food" });
    expect(img.getAttribute("src")).toBe("/logo-freela-food-mostarda.png");
    expect(img.getAttribute("height")).toBe("48");
    expect(img.getAttribute("width")).toBe("95");
    expect(screen.getByText("Admin")).toBeTruthy();
  });

  it("nas telas de entrar: logo preto, 64 px, com Consultor", () => {
    render(<BrandLogo fundo="claro" altura={64} rotulo="Consultor" />);
    const img = screen.getByRole("img", { name: "Freela Food" });
    expect(img.getAttribute("src")).toBe("/logo-freela-food-preto.png");
    expect(img.getAttribute("height")).toBe("64");
    expect(img.getAttribute("width")).toBe("126");
    expect(screen.getByText("Consultor")).toBeTruthy();
  });

  it("sem rótulo, só o logo (no menu, o selo do produto já diz ADMIN)", () => {
    const { container } = render(<BrandLogo fundo="escuro" />);
    expect(container.textContent).toBe("");
  });
});
