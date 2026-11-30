import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PreselectedTab } from "./preselected-tab";
import type { VipCycle } from "@/modules/admin/infrastructure/freela-vip-api";

const h = vi.hoisted(() => ({ data: null as unknown, send: vi.fn() }));

vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipPreselected: () => ({ data: h.data, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() }),
  useSendVipInvites: () => ({ mutate: h.send, isPending: false }),
}));

const cycle = { id: "c1", targetVacancies: 12, invitesPerVacancy: 4 } as unknown as VipCycle;

const base = (id: string, name: string) => ({
  providerGlobalId: id, userId: null, name, city: "São Paulo", distanceKm: 3, roles: ["Garçom"],
  completenessScore: 80, hasCleanHistory: true, totalCompletedServices: 5, recentCompletedServices: 1,
  hasWhatsappPhone: true, hasAvatar: true,
});
const scored = (id: string, name: string, score: number, rank: number, within: boolean) => ({
  ...base(id, name), score, rank, withinBudget: within,
  indicators: [
    { key: "rating", label: "Nota média recebida", weight: 25, fraction: 0.96, points: 24, valueLabel: "4,8",
      calculation: "Nota 4,8 = média de 11 avaliações; 4,8 ÷ 5.", source: "Avaliações dadas pelas empresas." },
  ],
});

describe("PreselectedTab", () => {
  beforeEach(() => h.send.mockReset());

  it("v2: mostra a conta vagas + folga, a nota e abre a conta de cada indicador com a fonte", () => {
    h.data = {
      version: 2, total: 2, invitesBudget: 18, invitesFormula: "12 vagas + 50% = 18 convites", alreadyInvited: 0,
      candidates: [scored("a", "Ana", 82.5, 1, true), scored("b", "Bia", 40, 2, true)],
    };
    render(<PreselectedTab cycle={cycle} />);
    expect(screen.getByText(/12 vagas \+ 50% = 18 convites/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "82,5" })).toBeInTheDocument();
    expect(screen.queryByText(/média de 11 avaliações/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "82,5" }));
    expect(screen.getAllByText("Nota 4,8 = média de 11 avaliações; 4,8 ÷ 5.").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Fonte: Avaliações dadas pelas empresas/).length).toBeGreaterThan(0);
  });

  it("v2: 'selecionar' pega só o que cabe na conta e o admin ainda pode tirar e pôr gente", () => {
    h.data = {
      version: 2, total: 3, invitesBudget: 2, invitesFormula: "1 vaga + 100% = 2 convites", alreadyInvited: 0,
      candidates: [scored("a", "Ana", 90, 1, true), scored("b", "Bia", 80, 2, true), scored("c", "Cris", 70, 3, false)],
    };
    render(<PreselectedTab cycle={cycle} />);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar os 2 primeiros" }));
    expect(screen.getByRole("button", { name: /Enviar convites \(2\)/ })).toBeEnabled();
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar candidato Bia" })[0]);
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar candidato Cris" })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Enviar convites \(2\)/ }));
    expect(h.send.mock.calls[0][0].sort()).toEqual(["a", "c"]);
  });

  it("sem a chave (resposta antiga): sem coluna de nota e com a conta antiga", () => {
    h.data = { total: 1, invitesBudget: 48, alreadyInvited: 0, candidates: [base("a", "Ana")] };
    render(<PreselectedTab cycle={cycle} />);
    expect(screen.getByText(/12 vagas × 4/)).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Nota" })).not.toBeInTheDocument();
  });
});
