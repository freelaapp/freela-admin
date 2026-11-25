import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecordOnlyBadge } from "./record-only-badge";

describe("RecordOnlyBadge (A2)", () => {
  it("com recordOnly: o selo cinza 'Só registro, sem pontos'", () => {
    render(<RecordOnlyBadge recordOnly />);
    expect(screen.getByText("Só registro, sem pontos")).toBeInTheDocument();
  });

  it("sem recordOnly (chave desligada ou ocorrência com pontos): nada", () => {
    const { container } = render(<RecordOnlyBadge recordOnly={false} />);
    expect(container).toBeEmptyDOMElement();
    const { container: c2 } = render(<RecordOnlyBadge />);
    expect(c2).toBeEmptyDOMElement();
  });
});
