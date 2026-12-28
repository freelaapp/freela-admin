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
  tirarForaDaJanela,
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
    /** `null` aqui = campo AUSENTE (chave desligada); para o `ops: null` explícito, use `opsForaDaJanela`. */
    ops?: Partial<VacancyOps> | null;
    /** A API manda `ops: null` explícito na vaga que começou há mais de 30 dias (ADMIN_OPS_WINDOW_DAYS). */
    opsForaDaJanela?: boolean;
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
      ...(over.opsForaDaJanela ? { ops: null } : over.ops === null ? {} : { ops: opsCom(over.ops ?? {}) }),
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

  // O critério é o dia, não a etapa: a "Concluída" de dia anterior só chega ao painel trazida pela
  // regra 4 (ex.: "Pagamento falhou") e também sai da coluna de hoje.
  it("vale para toda etapa que vira coluna, inclusive 'Concluída'; cancelada e perdida ficam de fora", () => {
    const etapas: BoardVacancy["bucket"][] = [
      "open",
      "awaitingSelection",
      "awaitingPayment",
      "confirmed",
      "inProgress",
      "awaitingAttendance",
      "completedAwaitingReview",
      "completedReviewed",
    ];
    const comColuna = etapas.map((bucket) => vaga(bucket, { bucket, startTime: "2026-11-27T21:00:00.000Z" }));
    const cancelada = vaga("cancelada", { bucket: "cancelled", startTime: "2026-11-27T21:00:00.000Z" });
    const perdida = vaga("perdida", { bucket: "lost", startTime: "2026-11-27T21:00:00.000Z" });
    const r = separarPendentesAntigas([...comColuna, cancelada, perdida], AGORA, true);
    expect(ids(r.antigas)).toEqual(etapas);
    expect(ids(r.deHoje)).toEqual(["cancelada", "perdida"]);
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

  // O turno das 22h às 4h é do dia anterior pela data de início, mas acaba hoje: à 1h ainda está
  // correndo e, de manhã, é ele que espera a empresa dizer se o freelancer foi. A régua é o dia em
  // que o turno ACABA: fica na coluna de hoje o dia inteiro e vai para o bloco na virada seguinte.
  it("turno que vira o dia é de hoje no dia em que acaba: na coluna o dia inteiro, no bloco na virada seguinte", () => {
    // 01/12 22h → 02/12 4h em Brasília (01:00Z → 07:00Z de 02/12).
    const turno = { date: "2026-12-01", startTime: "2026-12-02T01:00:00.000Z", endTime: "2026-12-02T07:00:00.000Z" };
    const correndo = vaga("noite", { ...turno, bucket: "inProgress" });
    const acabou = vaga("noite", { ...turno, bucket: "awaitingAttendance" });
    const uma = Date.parse("2026-12-02T04:00:00.000Z"); // 02/12 1h em Brasília
    expect(ids(separarPendentesAntigas([correndo], uma, true).deHoje)).toEqual(["noite"]);
    const quatroEUm = Date.parse("2026-12-02T07:01:00.000Z"); // 02/12 4h01: o turno acabou
    expect(ids(separarPendentesAntigas([acabou], quatroEUm, true).deHoje)).toEqual(["noite"]);
    const seis = Date.parse("2026-12-02T09:00:00.000Z"); // 02/12 6h
    expect(ids(separarPendentesAntigas([acabou], seis, true).deHoje)).toEqual(["noite"]);
    const quaseMeiaNoite = Date.parse("2026-12-03T02:59:00.000Z"); // 02/12 23h59
    expect(ids(separarPendentesAntigas([acabou], quaseMeiaNoite, true).deHoje)).toEqual(["noite"]);
    const meiaNoiteEMeia = Date.parse("2026-12-03T03:30:00.000Z"); // 03/12 0h30
    expect(ids(separarPendentesAntigas([acabou], meiaNoiteEMeia, true).antigas)).toEqual(["noite"]);
  });

  it("turno das 18h à 00h é do dia em que começou: vai para o bloco à meia-noite", () => {
    // 01/12 18h → 02/12 0h em Brasília (21:00Z de 01/12 → 03:00Z de 02/12).
    const v = vaga("ate-meia-noite", {
      date: "2026-12-01",
      startTime: "2026-12-01T21:00:00.000Z",
      endTime: "2026-12-02T03:00:00.000Z",
    });
    const onzeEMeia = Date.parse("2026-12-02T02:30:00.000Z"); // 01/12 23h30: ainda é hoje
    expect(ids(separarPendentesAntigas([v], onzeEMeia, true).deHoje)).toEqual(["ate-meia-noite"]);
    const meiaNoiteEMeia = Date.parse("2026-12-02T03:30:00.000Z"); // 02/12 0h30
    expect(ids(separarPendentesAntigas([v], meiaNoiteEMeia, true).antigas)).toEqual(["ate-meia-noite"]);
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

describe("tirarForaDaJanela (vaga de mais de 30 dias some, 02/12)", () => {
  const dentro = vaga("dentro", { ops: {} });
  const fora = vaga("fora", { opsForaDaJanela: true });
  const semCampo = vaga("sem-campo", { ops: null });

  it("com a chave ligada, tira só a de `ops: null` explícito", () => {
    expect(fora.raw.ops).toBeNull();
    expect("ops" in semCampo.raw).toBe(false);
    expect(ids(tirarForaDaJanela([dentro, fora, semCampo], true))).toEqual(["dentro", "sem-campo"]);
  });

  it("sem o bloco operacional, devolve a lista como veio", () => {
    const vagas = [fora, semCampo];
    expect(tirarForaDaJanela(vagas, false)).toBe(vagas);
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

function renderBoard(
  vagas: BoardVacancy[],
  areaDeTrabalho = false,
  financeiro = false,
  diaEscolhido: string | null = null,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyBoard
        vacancies={vagas}
        isFetching={false}
        onSelect={() => {}}
        areaDeTrabalho={areaDeTrabalho}
        quemTicou="Rebeca"
        financeiro={financeiro}
        diaEscolhido={diaEscolhido}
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
    expect(botao).toHaveTextContent(
      "1 vaga(s) de 01/12 · 1 com a presença sem decisão · fora das colunas e do potencial do dia",
    );
    expect(screen.queryByText("Barman antigo")).toBeNull();

    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(bloco).toHaveTextContent(
      "Vagas de dias anteriores que ainda têm algo pendente. A etapa de cada uma está em cima do cartão. Presença sem decisão: 1 vaga(s) — decida em Verificação de serviços. Não cancele: cancelar devolve o dinheiro à empresa, e o freelancer que foi fica sem receber.",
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

  it("a busca que não casa com nenhuma vaga antiga esconde o bloco", () => {
    renderBoard([ontem(), deHoje()]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no painel" }), {
      target: { value: "garçom" },
    });
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    expect(screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" })).toBeInTheDocument();
  });

  // Com o bloco fechado, quem procura a vaga antiga pelo nome veria as colunas vazias e concluiria
  // que ela sumiu do painel.
  it("a busca que acha uma vaga antiga abre o bloco e mostra a vaga; o 'Fechar' continua fechando", () => {
    renderBoard([ontem(), deHoje()]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no painel" }), {
      target: { value: "barman" },
    });
    const botao = screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByTestId("pendentes-antigos")).getByText("Barman antigo")).toBeInTheDocument();
    // As colunas de hoje ficam sem nada: a de hoje não casa com a busca.
    expect(screen.getByRole("region", { name: "Turno acabou · falta confirmar: 0" })).toBeInTheDocument();
    expect(screen.getByText(/0 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();

    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Barman antigo")).toBeNull();
  });

  // Revisão do 02/12 (2ª rodada): a abertura pela busca não fica gravada. Gravada, a primeira letra de
  // quase qualquer busca (cargo, empresa, cidade, id) abria o bloco e ele ficava aberto, com todas as
  // antigas à mostra, depois de limpar a busca.
  it("a busca abre o bloco só enquanto casa com uma vaga antiga: letra a letra e depois limpa, ele volta fechado", () => {
    renderBoard([ontem(), deHoje()]);
    const busca = screen.getByRole("searchbox", { name: "Buscar no painel" });
    const botao = () => screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    // "g" casa com "Barman antiGo": enquanto a busca casa, o bloco fica aberto.
    fireEvent.change(busca, { target: { value: "g" } });
    expect(botao()).toHaveAttribute("aria-expanded", "true");
    for (const texto of ["ga", "gar", "garç", "garço", "garçom"]) {
      fireEvent.change(busca, { target: { value: texto } });
    }
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    fireEvent.change(busca, { target: { value: "" } });
    expect(botao()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Barman antigo")).toBeNull();
  });

  it("uma letra que casa com a empresa ou a cidade abre o bloco, e limpar a busca o fecha", () => {
    renderBoard([ontem(), deHoje()]);
    const busca = screen.getByRole("searchbox", { name: "Buscar no painel" });
    const botao = () => screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    fireEvent.change(busca, { target: { value: "c" } });
    expect(botao()).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(busca, { target: { value: "" } });
    expect(botao()).toHaveAttribute("aria-expanded", "false");
  });

  it("o 'Fechar' clicado durante a busca vale até a busca ser limpa; a busca seguinte abre de novo", () => {
    renderBoard([ontem(), deHoje()]);
    const busca = screen.getByRole("searchbox", { name: "Buscar no painel" });
    const botao = () => screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    fireEvent.change(busca, { target: { value: "barman" } });
    expect(botao()).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(botao());
    expect(botao()).toHaveAttribute("aria-expanded", "false");
    // Mais uma tecla na mesma busca: continua fechado.
    fireEvent.change(busca, { target: { value: "barman a" } });
    expect(botao()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Barman antigo")).toBeNull();
    // Limpa e busca de novo: abre.
    fireEvent.change(busca, { target: { value: "" } });
    expect(botao()).toHaveAttribute("aria-expanded", "false");
    fireEvent.change(busca, { target: { value: "barman" } });
    expect(botao()).toHaveAttribute("aria-expanded", "true");
  });

  it("aberto no clique, continua aberto depois de uma busca que é limpa", () => {
    renderBoard([ontem(), deHoje()]);
    const busca = screen.getByRole("searchbox", { name: "Buscar no painel" });
    const botao = () => screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    fireEvent.click(botao());
    expect(botao()).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(busca, { target: { value: "garçom" } });
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    fireEvent.change(busca, { target: { value: "" } });
    expect(botao()).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByTestId("pendentes-antigos")).getByText("Barman antigo")).toBeInTheDocument();
  });

  // A API manda `ops: null` EXPLÍCITO na vaga que começou há mais de 30 dias. Com serviço aberto, o
  // `filtrarAtivas` a mantinha (serviço aberto nunca sai) e ela ia para o bloco como "Em andamento".
  // Decisão do dono (02/12): "vagas antigonas pode fazer sumir" — some do painel e de todos os números.
  it("serviço aberto de mais de 30 dias (ops: null) some: fora das colunas, do bloco, da busca e dos números", () => {
    const velha = vaga("vaga-outubro-0009", {
      bucket: "inProgress",
      cargo: "Cumim de outubro",
      startTime: "2026-10-28T21:00:00.000Z",
      opsForaDaJanela: true,
      valorCents: 50_000,
    });
    expect(velha.raw.ops).toBeNull();
    renderBoard([velha, deHoje()], true);
    expect(screen.getByRole("region", { name: "Em andamento: 0" })).toBeInTheDocument();
    expect(screen.getByText(/1 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
    expect(screen.getByText("Potencial do dia").nextSibling).toHaveTextContent("R$ 180");
    expect(screen.getByText("Resíduo do dia (nossa margem)").nextSibling).toHaveTextContent("R$ 36");
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    // Nem no rodapé das "encerradas fora do painel": ela não é encerrada, sumiu.
    expect(screen.queryByText(/fora do painel/)).toBeNull();
    // Nem no banner, nem em lugar nenhum da tela.
    expect(screen.queryByText(/Cumim de outubro/)).toBeNull();
    // A busca pelo cargo não a traz de volta.
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no painel" }), {
      target: { value: "cumim" },
    });
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    expect(screen.queryByText(/Cumim de outubro/)).toBeNull();
    expect(screen.getByText(/0 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
  });

  // Revisão de 02/12: lista só com vagas antigas (todas `ops: null`, ex.: filtro de consultor). A chave
  // está ligada (o campo veio), então a esquecida some mesmo sem nenhuma vaga com ops preenchido.
  it("lista só com vagas de mais de 30 dias: a de serviço aberto some do mesmo jeito", () => {
    const velha = vaga("vaga-outubro-0011", {
      bucket: "inProgress",
      cargo: "Cumim de outubro",
      startTime: "2026-10-28T21:00:00.000Z",
      opsForaDaJanela: true,
    });
    renderBoard([velha], true);
    expect(screen.queryByText(/Cumim de outubro/)).toBeNull();
    expect(screen.getByText(/0 vaga\(s\) ativa\(s\)/)).toBeInTheDocument();
  });

  // Revisão de 02/12: a concluída de mais de 30 dias (`ops: null`) continua no rodapé das
  // "encerradas fora do painel", igual à chave desligada. Só a de serviço aberto que sumiu sai da conta.
  it("concluída de mais de 30 dias continua contando no rodapé das encerradas", () => {
    const concluida = vaga("vaga-outubro-0012", {
      bucket: "completedReviewed",
      cargo: "Barman de outubro",
      startTime: "2026-10-20T21:00:00.000Z",
      opsForaDaJanela: true,
    });
    const aberta = vaga("vaga-outubro-0013", {
      bucket: "inProgress",
      cargo: "Cumim de outubro",
      startTime: "2026-10-28T21:00:00.000Z",
      opsForaDaJanela: true,
    });
    renderBoard([concluida, aberta, deHoje()], true);
    expect(screen.getByText(/1 vaga\(s\) já encerrada\(s\) fora do painel/)).toBeInTheDocument();
  });

  // 28/12: a página deixou de baixar o histórico. O rodapé soma as que a API contou fora do recorte,
  // para o número continuar o mesmo de quando tudo vinha na lista.
  it("soma no rodapé as antigas que a página nem baixou", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VacancyBoard vacancies={[deHoje()]} isFetching={false} onSelect={() => {}} foraDaLista={40} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/40 vaga\(s\) já encerrada\(s\) fora do painel/)).toHaveTextContent(
      'use a tabela com o período "Todo o histórico"',
    );
  });

  // Vagas Casa usa o mesmo quadro e baixa tudo: lá não existe a escolha de período.
  it("sem recorte na página, o rodapé não fala em período", () => {
    renderBoard([vaga("vaga-antiga-1", { bucket: "completedReviewed", startTime: "2026-10-20T21:00:00.000Z" })]);
    expect(screen.getByText(/1 vaga\(s\) já encerrada\(s\) fora do painel/)).not.toHaveTextContent("período");
  });

  it("busca do painel sem resultado diz que só procurou no painel", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VacancyBoard vacancies={[deHoje()]} isFetching={false} onSelect={() => {}} foraDaLista={0} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText(/procura em todo o histórico/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "empresa que não está aqui" } });
    expect(screen.getByText(/Nenhuma vaga do painel com esse texto/)).toBeInTheDocument();
  });

  // Com outra vaga antiga de verdade no bloco: o N e a faixa de dias contam só ela.
  it("a de mais de 30 dias some também do N do bloco e da faixa de dias", () => {
    const velha = vaga("vaga-outubro-0010", {
      bucket: "inProgress",
      cargo: "Cumim de outubro",
      startTime: "2026-10-28T21:00:00.000Z",
      opsForaDaJanela: true,
    });
    renderBoard([velha, ontem(), deHoje()], true);
    const botao = screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    expect(botao).toHaveTextContent("1 vaga(s) de 01/12 · 1 com a presença sem decisão");
    fireEvent.click(botao);
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(within(bloco).getByText("Barman antigo")).toBeInTheDocument();
    expect(within(bloco).queryByText("Cumim de outubro")).toBeNull();
  });

  // Revisão do 02/12 (P2): o turno das 22h às 4h acabou hoje; de manhã é ele que a coluna mostra.
  it("o turno da noite que acabou hoje fica na coluna 'Turno acabou' de manhã, e não no bloco", () => {
    const noite = vaga("vaga-noite-0005", {
      cargo: "Barman da noite",
      date: "2026-12-01",
      startTime: "2026-12-02T01:00:00.000Z",
      endTime: "2026-12-02T07:00:00.000Z",
      ops: turnoAcabou("2026-12-02T07:00:00.000Z"),
    });
    renderBoard([noite]);
    const coluna = screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" });
    expect(within(coluna).getByText("Barman da noite")).toBeInTheDocument();
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
  });

  // Revisão do 02/12 (P3): a trazida por falta de avaliação não espera a presença e não está na
  // Verificação de serviços — o bloco não pode mandar o gerente para lá.
  const semAvaliacao = () =>
    vaga("vaga-avaliacao-06", {
      bucket: "completedAwaitingReview",
      jobStatus: "COMPLETED",
      cargo: "Cumim sem avaliação",
      startTime: "2026-11-30T21:00:00.000Z",
      ops: {
        presence: presencaCom("ATTENDED", "Concluída · compareceu"),
        feedback: { contractor: false, provider: true },
      },
    });

  it("trazida por falta de avaliação vai para o bloco sem o texto e o link da presença", () => {
    renderBoard([semAvaliacao(), deHoje()], true);
    expect(screen.getByRole("region", { name: "Concluída · falta avaliação: 0" })).toBeInTheDocument();
    const botao = screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ });
    expect(botao).toHaveTextContent("1 vaga(s) de 30/11 · fora das colunas e do potencial do dia");
    expect(botao).not.toHaveTextContent("presença sem decisão");

    fireEvent.click(botao);
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(bloco).toHaveTextContent(
      "Vagas de dias anteriores que ainda têm algo pendente. A etapa de cada uma está em cima do cartão. Não cancele:",
    );
    expect(bloco).not.toHaveTextContent("Presença sem decisão");
    expect(within(bloco).queryByRole("link", { name: "Verificação de serviços" })).toBeNull();
    expect(within(bloco).getByText("Etapa: Concluída · falta avaliação")).toBeInTheDocument();
    expect(within(bloco).getByText("Cumim sem avaliação")).toBeInTheDocument();
  });

  it("com presença sem decisão e avaliação pendente juntas, o link aparece e o número conta só a presença", () => {
    renderBoard([semAvaliacao(), ontem(), deHoje()], true);
    const botao = screen.getByRole("button", { name: /Pendentes de dias anteriores \(2\)/ });
    expect(botao).toHaveTextContent("2 vaga(s) de 30/11 a 01/12 · 1 com a presença sem decisão");
    fireEvent.click(botao);
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(bloco).toHaveTextContent("Presença sem decisão: 1 vaga(s) — decida em Verificação de serviços.");
    expect(within(bloco).getByRole("link", { name: "Verificação de serviços" })).toHaveAttribute(
      "href",
      "/verificacao-servicos",
    );
  });

  // Revisão do 02/12 (P5): a "Concluída" de dia anterior trazida por "Pagamento falhou" também sai da
  // coluna de hoje.
  it("'Concluída' de dia anterior trazida por pagamento que falhou vai para o bloco", () => {
    const pagamentoFalhou = vaga("vaga-pagamento-07", {
      bucket: "completedReviewed",
      jobStatus: "COMPLETED",
      cargo: "Copeiro pagamento falhou",
      startTime: "2026-11-30T21:00:00.000Z",
      ops: {
        presence: presencaCom("ATTENDED", "Concluída · compareceu"),
        feedback: { contractor: true, provider: true },
        payout: { status: "FAILED" },
      },
    });
    renderBoard([pagamentoFalhou, deHoje()], true, true);
    expect(screen.getByRole("region", { name: "Concluída: 0" })).toBeInTheDocument();
    expect(screen.queryByTestId("trazidas")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ }));
    const bloco = screen.getByTestId("pendentes-antigos");
    expect(within(bloco).getByText("Etapa: Concluída")).toBeInTheDocument();
    expect(within(bloco).getByText("Copeiro pagamento falhou")).toBeInTheDocument();
  });

  // A trazida (regra 4) cujo turno acabou hoje fica na coluna: o rodapé diz que ela é de dia anterior.
  it("trazida que fica na coluna (turno da noite que acabou hoje) aparece no aviso do rodapé", () => {
    const noiteSemAvaliacao = vaga("vaga-noite-aval-08", {
      bucket: "completedAwaitingReview",
      jobStatus: "COMPLETED",
      cargo: "Barman da noite sem avaliação",
      date: "2026-12-01",
      startTime: "2026-12-02T01:00:00.000Z",
      endTime: "2026-12-02T07:00:00.000Z",
      valorCents: 50_000,
      ops: {
        presence: presencaCom("ATTENDED", "Concluída · compareceu"),
        feedback: { contractor: false, provider: true },
      },
    });
    renderBoard([noiteSemAvaliacao, deHoje()], true);
    const coluna = screen.getByRole("region", { name: "Concluída · falta avaliação: 1" });
    expect(within(coluna).getByText("Barman da noite sem avaliação")).toBeInTheDocument();
    expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
    expect(screen.getByTestId("trazidas")).toHaveTextContent("1 vaga(s) de dias anteriores com ação pendente");
    // Fora do potencial do dia: só a de hoje (R$ 180), não os R$ 500 da trazida.
    expect(screen.getByText("Potencial do dia").nextSibling).toHaveTextContent("R$ 180");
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

  // Banner vermelho (decisão do dono, 02/12: "pode tirar, deixa só as de hoje"): só as vagas das
  // colunas de hoje. A do bloco de dias anteriores continua com a ação urgente no cartão dela.
  describe("banner vermelho só com as vagas de hoje", () => {
    // Acabou às 9h (Brasília), 3 h antes de AGORA: "Lembrar o contratante" já é urgente (fim + 1h40).
    const hojeUrgente = () =>
      vaga("vaga-hoje-urgente-11", {
        cargo: "Garçom urgente de hoje",
        startTime: "2026-12-02T08:00:00.000Z",
        endTime: "2026-12-02T12:00:00.000Z",
        ops: turnoAcabou("2026-12-02T12:00:00.000Z"),
      });

    it("a vaga antiga urgente do bloco não entra no banner; o cartão dela no bloco segue urgente", () => {
      renderBoard([ontem(), hojeUrgente()], true);
      const banner = screen.getByRole("alert");
      expect(banner).toHaveTextContent("1 ação crítica em 1 vaga");
      expect(banner).toHaveTextContent("Garçom urgente de hoje");
      expect(banner).not.toHaveTextContent("Barman antigo");
      // Controle: a antiga TEM ação urgente (o banner a deixa de fora por ser do bloco, não por não ter).
      fireEvent.click(screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ }));
      const bloco = screen.getByTestId("pendentes-antigos");
      expect(within(bloco).getByTitle("1 ação(ões) urgente(s) pendente(s)")).toBeInTheDocument();
    });

    it("só com a vaga antiga urgente, o banner não aparece", () => {
      renderBoard([ontem(), deHoje()], true);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("region", { name: "Pendentes de dias anteriores: 1" })).toBeInTheDocument();
    });

    it("a vaga de hoje urgente continua no banner", () => {
      renderBoard([hojeUrgente()], true);
      const banner = screen.getByRole("alert");
      expect(banner).toHaveTextContent("1 ação crítica em 1 vaga");
      expect(banner).toHaveTextContent("Garçom urgente de hoje");
    });

    // Sem a chave não há bloco: a vaga de dia anterior com serviço aberto segue na coluna e no banner,
    // com o título de antes.
    it("sem o bloco operacional (chave desligada), o banner fica como era: a vaga de dia anterior segue nele", () => {
      const velha = vaga("vaga-velha-0012", {
        bucket: "inProgress",
        cargo: "Barman antigo",
        startTime: "2026-11-27T21:00:00.000Z",
        ops: null,
      });
      renderBoard([velha], true);
      expect(screen.queryByTestId("pendentes-antigos")).toBeNull();
      const banner = screen.getByRole("alert");
      expect(banner).toHaveTextContent("ação(ões) crítica(s) pendente(s) em 1 vaga(s)");
      expect(banner).toHaveTextContent("Barman antigo");
    });
  });
});

describe("dia escolhido no filtro (23/12/2026)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  });
  afterEach(() => vi.useRealTimers());

  const ontem = { startTime: "2026-12-01T21:00:00.000Z" };

  it("ontem: concluída e pendente vão para as colunas, sem bloco de dias anteriores nem banner", () => {
    renderBoard(
      [
        vaga("a", { ...ontem, ops: turnoAcabou("2026-12-02T02:00:00.000Z") }),
        vaga("b", { ...ontem, bucket: "completedReviewed" }),
        vaga("c", { ...ontem, bucket: "lost" }),
      ],
      true,
      false,
      "2026-12-01",
    );
    expect(screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Concluída: 1" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Pendentes de dias anteriores/ })).toBeNull();
    expect(screen.getByText(/2 vaga\(s\) no dia/)).toHaveTextContent(/terça-feira, 1 de dezembro/);
    expect(screen.getByText(/perdida\(s\) no dia/)).toHaveTextContent("1 perdida(s)");
    expect(screen.queryByText(/fora do painel/)).toBeNull();
  });
});
