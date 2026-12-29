import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { VacancyStartLocation } from "@/modules/admin/infrastructure/admin-api";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import { VacancyRoadmap, type RoadmapVacancy } from "./vacancy-roadmap";

// Fluxo v2, fatia F2: na etapa "Serviço em andamento", onde o freelancer estava ao tocar
// "Iniciar serviço". Só com dado: sem o campo (chave desligada, API anterior, Casa) ou com
// `null` (a empresa iniciou), o roadmap fica exatamente como era.

const STARTED = "2026-11-14T21:04:00.000Z"; // 18h04 em Brasília

const vaga = (over: Partial<RoadmapVacancy> = {}): RoadmapVacancy => ({
  status: "CLOSED",
  startTime: "2026-11-14T21:00:00.000Z",
  endTime: "2026-11-15T02:00:00.000Z",
  candidacyCount: 3,
  job: { status: "IN_PROGRESS" },
  createdAt: "2026-11-10T12:00:00.000Z",
  timeline: {
    createdAt: "2026-11-10T12:00:00.000Z",
    firstCandidacyAt: "2026-11-10T13:00:00.000Z",
    hiredAt: "2026-11-11T13:00:00.000Z",
    scheduledAt: "2026-11-11T13:05:00.000Z",
    startedAt: STARTED,
    endedAt: null,
    reviewedAt: null,
    providerConfirmedAt: "2026-11-13T20:00:00.000Z",
  },
  ...over,
});

const inside: VacancyStartLocation = {
  status: "INSIDE",
  distanceMeters: 120,
  accuracyMeters: 12,
  radiusMeters: 200,
};

describe("Roadmap da vaga — local do 'Iniciar serviço' (fatia F2)", () => {
  it("com o local: a frase e a conta na etapa 'Serviço em andamento'", () => {
    render(<VacancyRoadmap vacancy={vaga({ startLocation: inside })} />);
    const block = screen.getByTestId("roadmap-start-location");
    expect(block).toHaveTextContent("Iniciou às 18h04 a 120 m do local");
    expect(block).toHaveTextContent("raio de 200 m; GPS com precisão de 12 m");
    // Dentro da etapa certa.
    expect(block.closest("li")).toHaveTextContent("Serviço em andamento");
  });

  it.each([
    [60, "17h04", "17:04"],
    [0, "18h04", "18:04"],
  ])("fuso %i: a etapa e o início saem na hora da cidade da vaga", (tzShiftMinutes, frase, etapa) => {
    render(<VacancyRoadmap vacancy={vaga({ startLocation: inside, tzShiftMinutes })} />);
    const block = screen.getByTestId("roadmap-start-location");
    expect(block).toHaveTextContent(`Iniciou às ${frase}`);
    expect(block.closest("li")).toHaveTextContent(etapa);
  });

  it("fora do raio e app sem localização", () => {
    const { rerender } = render(
      <VacancyRoadmap
        vacancy={vaga({
          startLocation: { ...inside, status: "OUTSIDE", distanceMeters: 850 },
        })}
      />,
    );
    expect(screen.getByTestId("roadmap-start-location")).toHaveTextContent(
      "Iniciou às 18h04 fora do raio (850 m)",
    );
    rerender(
      <VacancyRoadmap
        vacancy={vaga({
          startLocation: {
            status: "NOT_SENT",
            distanceMeters: null,
            accuracyMeters: null,
            radiusMeters: null,
          },
        })}
      />,
    );
    expect(screen.getByTestId("roadmap-start-location")).toHaveTextContent(
      "Iniciou às 18h04 · app sem localização",
    );
  });

  it("sem dado (campo ausente ou null): nada novo, o mesmo roadmap de antes", () => {
    const absent = render(<VacancyRoadmap vacancy={vaga()} />);
    const before = absent.container.innerHTML;
    expect(screen.queryByTestId("roadmap-start-location")).toBeNull();
    absent.unmount();

    const empty = render(
      <VacancyRoadmap vacancy={vaga({ startLocation: null })} />,
    );
    expect(empty.container.innerHTML).toBe(before);
    expect(screen.queryByText(/Iniciou/)).toBeNull();
  });
});

// A falta confirmada fecha a vaga e grava o serviço como COMPLETED, com hora de início e de fim: o
// roteiro dizia "check-in no local" e "Check-out realizado" de quem não foi.
describe("Roadmap da vaga — falta confirmada", () => {
  const encerrada = (over: Partial<RoadmapVacancy> = {}): RoadmapVacancy =>
    vaga({
      job: { status: "COMPLETED", hasContractorFeedback: true, hasProviderFeedback: true },
      startLocation: inside,
      timeline: {
        ...vaga().timeline,
        endedAt: "2026-11-15T02:10:00.000Z",
        reviewedAt: "2026-11-15T03:00:00.000Z",
      },
      ...over,
    });
  const falta = opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada") });
  const etapas = () => screen.getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent);

  it("para em 'Falta confirmada', sem início, término nem avaliações", () => {
    render(<VacancyRoadmap vacancy={encerrada({ ops: falta })} />);
    expect(etapas()).toEqual([
      "Vaga criada",
      "Candidaturas recebidas",
      "Freelancer contratado",
      "Pagamento confirmado · agendada",
      "Presença confirmada pelo freelancer",
      "Falta confirmada",
    ]);
    const ultima = screen.getAllByRole("listitem").at(-1)!;
    expect(ultima).toHaveTextContent("O freelancer não foi ao serviço (estorno, se houver, na aba Financeiro)");
    expect(screen.queryByText("Estágio atual")).toBeNull();
    expect(screen.queryByTestId("roadmap-start-location")).toBeNull();
    // A hora em que o sistema fechou o serviço não é hora de término.
    expect(screen.queryByText(/23:10/)).toBeNull();
  });

  it("quem faltou sem ter confirmado antes: 'Presença confirmada' não aparece", () => {
    render(
      <VacancyRoadmap
        vacancy={encerrada({ ops: falta, timeline: { ...encerrada().timeline, providerConfirmedAt: null } })}
      />,
    );
    expect(etapas()).toEqual([
      "Vaga criada",
      "Candidaturas recebidas",
      "Freelancer contratado",
      "Pagamento confirmado · agendada",
      "Falta confirmada",
    ]);
  });

  it("vaga cancelada continua terminando em 'Vaga cancelada'", () => {
    render(<VacancyRoadmap vacancy={encerrada({ status: "CANCELLED", ops: falta })} />);
    expect(etapas().at(-1)).toBe("Vaga cancelada");
    expect(screen.queryByText("Falta confirmada")).toBeNull();
  });

  it("sem falta (bloco ausente, nulo, sem presença ou compareceu): o roteiro é o de sempre", () => {
    const base = render(<VacancyRoadmap vacancy={encerrada()} />);
    const antes = base.container.innerHTML;
    expect(etapas()).toEqual([
      "Vaga criada",
      "Candidaturas recebidas",
      "Freelancer contratado",
      "Pagamento confirmado · agendada",
      "Presença confirmada pelo freelancer",
      "Serviço em andamento",
      "Serviço concluído",
      "Avaliações concluídasEstágio atual",
    ]);
    base.unmount();
    for (const ops of [null, opsCom(), opsCom({ presence: presencaCom("ATTENDED", "Concluída · compareceu") })]) {
      const outra = render(<VacancyRoadmap vacancy={encerrada({ ops })} />);
      expect(outra.container.innerHTML).toBe(antes);
      outra.unmount();
    }
  });
});
