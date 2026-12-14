import { describe, expect, it } from "vitest";

import { resolveVacancyBucket, vagaNoFiltroDeEtapa } from "./vacancy-bucket";
import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

const AGORA = new Date("2026-08-03T12:00:00.000Z");
const FUTURO = "2026-08-10T21:00:00.000Z";
const PASSADO = "2026-07-20T21:00:00.000Z";

function vaga(over: Partial<VacancyItem>): VacancyItem {
  return {
    id: "v1",
    status: "OPEN",
    endTime: FUTURO,
    startTime: FUTURO,
    ...over,
  } as VacancyItem;
}

describe("resolveVacancyBucket", () => {
  describe("vaga aberta", () => {
    it("sem candidato fica em 'open'", () => {
      expect(resolveVacancyBucket(vaga({ candidacyCount: 0 }), AGORA)).toBe("open");
    });

    // Sem candidato o problema é de alcance; com candidato é o contratante que
    // não escolheu. Antes as duas caíam na mesma coluna e a fila de "só falta
    // alguém clicar em aceitar" sumia no meio das que ninguém viu.
    it("com candidato vai para 'awaitingSelection'", () => {
      expect(resolveVacancyBucket(vaga({ candidacyCount: 3 }), AGORA)).toBe("awaitingSelection");
    });

    it("sem candidacyCount trata como zero", () => {
      expect(resolveVacancyBucket(vaga({}), AGORA)).toBe("open");
    });

    it("passou do horário sem aceite vira 'lost', mesmo com candidato", () => {
      const expirada = vaga({ candidacyCount: 4, startTime: PASSADO, endTime: PASSADO });
      expect(resolveVacancyBucket(expirada, AGORA)).toBe("lost");
    });
  });

  describe("vaga fechada (freelancer escolhido)", () => {
    // O job só é criado depois do pagamento — a ausência dele É o "falta pagar".
    it("sem job é 'awaitingPayment'", () => {
      expect(resolveVacancyBucket(vaga({ status: "CLOSED", job: null }), AGORA)).toBe(
        "awaitingPayment",
      );
    });

    it("com job agendado é 'confirmed'", () => {
      const paga = vaga({ status: "CLOSED", job: { id: "j1", status: "SCHEDULED" } });
      expect(resolveVacancyBucket(paga, AGORA)).toBe("confirmed");
    });
  });

  describe("job em curso e concluído", () => {
    it("IN_PROGRESS é 'inProgress'", () => {
      const v = vaga({ status: "CLOSED", job: { id: "j1", status: "IN_PROGRESS" } });
      expect(resolveVacancyBucket(v, AGORA)).toBe("inProgress");
    });

    it("concluído sem as duas avaliações fica 'completedAwaitingReview'", () => {
      const v = vaga({
        status: "CLOSED",
        job: { id: "j1", status: "COMPLETED", hasContractorFeedback: true },
      });
      expect(resolveVacancyBucket(v, AGORA)).toBe("completedAwaitingReview");
    });

    it("concluído e avaliado dos dois lados fica 'completedReviewed'", () => {
      const v = vaga({
        status: "CLOSED",
        job: {
          id: "j1",
          status: "COMPLETED",
          hasContractorFeedback: true,
          hasProviderFeedback: true,
        },
      });
      expect(resolveVacancyBucket(v, AGORA)).toBe("completedReviewed");
    });
  });

  describe("cancelamentos", () => {
    it.each(["CANCELLED", "CANCELLED_BY_CONTRACTOR"])("status %s é 'cancelled'", (status) => {
      expect(resolveVacancyBucket(vaga({ status }), AGORA)).toBe("cancelled");
    });

    it("job cancelado é 'cancelled', não 'confirmed'", () => {
      const v = vaga({ status: "CLOSED", job: { id: "j1", status: "CANCELLED" } });
      expect(resolveVacancyBucket(v, AGORA)).toBe("cancelled");
    });
  });

  // Lote de 01/12, item 1: o "Em andamento" do fim de semana eram vagas com o turno acabado,
  // esperando a empresa responder "Compareceu?". Com o bloco operacional elas ganham etapa própria.
  describe("turno acabou · falta confirmar (com o bloco operacional)", () => {
    const FIM = "2026-08-03T02:00:00.000Z";
    const emAndamento = (presence: Record<string, unknown> | null, extra: Partial<VacancyItem> = {}) =>
      vaga({
        status: "CLOSED",
        job: { id: "j1", status: "IN_PROGRESS" },
        ops: (presence === null ? null : { presence }) as unknown as VacancyItem["ops"],
        ...extra,
      });

    it("sem o bloco (chave desligada) continua 'inProgress', como hoje", () => {
      const v = vaga({ status: "CLOSED", job: { id: "j1", status: "IN_PROGRESS" } });
      expect(resolveVacancyBucket(v, AGORA)).toBe("inProgress");
      expect(resolveVacancyBucket(emAndamento(null), AGORA)).toBe("inProgress");
    });

    it("turno acabado esperando a empresa vai para 'awaitingAttendance'", () => {
      const v = emAndamento({ stage: "SHIFT_ENDED_AWAITING_CONTRACTOR", shiftEndedAt: FIM });
      expect(resolveVacancyBucket(v, AGORA)).toBe("awaitingAttendance");
    });

    it("empresa disse NÃO (com o freelancer ou o suporte) também: o serviço segue aberto", () => {
      const v = emAndamento({ stage: "IN_SUPPORT_REVIEW", shiftEndedAt: FIM });
      expect(resolveVacancyBucket(v, AGORA)).toBe("awaitingAttendance");
    });

    it("turno ainda correndo (sem `shiftEndedAt`) fica 'inProgress'", () => {
      expect(resolveVacancyBucket(emAndamento({ stage: "STARTED", shiftEndedAt: null }), AGORA)).toBe("inProgress");
      // Caso em disputa antes do fim do turno: sem `shiftEndedAt` não muda de etapa.
      expect(resolveVacancyBucket(emAndamento({ stage: "IN_SUPPORT_REVIEW", shiftEndedAt: null }), AGORA)).toBe(
        "inProgress",
      );
      expect(resolveVacancyBucket(emAndamento({ stage: "IN_SUPPORT_REVIEW" }), AGORA)).toBe("inProgress");
    });

    it("presença já decidida (compareceu) com o serviço ainda aberto fica 'inProgress'", () => {
      expect(resolveVacancyBucket(emAndamento({ stage: "ATTENDED", shiftEndedAt: FIM }), AGORA)).toBe("inProgress");
    });

    it("só sai gente de 'inProgress': agendado e concluído com o turno acabado ficam onde estão", () => {
      const agendado = vaga({
        status: "CLOSED",
        job: { id: "j1", status: "SCHEDULED" },
        ops: { presence: { stage: "SHIFT_ENDED_AWAITING_CONTRACTOR", shiftEndedAt: FIM } } as unknown as VacancyItem["ops"],
      });
      expect(resolveVacancyBucket(agendado, AGORA)).toBe("confirmed");
      const concluido = vaga({
        status: "CLOSED",
        job: { id: "j1", status: "COMPLETED" },
        ops: { presence: { stage: "SHIFT_ENDED_AWAITING_CONTRACTOR", shiftEndedAt: FIM } } as unknown as VacancyItem["ops"],
      });
      expect(resolveVacancyBucket(concluido, AGORA)).toBe("completedAwaitingReview");
    });
  });
});

describe("vagaNoFiltroDeEtapa (concluída não depende da avaliação, 14/12/2026)", () => {
  it("o chip Concluídas soma as concluídas com e sem avaliação", () => {
    expect(vagaNoFiltroDeEtapa("completedReviewed", "completedReviewed")).toBe(true);
    expect(vagaNoFiltroDeEtapa("completedAwaitingReview", "completedReviewed")).toBe(true);
    expect(vagaNoFiltroDeEtapa("inProgress", "completedReviewed")).toBe(false);
    expect(vagaNoFiltroDeEtapa("cancelled", "completedReviewed")).toBe(false);
  });

  it("o chip falta avaliação mostra só o seu recorte; os outros chips seguem a própria etapa", () => {
    expect(vagaNoFiltroDeEtapa("completedAwaitingReview", "completedAwaitingReview")).toBe(true);
    expect(vagaNoFiltroDeEtapa("completedReviewed", "completedAwaitingReview")).toBe(false);
    expect(vagaNoFiltroDeEtapa("open", "open")).toBe(true);
    expect(vagaNoFiltroDeEtapa("open", "awaitingSelection")).toBe(false);
    expect(vagaNoFiltroDeEtapa("lost", "all")).toBe(true);
  });
});
