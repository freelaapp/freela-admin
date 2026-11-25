import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ records: false }));
vi.mock("@/modules/admin/application/use-records-access", () => ({ useRecordsAccess: () => access.records }));

import { FichaLink } from "./ficha-link";

/**
 * Risco trabalhista F4 (A4): a entrada da ficha. É o mesmo componente no cabeçalho do modal "Detalhes
 * da Vaga" (`jobs/page.tsx`, variante "button"), no histórico do freelancer e em "Ações da vaga"
 * (variante "link").
 */
describe("FichaLink (A4)", () => {
  beforeEach(() => {
    access.records = false;
  });

  it("sem RECORDS: nem o botão nem o link aparecem", () => {
    const { container } = render(
      <>
        <FichaLink vacancyId="vac-1" variant="button" />
        <FichaLink vacancyId="vac-1" />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("com RECORDS: 'Ficha da contratação' no cabeçalho do modal abre /ficha/:id numa aba nova", () => {
    access.records = true;
    render(<FichaLink vacancyId="vac-1" variant="button" />);
    const link = screen.getByRole("link", { name: /Ficha da contratação/ });
    expect(link).toHaveAttribute("href", "/ficha/vac-1");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("com RECORDS: o link 'Ficha' das listas", () => {
    access.records = true;
    render(<FichaLink vacancyId="vac-1" />);
    expect(screen.getByRole("link", { name: "Ficha" })).toHaveAttribute("href", "/ficha/vac-1");
  });

  it("sem vaga: nada", () => {
    access.records = true;
    const { container } = render(<FichaLink vacancyId={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
