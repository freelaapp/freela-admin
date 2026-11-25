import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OrientationEnrollee } from "@/modules/admin/infrastructure/orientation-api";
import { AttendanceHelp, AttendanceRow, keysHint } from "./attendance-row";

/** Risco trabalhista F4 (5, A10): a linha da chamada nos dois modos. */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const enrollee = {
  enrollmentId: "en-1",
  providerGlobalId: "pg-1",
  name: "Ana",
  phone: null,
  city: "Campinas",
  uf: "SP",
  roles: ["Garçom"],
  previousNoShows: 0,
  firstJoinClickAt: null,
  status: "BOOKED",
} as unknown as OrientationEnrollee;

function renderRow(results?: Array<"APPROVED" | "NO_SHOW" | "REJECTED">, mark?: { result: "APPROVED" | "NO_SHOW" | "REJECTED"; notes: string }) {
  const onMark = vi.fn();
  const view = render(
    <ul>
      <AttendanceRow
        enrollee={enrollee}
        mark={mark}
        vacancies={[]}
        canOpenVacancy={false}
        disabled={false}
        onMark={onMark}
        onNotes={vi.fn()}
        onKey={vi.fn()}
        registerRow={vi.fn()}
        registerNotes={vi.fn()}
        results={results}
      />
    </ul>,
  );
  return { onMark, unmount: view.unmount };
}

describe("AttendanceRow (A10)", () => {
  it("com attendanceResults de 2: só Participou e Não participou, teclas P e N", () => {
    const { onMark } = renderRow(["APPROVED", "NO_SHOW"]);
    const group = screen.getByRole("group", { name: "Resultado de Ana" });
    const buttons = within(group).getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(["Participou", "Não participou"]);
    expect(screen.getByRole("listitem")).toHaveAttribute(
      "aria-label",
      "Ana. Teclas: P, participou; N, não participou.",
    );
    fireEvent.click(within(group).getByRole("button", { name: "Não participou" }));
    expect(onMark).toHaveBeenCalledWith("en-1", "NO_SHOW");
  });

  it("sem a chave: os 3 de hoje com rótulos neutros", () => {
    renderRow();
    const group = screen.getByRole("group", { name: "Resultado de Ana" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Participou",
      "Não participou",
      "Não liberar",
    ]);
  });

  it("nenhum texto 'Reprovado' (nem 'aprovado' ou 'aula') nos dois modos", () => {
    const first = renderRow(["APPROVED", "NO_SHOW"], { result: "APPROVED", notes: "" });
    expect(document.body.textContent ?? "").not.toMatch(/reprovad|aprovad|aula/i);
    first.unmount();
    renderRow(undefined, { result: "REJECTED", notes: "" });
    expect(document.body.textContent ?? "").not.toMatch(/reprovad|aprovad|aula/i);
    expect(screen.getByText("Anotação (obrigatória para não liberar)")).toBeInTheDocument();
  });

  it("a dica das teclas com os 3 resultados", () => {
    expect(keysHint(["APPROVED", "NO_SHOW", "REJECTED"])).toBe(
      "Teclas: P, participou; N, não participou; L, não liberar.",
    );
  });

  it("a ajuda fixa com o link Suspensões", () => {
    render(<AttendanceHelp />);
    expect(screen.getByTestId("attendance-help")).toHaveTextContent(
      "Aqui só se registra presença. Problema de conduta vai para Suspensões, com motivo.",
    );
    expect(screen.getByRole("link", { name: "Suspensões" })).toHaveAttribute("href", "/suspensoes");
  });
});
