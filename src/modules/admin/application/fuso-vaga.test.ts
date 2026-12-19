import { describe, expect, it } from "vitest";

import { calcularJanela } from "@/app/(auth)/jobs/_components/support-actions";
import { turnoDaVaga } from "@/app/(auth)/jobs/_components/support-actions-revistas";
import { resolveVacancyBucket } from "@/app/(auth)/jobs/_components/vacancy-bucket";
import type { SupportCaseItem } from "../infrastructure/support-cases-api";
import { opsCom } from "./vacancy-ops.test-fixtures";
import { clockLabel as roundClock, deadlinesLine } from "./selection-round-presentation";
import { momentLabel } from "./lot-lines-presentation";
import { supportCaseDay, whenLabel } from "./support-queue-presentation";
import { motivoSemSuplente, seloDoSuplente } from "./who-works-chips";
import {
  agoraFrase,
  aHora,
  horaBr,
  passoInicio,
  type OpsContext,
} from "./vacancy-operations-presentation";

// Vaga das 18:00 às 23:00 na cidade dela: a parede é gravada em -03:00 e o instante é parede + desloc.
const wall = (hhmm: string, dia = "29") => new Date(`2026-11-${dia}T${hhmm}:00-03:00`);
const startTime = wall("18:00").toISOString();
const endTime = wall("23:00").toISOString();
// Instante em que um fato acontece: 18:05 em Manaus = 19:05 em Brasília (22:05Z).
const manausAt = (hhmm: string) => new Date(wall(hhmm).getTime() + 60 * 60_000);

function ctx(tz: number | undefined, nowIso: string, over: Partial<OpsContext> = {}): OpsContext {
  return {
    now: new Date(nowIso),
    shift: { startTime, endTime, tzShiftMinutes: tz },
    tzShiftMinutes: tz,
    nome: "Ana Souza",
    ops: opsCom(),
    operations: null,
    confirmedAt: null,
    paymentStatus: "PAID",
    reviewHref: "/verificacao-servicos",
    ...over,
  };
}

describe("fuso da vaga: horas de instante no relógio da vaga", () => {
  const chegou = manausAt("18:05").toISOString();

  it("horaBr e aHora: Manaus tira a 1 h; Brasília, ausente e 0 ficam como estavam", () => {
    expect(horaBr(chegou, 60)).toBe("18h05");
    expect(horaBr(chegou, 0)).toBe("19h05");
    expect(horaBr(chegou)).toBe("19h05");
    const now = manausAt("19:00");
    expect(aHora(chegou, now, 60)).toBe("às 18h05");
    expect(aHora(chegou, now)).toBe("às 19h05");
  });

  it("a hora da vaga (parede) sai igual com ou sem desloc.", () => {
    expect(horaBr(startTime)).toBe("18h");
    expect(horaBr(startTime, 0)).toBe("18h");
  });

  it("Manaus: 17:30 de lá, falta 30 min para as 18h (não 1 h 30)", () => {
    const agora = manausAt("17:30").toISOString();
    expect(agoraFrase(ctx(60, agora, { ops: opsCom({ presence: null }) })).text).toContain("Começa em 30 min (18h)");
    // Brasília e ausente: o relógio é o mesmo para a conta, como sempre foi.
    const brasilia = wall("17:30").toISOString();
    expect(agoraFrase(ctx(0, brasilia, { ops: opsCom({ presence: null }) })).text).toContain("Começa em 30 min (18h)");
    expect(agoraFrase(ctx(undefined, brasilia, { ops: opsCom({ presence: null }) })).text).toContain("Começa em 30 min (18h)");
  });

  it("passoInicio: início de 18:05 em Manaus (22:05Z) diz 18h05", () => {
    const ops = opsCom({
      presence: {
        stage: "STARTED",
        label: "",
        shortLabel: "",
        startedBy: "PROVIDER",
        startedAt: chegou,
        shiftEndedAt: null,
      },
    });
    const operations = {
      start: { startedAt: chegou, startedBy: "PROVIDER", locationStatus: null, distanceMeters: null, autoStart: null },
    } as unknown as OpsContext["operations"];
    expect(passoInicio(ctx(60, chegou, { ops, operations })).text).toContain("18h05");
    expect(passoInicio(ctx(0, chegou, { ops, operations })).text).toContain("19h05");
    expect(passoInicio(ctx(undefined, chegou, { ops, operations })).text).toContain("19h05");
  });

  it("suplentes: prazo do convite e fim da lista no relógio da vaga", () => {
    const expiresAt = manausAt("18:30").toISOString();
    const chip = (shift?: number) =>
      seloDoSuplente(
        { position: 1, status: "OFFERED", candidacyId: "c1", approval: null } as never,
        { openCall: { offeredTo: { candidacyId: "c1", expiresAt } } as never, shift },
      ).texto;
    expect(chip(60)).toBe("Chamado · até 18h30");
    expect(chip(0)).toBe("Chamado · até 19h30");
    expect(chip()).toBe("Chamado · até 19h30");
    const view = { enabled: true, holdUntil: expiresAt, history: { reserveChanges: [] } } as never;
    const aviso = (shift?: number) =>
      motivoSemSuplente({ view, seloTitular: null, nomeTitular: null, now: manausAt("19:00"), shift }).texto;
    expect(aviso(60)).toContain("18h30");
    expect(aviso(0)).toContain("19h30");
  });

  it("seleção: prazos e hora prometida no relógio da vaga", () => {
    const iso = manausAt("14:00").toISOString();
    const now = manausAt("09:00");
    expect(roundClock(iso, now, 60)).toBe("hoje às 14h");
    expect(roundClock(iso, now)).toBe("hoje às 15h");
    const round = { availabilityDeadlineAt: iso, contractorDeadlineAt: null, otherNamesUsed: 0, otherNamesMax: 2 } as never;
    expect(deadlinesLine(round, 60)).toContain("14h");
    expect(deadlinesLine(round)).toContain("15h");
  });
});

describe("fuso da vaga: comparar startTime/endTime com o relógio", () => {
  const agora = manausAt("17:30").getTime(); // 17:30 em Manaus, 18:30 em Brasília

  it("resolveVacancyBucket: vaga aberta das 17h às 18h de Manaus ainda não expirou às 17:30 de lá", () => {
    const v = {
      status: "OPEN",
      startTime: wall("17:00").toISOString(),
      endTime: wall("18:00").toISOString(),
      candidacyCount: 0,
    };
    expect(resolveVacancyBucket({ ...v, tzShiftMinutes: 60 }, new Date(agora))).toBe("open");
    // Brasília (0) e ausente: como era; 18:30 em Brasília, passou das 18h.
    expect(resolveVacancyBucket({ ...v, tzShiftMinutes: 0 }, new Date(agora))).toBe("lost");
    expect(resolveVacancyBucket(v, new Date(agora))).toBe("lost");
  });

  it("calcularJanela e turnoDaVaga contam do instante", () => {
    const v = { startTime, endTime };
    expect(calcularJanela({ ...v, tzShiftMinutes: 60 }, manausAt("17:00").getTime()).horasAteInicio).toBeCloseTo(1, 5);
    expect(calcularJanela({ ...v, tzShiftMinutes: 0 }, wall("17:00").getTime()).horasAteInicio).toBeCloseTo(1, 5);
    expect(calcularJanela(v, wall("17:00").getTime()).horasAteInicio).toBeCloseTo(1, 5);
    expect(turnoDaVaga({ ...v, tzShiftMinutes: 60 }).inicio).toBe(Date.parse(startTime) + 3_600_000);
    expect(turnoDaVaga(v).inicio).toBe(Date.parse(startTime));
  });
});

describe("fuso da vaga: fila do suporte", () => {
  const item = (tz?: number): SupportCaseItem =>
    ({
      id: "s1",
      reason: "NO_ONE_AVAILABLE",
      startTime,
      tzShiftMinutes: tz,
      openedAt: wall("10:00").toISOString(),
      vacancy: { startLabel: "18h", dayLabel: "dom 29/11", endLabel: "23h" },
    }) as unknown as SupportCaseItem;

  it("whenLabel: às 17:30 de Manaus, a vaga das 18h começa em 30 min", () => {
    expect(whenLabel(item(60), manausAt("17:30"))).toBe("hoje 18h · em 30 min");
    expect(whenLabel(item(0), wall("17:30"))).toBe("hoje 18h · em 30 min");
    expect(whenLabel(item(undefined), wall("17:30"))).toBe("hoje 18h · em 30 min");
  });

  it("supportCaseDay: às 23:30 de Manaus (00:30 em Brasília) a vaga de hoje ainda é de hoje", () => {
    const now = manausAt("23:30");
    expect(supportCaseDay(item(60), now)).toBe("today");
    expect(supportCaseDay(item(0), now)).toBe("overdue");
  });
});

describe("fuso da vaga: lote", () => {
  it("momentLabel: pergunta de 14:00 em Manaus (15:00 em Brasília) sai 14h com desloc. 60", () => {
    const at = manausAt("14:00").toISOString();
    expect(momentLabel(at, "2026-11-29", 60)).toBe("14h");
    expect(momentLabel(at, "2026-11-29", 0)).toBe("15h");
    expect(momentLabel(at, "2026-11-29")).toBe("15h");
  });
});
