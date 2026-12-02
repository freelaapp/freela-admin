import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  VacancyBoard,
  agruparPorDia,
  faixaDeDias,
  rotuloDoDia,
  separarPendentesAntigas,
  type BoardVacancy,
} from "./vacancy-board";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import type { VacancyOps } from "@/modules/admin/infrastructure/vacancy-ops-api";

/**
 * "Pendentes de dias anteriores" (pedido do dono, 02/12/2026): com a chave `ADMIN_VACANCY_OPS_ENABLED`
 * ligada, ~17 vagas de 02/11 a 27/11 apareceram no meio das de hoje em "Turno acabou · falta
 * confirmar", e o gerente cancelou uma achando que era lixo. Elas vão para um bloco próprio, fechado
 * por padrão, com a data de cada uma; as colunas ficam só com as de hoje.
 */

vi.mock("@/modules/admin/infrastructure/support-checklist-api", () => ({
  getSupportChecklist: vi.fn(async () => []),
  tickSupportAction: vi.fn(),
  untickSupportAction: vi.fn(),
  tickSupportActions: vi.fn(),
  sendSupportAction: vi.fn(),
}));

const H = 3_600_000;
/** 02/12/2026 12:00 em Brasília (15:00 UTC), longe da virada do dia nos dois fusos. */
const AGORA = Date.parse("2026-12-02T15:00:00.000Z");

function vaga(
  id: string,
  over: {
    bucket?: BoardVacancy["bucket"];
    date?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    jobStatus?: string;
    ops?: Partial<VacancyOps> | null;
    cargo?: string;
    valorCents?: number;
  } = {},
): BoardVacancy {
  const startTime = over.startTime === undefined ? "2026-12-02T21:00:00.000Z" : over.startTime;
  const endTime =
    over.endTime === undefined
      ? startTime
        ? new Date(Date.parse(startTime) + 5 * H).toISOString()
        : null
      : over.endTime;
  const date = over.date === undefined ? (startTime ?? "").slice(0, 10) : over.date;
  const [ano, mes, dia] = (date ?? "").split("-");
  return {
    id,
    bucket: over.bucket ?? "awaitingAttendance",
    empresa: "Coco Bambu",
    cargo: over.cargo ?? "Garçom",
    cidade: "Campinas",
    candidatos: 1,
    valor: "R$ 180,00",
    valorCents: over.valorCents ?? 18_000,
    residuoCents: 3_600,
    // Como a página formata (`formatVacancyDate`): o dia do serviço no cartão.
    data: date ? `${dia}/${mes}/${ano}` : "—",
    turno: "18:00 - 23:00",
    freelancer: "Ana Souza",
    raw: {
      id,
      status: "CLOSED",
      date,
      startTime,
      endTime,
      createdAt: "2026-11-20T12:00:00.000Z",
      providerName: "Ana Souza",
      job: { id: `job-${id}`, status: over.jobStatus ?? "IN_PROGRESS" },
      paymentStatus: "PAID",
      ...(over.ops === null ? {} : { ops: opsCom(over.ops ?? {}) }),
    } as unknown as BoardVacancy["raw"],
  };
}

const ids = (lista: BoardVacancy[]) => lista.map((v) => v.id);

describe("separarPendentesAntigas (regra do bloco)", () => {
  it("vaga de ontem em 'Turno acabou' vai para o bloco; a de hoje fica na coluna", () => {
    const ontem = vaga("ontem", { startTime: "2026-12-01T21:00:00.000Z" });
    const hoje = vaga("hoje", { startTime: "2026-12-02T12:00:00.000Z", endTime: "2026-12-02T14:00:00.000Z" });
    const r = separarPendentesAntigas([ontem, hoje], AGORA, true);
    expect(ids(r.antigas)).toEqual(["ontem"]);
    expect(ids(r.deHoje)).toEqual(["hoje"]);
  });

  it("vale para toda etapa que pede ação, não para 'Concluída' nem cancelada", () => {
    const etapas: BoardVacancy["bucket"][] = [
      "open",
      "awaitingSelection",
      "awaitingPayment",
      "confirmed",
      "inProgress",
      "awaitingAttendance",
      "completedAwaitingReview",
    ];
    const pedemAcao = etapas.map((bucket) => vaga(bucket, { bucket, startTime: "2026-11-27T21:00:00.000Z" }));
    const concluida = vaga("concluida", { bucket: "completedReviewed", startTime: "2026-11-27T21:00:00.000Z" });
    const cancelada = vaga("cancelada", { bucket: "cancelled", startTime: "2026-11-27T21:00:00.000Z" });
    const r = separarPendentesAntigas([...pedemAcao, concluida, cancelada], AGORA, true);
    expect(ids(r.antigas)).toEqual(etapas);
    expect(ids(r.deHoje)).toEqual(["concluida", "cancelada"]);
  });

  it("sem o bloco operacional (chave desligada) nada muda: tudo fica nas colunas", () => {
    const vagas = [vaga("velha", { bucket: "inProgress", startTime: "2026-11-20T21:00:00.000Z", ops: null })];
    const r = separarPendentesAntigas(vagas, AGORA, false);
    expect(r.antigas).toEqual([]);
    expect(r.deHoje).toBe(vagas);
  });

  it("o dia mais antigo primeiro; no mesmo dia, pelo início do turno", () => {
    const r = separarPendentesAntigas(
      [
        vaga("27-noite", { startTime: "2026-11-27T23:00:00.000Z" }),
        vaga("02-11", { startTime: "2026-11-02T21:00:00.000Z" }),
        vaga("27-tarde", { startTime: "2026-11-27T17:00:00.000Z" }),
      ],
      AGORA,
      true,
    );
    expect(ids(r.antigas)).toEqual(["02-11", "27-tarde", "27-noite"]);
  });

  it("vaga sem data legível fica na coluna (não esconde o caso estranho)", () => {
    const r = separarPendentesAntigas([vaga("sem-data", { date: null, startTime: null })], AGORA, true);
    expect(ids(r.deHoje)).toEqual(["sem-data"]);
  });

  // O turno das 22h às 4h é do dia anterior pela data de início, mas à 1h ainda está correndo.
  it("turno que vira o dia fica na coluna enquanto corre e vai para o bloco quando acaba", () => {
    // 01/12 22h → 02/12 4h em Brasília (01:00Z → 07:00Z de 02/12).
    const noite = vaga("noite", {
      bucket: "inProgress",
      date: "2026-12-01",
      startTime: "2026-12-02T01:00:00.000Z",
      endTime: "2026-12-02T07:00:00.000Z",
    });
    const uma = Date.parse("2026-12-02T04:00:00.000Z"); // 02/12 1h em Brasília
    expect(ids(separarPendentesAntigas([noite], uma, true).deHoje)).toEqual(["noite"]);
    const seis = Date.parse("2026-12-02T09:00:00.000Z"); // 02/12 6h em Brasília
    expect(ids(separarPendentesAntigas([noite], seis, true).antigas)).toEqual(["noite"]);
  });

  describe("virada do dia em Brasília", () => {
    // 02/12 02:00 UTC = 01/12 23:00 em Brasília: "hoje" ainda é 01/12.
    const DUAS_UTC = Date.parse("2026-12-02T02:00:00.000Z");

    it("às 02h UTC a vaga de 01/12 ainda é de hoje (fica na coluna)", () => {
      const v = vaga("01-12", { date: "2026-12-01", startTime: "2026-12-01T12:00:00.000Z" });
      expect(ids(separarPendentesAntigas([v], DUAS_UTC, true).deHoje)).toEqual(["01-12"]);
    });

    it("sem a data pura, o dia sai do início do turno lido em Brasília, não em UTC", () => {
      // Início 02/12 00:30 UTC = 01/12 21:30 em Brasília → é de 01/12, "hoje" às 02h UTC.
      const v = vaga("noite-01", {
        date: null,
        startTime: "2026-12-02T00:30:00.000Z",
        endTime: "2026-12-02T01:30:00.000Z",
      });
      expect(ids(separarPendentesAntigas([v], DUAS_UTC, true).deHoje)).toEqual(["noite-01"]);
    });

    it("a vaga de 30/11 já é de dia anterior às 02h UTC", () => {
      const v = vaga("30-11", { startTime: "2026-11-30T21:00:00.000Z" });
      expect(ids(separarPendentesAntigas([v], DUAS_UTC, true).antigas)).toEqual(["30-11"]);
    });

    it("passada a meia-noite de Brasília (03:30 UTC), a vaga de 01/12 vai para o bloco", () => {
      const v = vaga("01-12", { date: "2026-12-01", startTime: "2026-12-01T12:00:00.000Z" });
      const meiaNoiteEMeia = Date.parse("2026-12-02T03:30:00.000Z");
      expect(ids(separarPendentesAntigas([v], meiaNoiteEMeia, true).antigas)).toEqual(["01-12"]);
    });
  });
});

describe("agrupamento e rótulos do bloco", () => {
  it("agrupa por dia na ordem recebida e escreve o dia com a semana e há quantos dias", () => {
    const { antigas } = separarPendentesAntigas(
      [
        vaga("a", { startTime: "2026-12-01T21:00:00.000Z" }),
        vaga("b", { startTime: "2026-11-27T21:00:00.000Z" }),
        vaga("c", { startTime: "2026-11-27T22:00:00.000Z" }),
      ],
      AGORA,
      true,
    );
    const grupos = agruparPorDia(antigas);
    expect(grupos.map((g) => [g.dia, ids(g.vagas)])).toEqual([
      ["2026-11-27", ["b", "c"]],
      ["2026-12-01", ["a"]],
    ]);
    expect(rotuloDoDia("2026-11-27", AGORA)).toBe("27/11 · sexta-feira · há 5 dias");
    expect(rotuloDoDia("2026-12-01", AGORA)).toBe("01/12 · terça-feira · ontem");
    expect(faixaDeDias(grupos)).toBe("de 27/11 a 01/12");
    expect(faixaDeDias([{ dia: "2026-11-27" }])).toBe("de 27/11");
  });
});

function renderBoard(vagas: BoardVacancy[], areaDeTrabalho = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyBoard
        vacancies={vagas}
        isFetching={false}
        onSelect={() => {}}
        areaDeTrabalho={areaDeTrabalho}
        quemTicou="Rebeca"
      />
    </QueryClientProvider>,
  );
}

const turnoAcabou = (shiftEndedAt: string) => ({
  presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar", {
    shiftEndedAt,
  }),
});

describe("bloco 'Pendentes de dias anteriores' no painel", () => {
  beforeEach(() => {
    // Só o relógio: o "hoje" do painel fica fixo em 02/12 12h (Brasília), a qualquer hora que rode.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const ontem = () =>
    vaga("vaga-ontem-0001", {
      cargo: "Barman antigo",
      startTime: "2026-12-01T21:00:00.000Z",
      ops: turnoAcabou("2026-12-02T02:00:00.000Z"),
      valorCents: 50_000,
    });
  const deHoje = () =>
    vaga("vaga-hoje-0002", {
      cargo: "Garçom de hoje",
      startTime: "2026-12-02T09:00:00.000Z",
      endTime: "2026-12-02T14:00:00.000Z",
      ops: turnoAcabou("2026-12-02T14:00:00.000Z"),
    });

  it("a de ontem sai da coluna 'Turno acabou' e a de hoje fica; os contadores contam só as de hoje", () => {
    renderBoard([ontem(), deHoje()]);
    const coluna = screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" });
    expect(within(coluna).getByText("Garçom de hoje")).toBeInTheDocument();
    expect(within(coluna).queryByText("Barman antigo")).toBeNull();
    // Cabeçalho do painel e potencial do dia: só a de hoje (R$ 180, não R$ 680).
    expect(screen.getByText(/1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    expect(screen.getByText("Potencial do dia").nextSibling).toHaveTextContent("R$ 180");
    // O N do bloco conta as antigas.
    expect(screen.getByRole("region", { name: "Pendentes de dias anteriores: 1" })).toBeInTheDocument();
  });

  it("fechado por padrão; abre no clique com o aviso, o link e a data do serviço; fecha de novo", () => {
    renderBoard([ontem(), deHoje()]);
    const botao = screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(botao).toHaveTextContent("1 vaga(s) de 01/12");
    expect(screen.queryByText("Barman antigo")).toBeNull();

    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(bloco).toHaveTextContent(
      "Serviços de dias anteriores que ainda esperam a decisão da presença. Decida em Verificação de serviços. Não cancele: cancelar devolve o dinheiro à empresa, e o freelancer que foi fica sem receber.",
    );
    expect(within(bloco).getByRole("link", { name: "Verificação de serviços" })).toHaveAttribute(
      "href",
      "/verificacao-servicos",
    );
    expect(within(bloco).getByText("Barman antigo")).toBeInTheDocument();
    expect(within(bloco).getByText("01/12 · terça-feira · ontem · 1 vaga(s)")).toBeInTheDocument();
    expect(within(bloco).getByText("Etapa: Turno acabou · falta confirmar")).toBeInTheDocument();
    // O mesmo cartão das colunas, com a data e o turno do serviço.
    expect(within(bloco).getByText("01/12/2026 · 18:00 - 23:00")).toBeInTheDocument();

    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Barman antigo")).toBeNull();
  });

  it("vaga de ontem trazida pela regra 4 (serviço não iniciado, presença sem decisão) também vai para o bloco", () => {
    const trazida = vaga("vaga-trazida-03", {
      bucket: "confirmed",
      jobStatus: "SCHEDULED",
      cargo: "Cozinheiro antigo",
      startTime: "2026-12-01T12:00:00.000Z",
      ops: { presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar") },
    });
    renderBoard([trazida, deHoje()], true);
    expect(screen.getByRole("region", { name: "Freela confirmado: 0" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pendentes de dias anteriores: 1" })).toBeInTheDocument();
    // O aviso das "trazidas" no rodapé não repete o que já está no bloco.
    expect(screen.queryByTestId("trazidas")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ }));
    expect(within(screen.getByTestId("pendentes-antigos")).getByText("Cozinheiro antigo")).toBeInTheDocument();
  });

  it("a busca vale também para o bloco", () => {
    renderBoard([ontem(), deHoje()]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no painel" }), {
      target: { value: "garçom" },
    });
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    expect(screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" })).toBeInTheDocument();
  });

  it("sem dia anterior pendente, o bloco não aparece", () => {
    renderBoard([deHoje()]);
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
  });

  it("sem o bloco operacional (chave desligada), o painel fica como era: a vaga antiga segue em 'Em andamento'", () => {
    const velha = vaga("vaga-velha-0004", {
      bucket: "inProgress",
      cargo: "Barman antigo",
      startTime: "2026-11-27T21:00:00.000Z",
      ops: null,
      valorCents: 50_000,
    });
    renderBoard([velha]);
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    expect(screen.queryByRole("region", { name: /Turno acabou/ })).toBeNull();
    const coluna = screen.getByRole("region", { name: "Em andamento: 1" });
    expect(within(coluna).getByText("Barman antigo")).toBeInTheDocument();
    expect(screen.getByText(/1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    expect(screen.getByText("Potencial do dia").nextSibling).toHaveTextContent("R$ 500");
  });
});
