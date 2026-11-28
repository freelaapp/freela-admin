import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ReserveAutoSwapNotice } from "./reserve-auto-swap-notice";

describe("ReserveAutoSwapNotice (Admin)", () => {
  it("texto em terceira pessoa, sem o complemento quando o OK da empresa está desligado", () => {
    render(<ReserveAutoSwapNotice />);
    expect(screen.getByRole("note", { name: "Troca automática entre os suplentes" })).toBeInTheDocument();
    expect(screen.getByText(/em nome da empresa, o suporte registra que a empresa aprova estes profissionais/)).toBeInTheDocument();
    expect(screen.queryByText(/OK da empresa/)).not.toBeInTheDocument();
  });

  it("com o OK da empresa ativo: o complemento aparece; nunca a palavra escala", () => {
    const { container } = render(<ReserveAutoSwapNotice approvalActive />);
    expect(screen.getByText("Se a lista acabar, o Freela só confirma outra pessoa com o OK da empresa.")).toBeInTheDocument();
    expect(container.textContent?.toLowerCase()).not.toContain("escala");
  });
});
