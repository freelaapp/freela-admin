import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ board: vi.fn(), cards: vi.fn(), page: vi.fn(), one: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "v1" }) }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/fixed-jobs-api", async (orig) => ({
  ...(await orig<object>()),
  getFixedJobReach: async () => ({ city: null, uf: null, semCoordenada: false, alcance: 0, doCargo: 0 }),
  getFixedJobKanban: h.board,
  getFixedJobKanbanCards: h.cards,
  getFixedJobApplicationsPage: h.page,
  getFixedJobApplication: h.one,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import VagaFixaCandidatosPage from "../page";

const person = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, fixedJobPostId: "v1", providerUserId: "u", providerGlobalId: "g", applicantName: name,
  applicantEmail: null, applicantPhone: null, message: null, curriculumSnapshot: null, curriculumPdfUrl: null,
  curriculumPdfName: null, status: "ACTIVE", rejectedAt: null, createdAt: "2026-12-20T12:00:00.000Z",
  provider: null, ...over,
});
const card = (id: string, name: string) =>
  person(id, name, { kanbanStage: "INTERVIEW", kanbanStageAt: null, matchScore: null, matchBreakdown: null, matchedAt: null, needsManualReview: false });
const board = {
  post: { id: "v1", title: "Vaga", role: "Cumim", category: null, companyName: "Bar", location: "Osasco", status: "OPEN", createdAt: "2026-12-01T00:00:00.000Z" },
  columns: [{ stage: "INTERVIEW", title: "Entrevista", count: 87, cards: [card("a", "Ana")], nextCursor: "c1" }],
  totalApplications: 87, rejectedCount: 3, needsManualReviewCount: 0,
};

describe("Candidatos da vaga fixa, em páginas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.board.mockResolvedValue(board);
    h.cards.mockResolvedValue({ data: [card("b", "Bia")], page: { limit: 50, nextCursor: null } });
    h.page.mockResolvedValue({
      data: [person("a", "Ana", { provider: { avatarUrl: null, hasCurriculum: true, hasVideo: false } })],
      page: { limit: 50, nextCursor: null },
      total: { value: 87, approx: false },
    });
    h.one.mockResolvedValue(person("a", "Ana", { provider: { avatarUrl: null, presentationVideoUrl: null, professionalCurriculum: { skills: "Atende bem" } } }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VagaFixaCandidatosPage />
      </QueryClientProvider>,
    );
  });
  afterEach(cleanup);

  it("quadro: a coluna mostra o total do servidor e 'Carregar mais' traz o resto", async () => {
    const column = await screen.findByRole("region", { name: "Entrevista: 87" });
    fireEvent.click(within(column).getByRole("button", { name: "Carregar mais" }));
    expect(await within(column).findByText("Bia")).toBeInTheDocument();
    expect(within(column).getByText("Ana")).toBeInTheDocument();
    // Cabeçalho vem do quadro: total = ativas + recusadas.
    expect(screen.getByText("90 candidatura(s)")).toBeInTheDocument();
    expect(h.cards).toHaveBeenCalledWith("v1", "INTERVIEW", "c1");
  });

  it("lista: situação e nome vão para a API; o currículo vem só ao abrir o perfil", async () => {
    await screen.findByRole("region", { name: "Entrevista: 87" });
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    await screen.findByRole("button", { name: "Ver perfil" });
    expect(h.page).toHaveBeenCalledWith({ postId: "v1", limit: 50, status: "ACTIVE" });
    expect(screen.getByRole("radio", { name: "Negados (3)" })).toBeInTheDocument();
    expect(h.one).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ver perfil" }));
    expect(await screen.findByText("Atende bem")).toBeInTheDocument();
    expect(h.one).toHaveBeenCalledWith("a");
    fireEvent.change(screen.getByLabelText("Buscar candidato"), { target: { value: "bia" } });
    await waitFor(() => expect(h.page).toHaveBeenCalledWith({ postId: "v1", limit: 50, status: "ACTIVE", q: "bia" }));
  });
});
