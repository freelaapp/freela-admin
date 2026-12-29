import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { VacancyBoard, type BoardVacancy } from "./vacancy-board";
import { resolveVacancyBucket, textoSemPendente } from "./vacancy-bucket";
import { opsCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";

// Cartão ddc518f7, item 3: a coluna "Aberta · sem candidato" mostrava "2 candidatos" em vaga cujos
// candidatos tinham saído.

const amanha = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(20, 0, 0, 0);
  return d.toISOString();
};

function vaga(candidatos: number, raw: Partial<BoardVacancy["raw"]> = {}): BoardVacancy {
  const startTime = amanha();
  const completo = {
    id: "vaga-0001-aaaa",
    status: "OPEN",
    date: startTime.slice(0, 10),
    startTime,
    endTime: startTime,
    createdAt: new Date().toISOString(),
    candidacyCount: candidatos,
    ...raw,
  } as BoardVacancy["raw"];
  return {
    id: completo.id,
    bucket: resolveVacancyBucket(completo, new Date()),
    empresa: "Coco Bambu",
    cargo: "Garçom",
    cidade: "Campinas",
    candidatos,
    valor: "R$ 180,00",
    valorCents: 18_000,
    residuoCents: 3_600,
    data: "29/11",
    turno: "20:00 - 23:00",
    freelancer: null,
    raw: completo,
  };
}

function quadro(v: BoardVacancy) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VacancyBoard vacancies={[v]} isFetching={false} onSelect={() => {}} />
    </QueryClientProvider>,
  );
}

describe("quadro: candidaturas que não estão mais pendentes", () => {
  it.each([
    [1, "1 desistiu ou foi recusado"],
    [2, "2 desistiram ou foram recusados"],
  ])("API sem `ops`, com o campo novo (%d): vai para 'sem candidato' e diz o que houve", (n, texto) => {
    const v = vaga(n, { pendingCandidacyCount: 0 });
    expect(v.bucket).toBe("open");
    quadro(v);
    expect(screen.getByText(texto)).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ candidatos?$/)).not.toBeInTheDocument();
  });

  it("com `ops`, o mesmo", () => {
    quadro(vaga(2, { ops: opsCom({ pendingCandidacyCount: 0 }) }));
    expect(screen.getByText("2 desistiram ou foram recusados")).toBeInTheDocument();
  });

  it("com pendente, ou sem o campo (API anterior): como era", () => {
    expect(vaga(2, { pendingCandidacyCount: 1 }).bucket).toBe("awaitingSelection");
    quadro(vaga(2));
    expect(screen.getByText("2 candidatos")).toBeInTheDocument();
  });

  it("vaga que não está aberta não ganha o texto", () => {
    expect(textoSemPendente({ status: "CLOSED", candidacyCount: 3, pendingCandidacyCount: 0 })).toBeNull();
    expect(textoSemPendente({ status: "OPEN", candidacyCount: 0, pendingCandidacyCount: 0 })).toBeNull();
  });
});
