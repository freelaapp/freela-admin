import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VacancyReservesSection } from "./vacancy-reserves-section";
import type { VacancyReservesView } from "@/modules/admin/infrastructure/admin-api";
import type { RotationView } from "@/modules/admin/infrastructure/rotation-api";

const api = vi.hoisted(() => ({
  getVacancyReserves: vi.fn(),
  adminOpenReserveCall: vi.fn(),
  adminCancelReserveCall: vi.fn(),
  adminReplaceReserves: vi.fn(),
  adminReinstateReserve: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
  adminOpenReserveCall: api.adminOpenReserveCall,
  adminCancelReserveCall: api.adminCancelReserveCall,
  adminReplaceReserves: api.adminReplaceReserves,
  adminReinstateReserve: api.adminReinstateReserve,
}));
vi.mock("@/app/(auth)/fila-do-suporte/_components/approve-on-behalf-dialog", () => ({
  ApproveOnBehalfDialog: () => null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const rot = (over: Partial<RotationView>): RotationView => ({
  mode: "ENFORCE",
  level: "OK",
  decision: "ALLOW",
  window: "LONG",
  short: { used: 0, withThis: 1, limit: 3, days: 7 },
  long: { used: 12, withThis: 13, limit: 15, days: 30 },
  employerGroup: null,
  release: null,
  released: false,
  availableFrom: null,
  ...over,
});

const reserva = (id: string, name: string, position: number, rotation?: RotationView) => ({
  candidacyId: id,
  name,
  averageRating: 4.8,
  city: "Jundiaí",
  matchScore: 92,
  reserveId: `r-${id}`,
  position,
  status: "HELD",
  designatedBy: "CONTRACTOR",
  ...(rotation ? { rotation } : {}),
});

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-10-31T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [reserva("c-bia", "Bia Lima", 1)],
  candidates: [],
  canChoose: true,
  canCall: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: { calls: [], principalChanges: [] },
};

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VacancyReservesSection vacancyId="v1" />
    </QueryClientProvider>,
  );
}

describe("VacancyReservesSection: rodízio (F3, A4)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sem `rotation` (chave desligada): nenhum selo novo", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderSection();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
  });

  it("suplente perto do limite ganha o selo âmbar", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [reserva("c-bia", "Bia Lima", 1, rot({ level: "WARN", decision: "WARN" }))],
    });
    renderSection();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("Perto do limite: com esta vaga, 13 de 15 em 30 dias");
  });

  it("no 'Escolher suplentes', quem está no limite fica desligado (ENFORCE) e quem só 'passaria' (SHADOW) não", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [],
      candidates: [
        { candidacyId: "c-davi", name: "Davi Melo", rotation: rot({ level: "BLOCKED", decision: "BLOCK", availableFrom: "2026-12-09" }) },
        {
          candidacyId: "c-eva",
          name: "Eva Dias",
          rotation: rot({ mode: "SHADOW", level: "BLOCKED", decision: "BLOCK" }),
        },
      ],
    });
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Escolher suplentes no lugar da empresa" }));
    expect(screen.getByRole("checkbox", { name: "Davi Melo" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Eva Dias" })).toBeEnabled();
    expect(screen.getAllByTestId("rotation-badge")).toHaveLength(2);
  });
});
