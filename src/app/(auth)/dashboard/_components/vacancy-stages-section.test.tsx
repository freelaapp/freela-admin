import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lote de 01/12, item 1: com a chave `ADMIN_VACANCY_OPS_ENABLED` da API nasce o S6E (turno acabou,
 * presença sem decisão) e o S6 fica com o turno correndo e o turno acabado com a presença já
 * confirmada; a falta confirmada com o serviço aberto sai das duas contas (revisão ADMIN-1, API
 * `b6059ac5`). Cada card diz de onde vem o número. Sem o S6E na resposta, os 7 cards e os textos de
 * sempre.
 */
const state = vi.hoisted(() => ({ stages: {} as Record<string, unknown> }));

vi.mock("@/modules/admin/application/use-admin-dashboard", () => ({
  useVacancyStages: () => state.stages,
}));

import { VacancyStagesSection } from "./vacancy-stages-section";

const etapa = (count: number, vacancies: unknown[] = []) => ({ count, alerts: 0, vacancies, truncated: false });

const base = {
  S1: etapa(9),
  S2: etapa(1),
  S3: etapa(1),
  S4: etapa(1),
  S5: etapa(1),
  S6: etapa(5),
  S7: etapa(4),
};

function comEtapas(stages: Record<string, unknown>) {
  state.stages = {
    data: {
      generatedAt: "2026-12-01T13:00:00.000Z",
      scope: "today",
      dayStart: "2026-12-01T03:00:00.000Z",
      dayEnd: "2026-12-02T03:00:00.000Z",
      stages,
    },
    isLoading: false,
    isError: false,
    error: null,
    isFetching: false,
  };
}

beforeEach(() => comEtapas(base));

describe("Status das vagas: S6 × S6E", () => {
  it("sem S6E (chave desligada): 7 cards e os textos de hoje, sem a linha da conta", () => {
    render(<VacancyStagesSection />);
    expect(screen.queryByRole("button", { name: /S6E/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^S\d/ })).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: /S6\s*Vagas em andamento/ }));
    expect(screen.getByText(/mesmo depois do horário previsto/)).toBeInTheDocument();
    expect(screen.queryByText("Conta:")).toBeNull();
    expect(
      screen.getByText(
        "vagas de Empresa e Casa, situação da vaga, das candidaturas e do serviço agora; vagas de QA (cargo Teste) e contas internas ficam fora.",
      ),
    ).toBeInTheDocument();
  });

  it("com S6E: card novo depois do S6, e o S6 com o novo sentido e a conta", () => {
    comEtapas({
      ...base,
      S6: etapa(3),
      S6E: etapa(2, [
        {
          id: "v-acabou",
          module: "BARS_RESTAURANTS",
          title: "Garçom",
          serviceType: "garcom",
          contractorName: "Bar do Zé",
          city: "Jundiaí",
          startTime: "2026-12-01T13:00:00.000Z",
          endTime: "2026-12-01T18:00:00.000Z",
          stage: "S6E",
          alert: false,
        },
      ]),
    });
    render(<VacancyStagesSection />);
    const cards = screen.getAllByRole("button", { name: /^S\d/ }).map((b) => b.textContent ?? "");
    expect(cards).toHaveLength(8);
    expect(cards[6]).toMatch(/^S6ETurno acabou, falta confirmar2$/);

    fireEvent.click(screen.getByRole("button", { name: /S6\s*Vagas em andamento/ }));
    expect(
      screen.getByText(
        "Serviço iniciado e o turno ainda não acabou, ou o turno acabou com a presença já confirmada e o serviço ainda não foi finalizado.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/mesmo depois do horário previsto/)).toBeNull();
    expect(
      screen.getByText(
        "S6 (3, em andamento) + S6E (2, turno acabou e presença sem decisão) = 5 serviços iniciados e ainda não finalizados: o número que o S6 mostrava antes da separação, sem as faltas confirmadas.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "O serviço é finalizado, o turno acaba com a presença sem decisão (vai para o S6E) ou a falta é confirmada (sai da conta).",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'vagas de Empresa e Casa, situação da vaga, das candidaturas e do serviço agora, e a decisão da presença (a resposta do "Compareceu?" e do suporte); vagas de QA (cargo Teste) e contas internas ficam fora.',
      ),
    ).toBeInTheDocument();
  });

  it("com S6E: a lista do S6E explica o que é, a conta e abre a vaga", () => {
    comEtapas({
      ...base,
      S6: etapa(3),
      S6E: etapa(2, [
        {
          id: "v-acabou",
          module: "BARS_RESTAURANTS",
          title: "Garçom",
          serviceType: "garcom",
          contractorName: "Bar do Zé",
          city: "Jundiaí",
          startTime: "2026-12-01T13:00:00.000Z",
          endTime: "2026-12-01T18:00:00.000Z",
          stage: "S6E",
          alert: false,
        },
      ]),
    });
    render(<VacancyStagesSection />);
    fireEvent.click(screen.getByRole("button", { name: /S6E\s*Turno acabou/ }));
    expect(screen.getByText(/S6E · Turno acabou, falta confirmar \(2\)/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /o turno já acabou .* e a presença ainda não foi decidida \(a empresa não respondeu, ou o caso está com o freelancer ou o suporte\)\.$/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "A presença é decidida (compareceu: volta ao S6 até o serviço ser finalizado; falta confirmada: sai da conta) ou o serviço é finalizado.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/S6 \(3, em andamento\) \+ S6E \(2, turno acabou e presença sem decisão\) = 5/)).toBeInTheDocument();
    expect(screen.getByText(/e a decisão da presença \(a resposta do "Compareceu\?" e do suporte\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir" })).toHaveAttribute("href", "/jobs?vaga=v-acabou");
  });

  it("com S6E: o S1 diz que soma também o S6E e que a falta confirmada com o serviço aberto sai da conta", () => {
    comEtapas({ ...base, S6: etapa(3), S6E: etapa(2) });
    render(<VacancyStagesSection />);
    fireEvent.click(screen.getByRole("button", { name: /S1\s*Total de vagas abertas/ }));
    expect(screen.getByText(/a soma de S2 a S6 e do S6E/)).toBeInTheDocument();
    expect(screen.getByText(/A falta confirmada com o serviço ainda aberto sai da conta\.$/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "É concluída, cancelada, passa do horário de fim sem o serviço começar ou tem a falta confirmada com o serviço ainda aberto.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Conta:")).toBeNull();
    expect(screen.queryByText(/decisão da presença/)).toBeNull();
  });
});
