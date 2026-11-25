import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FinishDialog } from "./finish-dialog";
import { finishSummary } from "../_lib/attendance";

/** Risco trabalhista F4 (5, A10): o diálogo de encerrar a chamada. */

describe("FinishDialog (A10)", () => {
  it("sai 'Por enquanto ninguém perde vagas.', com a trava ligada ou não", () => {
    for (const gateWired of [false, true]) {
      const { unmount } = render(
        <FinishDialog
          summary="Encerrar chamada de segunda, 16/11, 9h: 1 participou, 1 não participou."
          reopenMinutes={10}
          gateWired={gateWired}
          pending={false}
          onConfirm={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      expect(screen.queryByText(/Por enquanto ninguém perde vagas/)).not.toBeInTheDocument();
      expect(screen.getByText(/Dá para reabrir a chamada por 10 minutos\./)).toBeInTheDocument();
      expect(document.body.textContent ?? "").not.toMatch(/reprovad|aprovad|aula/i);
      unmount();
    }
  });

  it("o resumo com a orientação de uso não fala de 'não liberado' (só 2 resultados)", () => {
    const marks = {
      a: { result: "APPROVED" as const, notes: "" },
      b: { result: "NO_SHOW" as const, notes: "" },
    };
    expect(finishSummary("2026-11-16T12:00:00.000Z", marks, { withReject: false })).toBe(
      "Encerrar chamada de segunda, 16/11, 9h: 1 participou, 1 não participou.",
    );
  });
});
