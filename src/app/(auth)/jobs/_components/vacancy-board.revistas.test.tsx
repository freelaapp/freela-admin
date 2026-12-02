import "@testing-library/jest-dom";
import * as React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VacancyBoard, situacaoDaVaga, type BoardVacancy } from "./vacancy-board";
import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import type { VacancyOps } from "@/modules/admin/infrastructure/vacancy-ops-api";
import type { ChecklistTickDto } from "@/modules/admin/infrastructure/support-checklist-api";

/**
 * Ações críticas revistas no painel (lote da reunião de 30/11, telas.md §b): com o bloco `ops` da
 * API a vaga segue os FATOS — banner só com Urgente, ações de dado sem caixa de marcar, tique do
 * titular de agora, vaga de dia anterior com pendência continua (fora do potencial do dia).
 */

const backend = vi.hoisted(() => ({ store: [] as ChecklistTickDto[] }));

vi.mock("@/modules/admin/infrastructure/support-checklist-api", () => ({
  // Cópia: o cache do react-query não pode segurar o mesmo array que o "servidor" muda.
  getSupportChecklist: vi.fn(async () => backend.store.map((t) => ({ ...t }))),
  tickSupportAction: vi.fn(async (vacancyId: string, actionId: string, _m: string, by?: string) => {
    if (!backend.store.some((t) => t.vacancyId === vacancyId && t.actionId === actionId)) {
      backend.store.push({
        vacancyId,
        actionId,
        checkedAt: new Date().toISOString(),
        by: by ?? null,
        sentTo: null,
        sentWhatsappAt: null,
      });
    }
  }),
  untickSupportAction: vi.fn(async (vacancyId: string, actionId: string) => {
    backend.store = backend.store.filter(
      (t) => !(t.vacancyId === vacancyId && t.actionId === actionId),
    );
  }),
  tickSupportActions: vi.fn(
    async (vacancyId: string, actionIds: string[], _m: string, by?: string) => {
      for (const actionId of actionIds) {
        if (!backend.store.some((t) => t.vacancyId === vacancyId && t.actionId === actionId)) {
          backend.store.push({
            vacancyId,
            actionId,
            checkedAt: new Date().toISOString(),
            by: by ?? null,
            sentTo: null,
            sentWhatsappAt: null,
          });
        }
      }
    },
  ),
  // Como a API (`support-checklist.service.ts` send): upsert — cria o tique com a hora do envio, ou
  // só registra o envio num tique que já existe (sem trocar a hora dele).
  sendSupportAction: vi.fn(
    async (vacancyId: string, input: { actionId: string; recipient: string; by?: string | null }) => {
      const now = new Date().toISOString();
      const linha = backend.store.find((t) => t.vacancyId === vacancyId && t.actionId === input.actionId);
      if (linha) {
        linha.sentTo = input.recipient;
        linha.sentWhatsappAt = now;
        linha.by = input.by ?? null;
      } else {
        backend.store.push({
          vacancyId,
          actionId: input.actionId,
          checkedAt: now,
          by: input.by ?? null,
          sentTo: input.recipient,
          sentWhatsappAt: now,
        });
      }
      return { phone: "5511987654321", sentAt: now };
    },
  ),
}));

const H = 3_600_000;
const emHoras = (h: number) => new Date(Date.now() + h * H).toISOString();

function vaga(raw: Partial<BoardVacancy["raw"]>, ops: Partial<VacancyOps> | null, over: Partial<BoardVacancy> = {}): BoardVacancy {
  const startTime = raw.startTime ?? emHoras(5);
  return {
    id: "vaga-0001-aaaa",
    bucket: "confirmed",
    empresa: "Coco Bambu",
    cargo: "Garçom",
    cidade: "Campinas",
    candidatos: 1,
    valor: "R$ 180,00",
    valorCents: 18_000,
    residuoCents: 3_600,
    data: "29/11",
    turno: "18:00 - 23:00",
    freelancer: "Ana Souza",
    freelancerTelefone: "11987654321",
    contratanteContato: "Marcos",
    contratanteTelefone: "11912345678",
    raw: {
      id: "vaga-0001-aaaa",
      status: "CLOSED",
      date: startTime.slice(0, 10),
      startTime,
      endTime: raw.endTime ?? new Date(Date.parse(startTime) + 5 * H).toISOString(),
      createdAt: emHoras(-48),
      providerName: "Ana Souza",
      job: { id: "job-1", status: "SCHEDULED" },
      paymentStatus: "PAID",
      timeline: { createdAt: emHoras(-48), firstCandidacyAt: null, hiredAt: emHoras(-40), scheduledAt: null, startedAt: null, endedAt: null, reviewedAt: null },
      ...(ops ? { ops: opsCom(ops) } : {}),
      ...raw,
    } as BoardVacancy["raw"],
    ...over,
  };
}

function renderBoard(vagas: BoardVacancy[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyBoard vacancies={vagas} isFetching={false} onSelect={() => {}} areaDeTrabalho quemTicou="Rebeca" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  backend.store = [];
  // Só o relógio, fixo em 02/12 12h em Brasília: as vagas daqui montam `date` pelo dia UTC do início,
  // e entre 0h e 4h de Brasília a vaga "de 7 horas atrás" viraria de dia anterior (iria para o bloco
  // "Pendentes de dias anteriores", 02/12) — o teste dependeria da hora em que roda.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-02T15:00:00.000Z"));
});
afterEach(() => {
  backend.store = [];
  vi.useRealTimers();
});

describe("painel com as ações revistas", () => {
  it("titular sem confirmar: banner com o título novo e só a ação urgente; card com 'feitas · urgente'", async () => {
    renderBoard([vaga({}, { providerConfirmedAt: null })]);
    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("1 ação crítica em 1 vaga");
    expect(banner).toHaveTextContent("Garantir a confirmação do freelancer");
    expect(screen.getByTitle("1 ação(ões) urgente(s) pendente(s)")).toHaveTextContent("0/1 feitas · 1 urgente");
  });

  it("gaveta: ação de dado sem caixa de marcar, com 'Some sozinha quando…', e 'Ticar' só as de conversa", async () => {
    renderBoard([vaga({}, { providerConfirmedAt: null })]);
    fireEvent.click(within(await screen.findByRole("alert")).getByText(/Garçom · Coco Bambu/));
    const gaveta = screen.getByRole("dialog");
    expect(within(gaveta).queryByRole("checkbox", { name: "Garantir a confirmação do freelancer" })).toBeNull();
    expect(gaveta).toHaveTextContent("Some sozinha quando Ana confirmar.");
    expect(gaveta).toHaveTextContent("urgente");
    expect(within(gaveta).getByRole("button", { name: /Ticar as 0 restantes/ })).toBeDisabled();
    // A situação numa frase, a mesma do detalhe da vaga.
    expect(within(gaveta).getByTestId("gaveta-situacao")).toHaveTextContent("Ana ainda não confirmou.");
  });

  it("vaga concluída, avaliada e com presença confirmada: nada no banner (P1)", () => {
    renderBoard([
      vaga(
        { startTime: emHoras(-8), job: { id: "job-1", status: "COMPLETED" } },
        { presence: presencaCom("ATTENDED", "Concluída"), feedback: { contractor: true, provider: true } },
        { bucket: "completedReviewed" },
      ),
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tique de um titular anterior não vale para a ação pessoal (P8)", async () => {
    backend.store = [
      { vacancyId: "vaga-0001-aaaa", actionId: "passar_regras", checkedAt: emHoras(-45), by: "Rebeca", sentTo: null, sentWhatsappAt: null },
    ];
    renderBoard([vaga({ startTime: emHoras(10) }, { providerConfirmedAt: emHoras(-30) })]);
    fireEvent.click(screen.getByTitle(/Abrir a área de trabalho|urgente/));
    const gaveta = screen.getByRole("dialog");
    await waitFor(() => expect(gaveta).toHaveTextContent("Feito antes da troca de freelancer"));
    expect(within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" })).toHaveAttribute("aria-checked", "false");
  });

  // Revisão ADM-1: o tique antigo não pode travar a ação. A API mantém a hora de um tique que já
  // existe (upsert com `update: {}`), então marcar, "Ticar as N restantes" e o envio trocam o tique
  // antigo por um novo (apagar e marcar de novo).
  describe("tique de um titular anterior: os três caminhos marcam a ação como feita", () => {
    const hiredAt = () => Date.parse(emHoras(-40));
    const tiqueNovo = () =>
      backend.store.find((t) => t.vacancyId === "vaga-0001-aaaa" && t.actionId === "passar_regras");
    async function abrirGaveta() {
      backend.store = [
        { vacancyId: "vaga-0001-aaaa", actionId: "passar_regras", checkedAt: emHoras(-45), by: "Rebeca", sentTo: null, sentWhatsappAt: null },
      ];
      renderBoard([vaga({ startTime: emHoras(10) }, { providerConfirmedAt: emHoras(-30) })]);
      fireEvent.click(screen.getByTitle(/Abrir a área de trabalho|urgente/));
      const gaveta = screen.getByRole("dialog");
      await waitFor(() => expect(gaveta).toHaveTextContent("Feito antes da troca de freelancer"));
      return gaveta;
    }

    it("um clique na caixa marca (não só apaga o tique antigo)", async () => {
      const gaveta = await abrirGaveta();
      fireEvent.click(within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" }));
      await waitFor(() => expect(Date.parse(tiqueNovo()?.checkedAt ?? "")).toBeGreaterThan(hiredAt()));
      await waitFor(() =>
        expect(within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" })).toHaveAttribute("aria-checked", "true"),
      );
      expect(gaveta).not.toHaveTextContent("Feito antes da troca de freelancer");
    });

    it("\"Ticar as N restantes\" marca também a de tique antigo", async () => {
      const gaveta = await abrirGaveta();
      fireEvent.click(within(gaveta).getByRole("button", { name: /Ticar as 2 restantes/ }));
      await waitFor(() => expect(Date.parse(tiqueNovo()?.checkedAt ?? "")).toBeGreaterThan(hiredAt()));
      await waitFor(() =>
        expect(within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" })).toHaveAttribute("aria-checked", "true"),
      );
      expect(within(gaveta).getByRole("button", { name: /Ticar as 0 restantes/ })).toBeDisabled();
    });

    it("enviar pela plataforma marca a ação, com o envio registrado", async () => {
      const gaveta = await abrirGaveta();
      const linha = within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" }).closest("li") as HTMLElement;
      fireEvent.click(within(linha).getByRole("button", { name: /WhatsApp freela/ }));
      const envio = await screen.findByRole("dialog", { name: /Enviar mensagem — Passar as regras/ });
      fireEvent.click(within(envio).getByRole("button", { name: /Enviar pela plataforma/ }));
      await waitFor(() => expect(tiqueNovo()?.sentTo).toBe("freelancer"));
      expect(Date.parse(tiqueNovo()?.checkedAt ?? "")).toBeGreaterThan(hiredAt());
      await waitFor(() =>
        expect(within(gaveta).getByRole("checkbox", { name: "Passar as regras da vaga" })).toHaveAttribute("aria-checked", "true"),
      );
    });
  });

  // 02/12: continua no painel, mas no bloco "Pendentes de dias anteriores" (fechado por padrão), e não
  // mais no meio das colunas de hoje.
  it("vaga de ontem com o contratante devendo a presença continua no painel, no bloco de dias anteriores e fora do potencial do dia", () => {
    const ontem = vaga(
      { startTime: emHoras(-30), date: emHoras(-30).slice(0, 10) },
      { presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar") },
    );
    renderBoard([ontem]);
    expect(screen.queryByText("Garçom")).toBeNull();
    expect(screen.getByRole("region", { name: "Freela confirmado: 0" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pendentes de dias anteriores \(1\)/ }));
    expect(within(screen.getByTestId("pendentes-antigos")).getByText("Garçom")).toBeInTheDocument();
    expect(screen.queryByTestId("trazidas")).toBeNull();
    expect(screen.getByText("Potencial do dia").nextSibling).toHaveTextContent("R$ 0");
  });

  it("a mesma vaga de ontem SEM o bloco segue a régua de hoje: sai do painel", () => {
    renderBoard([vaga({ startTime: emHoras(-30), date: emHoras(-30).slice(0, 10) }, null)]);
    expect(screen.queryByText("Garçom")).toBeNull();
    expect(screen.queryByTestId("trazidas")).toBeNull();
  });

  it("B30 na gaveta: a mensagem pronta ao contratante não fala de pagamento (revisão ADM-4)", async () => {
    renderBoard([
      vaga(
        { startTime: emHoras(-7), endTime: emHoras(-2), job: { id: "job-1", status: "COMPLETED" } },
        { presence: presencaCom("ATTENDED", "Concluída"), feedback: { contractor: false, provider: true } },
        { bucket: "completedAwaitingReview" },
      ),
    ]);
    fireEvent.click(screen.getByTitle(/Abrir a área de trabalho|urgente/));
    const gaveta = screen.getByRole("dialog");
    fireEvent.click(within(gaveta).getByRole("button", { name: /WhatsApp contratante/ }));
    const envio = await screen.findByRole("dialog", { name: /Enviar mensagem/ });
    const texto = (within(envio).getByRole("textbox") as HTMLTextAreaElement).value;
    expect(texto).toContain("Pode avaliar o Ana Souza no app?");
    expect(texto).not.toMatch(/pagamento|libera/i);
  });

  it("vaga sem titular (aberta com serviço): a gaveta diz isso e não manda ligar para ninguém (revisão ADM-2)", async () => {
    renderBoard([
      vaga(
        { status: "OPEN", providerName: null, startTime: emHoras(-0.5) },
        { presence: presencaCom("AWAITING_START", "Aguardando início") },
        { freelancer: null, bucket: "inProgress" },
      ),
    ]);
    fireEvent.click(screen.getByTitle(/Abrir a área de trabalho|urgente/));
    const gaveta = screen.getByRole("dialog");
    expect(within(gaveta).getByTestId("gaveta-situacao")).toHaveTextContent("A vaga está sem titular.");
    expect(gaveta).toHaveTextContent("Repor o freelancer");
    expect(gaveta).not.toHaveTextContent("ainda não iniciou");
  });

  it("vaga cancelada com serviço não é 'sem titular' na frase da gaveta", () => {
    const cancelada = vaga({ status: "CANCELLED", startTime: emHoras(2) }, { providerConfirmedAt: emHoras(-3) }, { bucket: "cancelled" });
    expect(situacaoDaVaga(cancelada, Date.now())).not.toMatch(/sem titular/);
    const reaberta = vaga({ status: "OPEN", providerName: null, startTime: emHoras(2) }, {}, { freelancer: null });
    expect(situacaoDaVaga(reaberta, Date.now())).toMatch(/A vaga está sem titular\./);
  });

  it("com o bloco, a coluna Em andamento diz 'serviço iniciado'", () => {
    renderBoard([vaga({}, {})]);
    expect(screen.getByTitle("serviço iniciado")).toBeInTheDocument();
  });

  it("sem o bloco, a coluna continua 'freelancer no local agora'", () => {
    renderBoard([vaga({}, null)]);
    expect(screen.getByTitle("freelancer no local agora")).toBeInTheDocument();
  });

  // Lote de 01/12, item 1: o serviço iniciado com o turno já acabado sai de "Em andamento".
  it("com o bloco, a coluna 'Turno acabou · falta confirmar' aparece com a contagem e a gaveta usa o rótulo", () => {
    const acabou = vaga(
      { startTime: emHoras(-7), endTime: emHoras(-2), job: { id: "job-1", status: "IN_PROGRESS" } },
      {
        presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar", {
          startedBy: "PROVIDER",
          startedAt: emHoras(-7),
          shiftEndedAt: emHoras(-2),
        }),
      },
      { bucket: "awaitingAttendance" },
    );
    const correndo = vaga(
      { id: "vaga-0002-bbbb", startTime: emHoras(-1), endTime: emHoras(4), job: { id: "job-2", status: "IN_PROGRESS" } },
      { presence: presencaCom("STARTED", "Iniciado pelo freelancer", { startedBy: "PROVIDER", startedAt: emHoras(-1) }) },
      { id: "vaga-0002-bbbb", bucket: "inProgress", cargo: "Barman" },
    );
    renderBoard([acabou, correndo]);
    expect(screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Em andamento: 1" })).toBeInTheDocument();
    expect(screen.getByTitle("a empresa (ou o suporte) diz se o freelancer foi")).toBeInTheDocument();
    const coluna = screen.getByRole("region", { name: "Turno acabou · falta confirmar: 1" });
    fireEvent.click(within(coluna).getByTitle(/Abrir a área de trabalho|urgente|atenção/));
    const gaveta = screen.getByRole("dialog");
    // Rótulo da etapa e o relógio do fim ("há 2h00"), não "Em andamento" nem "começou há".
    expect(within(gaveta).getByText("Turno acabou · falta confirmar")).toBeInTheDocument();
    expect(gaveta).toHaveTextContent(/há 2h00/);
  });

  it("sem o bloco, a coluna 'Turno acabou · falta confirmar' não existe (painel de hoje)", () => {
    renderBoard([vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, null, { bucket: "inProgress" })]);
    expect(screen.queryByRole("region", { name: /Turno acabou/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Em andamento: 1" })).toBeInTheDocument();
  });
});

