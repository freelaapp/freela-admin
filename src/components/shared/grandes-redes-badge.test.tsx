import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GrandesRedesBadge } from "./grandes-redes-badge";

describe("GrandesRedesBadge", () => {
  it("mostra o selo com texto quando a empresa é Grandes Redes", () => {
    render(<GrandesRedesBadge isGrandesRedes />);
    expect(screen.getByTestId("selo-grandes-redes")).toHaveTextContent("Grandes Redes");
  });

  it.each([false, null, undefined])("não desenha nada com %s (chave desligada ou outro plano)", (value) => {
    const { container } = render(<GrandesRedesBadge isGrandesRedes={value} />);
    expect(container).toBeEmptyDOMElement();
  });
});
