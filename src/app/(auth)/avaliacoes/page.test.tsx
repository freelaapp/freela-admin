import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/application/use-admin-feedbacks", () => ({
  useAdminFeedbacks: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock("@/modules/admin/application/use-casa-admin-feedbacks", () => ({
  useCasaAdminFeedbacks: () => ({ data: [], isLoading: false, isError: false }),
}));

import AvaliacoesPage from "./page";

describe("/avaliacoes: a moderação de mentira saiu (fatia 1c)", () => {
  it("não tem a aba, nem nome inventado, e a lista continua", () => {
    render(<AvaliacoesPage />);

    expect(screen.queryByRole("button", { name: /Aguardando Moderação/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Avaliações" })).not.toBeInTheDocument();
    expect(screen.queryByText("Carlos Silva")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Avaliações" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Módulo" })).toBeInTheDocument();
  });
});
