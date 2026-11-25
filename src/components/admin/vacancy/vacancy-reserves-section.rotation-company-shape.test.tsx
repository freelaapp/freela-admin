import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VacancyReservesSection } from "./vacancy-reserves-section";
import type {
  VacancyReserveItem,
  VacancyReservePerson,
  VacancyReservesView,
} from "@/modules/admin/infrastructure/admin-api";

/**
 * Caminho raro dos suplentes do Admin (achado 1 da revisão final da F3): no ENFORCE, a visão da
 * empresa já põe `rotation: rotationWarnField(verdict)` nos cartões com aviso (api-freela
 * `vacancy-reserve.service.ts`, `addRotationView`). O `adminReservesView` troca pela forma do Admin
 * só quando o `forVacancy` devolve algo; se ele falha (mapa vazio) a linha chega com a forma da
 * EMPRESA: `{ level: 'WARN', window, withThis, limit, days, sumsStores }`, sem `mode`, `decision`,
 * `short`, `long` nem `used`. Antes da correção, `rotationBadge` lia `c.withThis` de `undefined`.
 */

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

/** O JSON de `rotationWarnField` (api-freela `domain/services/rotation-copy.ts`), campo a campo. */
const COMPANY_WARN = { level: "WARN", window: "LONG", withThis: 13, limit: 15, days: 30, sumsStores: null };

const companyRotation = COMPANY_WARN as unknown as VacancyReservePerson["rotation"];

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-10-31T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [
    {
      candidacyId: "c-bia",
      name: "Bia Lima",
      averageRating: 4.8,
      city: "Jundiaí",
      matchScore: 92,
      reserveId: "r-c-bia",
      position: 1,
      status: "HELD",
      designatedBy: "CONTRACTOR",
      rotation: companyRotation,
    } as VacancyReserveItem,
  ],
  candidates: [{ candidacyId: "c-davi", name: "Davi Melo", rotation: companyRotation }],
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

describe("VacancyReservesSection: `rotation` com a forma da EMPRESA (falha do forVacancy; achado 1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("OFF (sem `rotation`): nenhum selo", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: VIEW.chosen?.map((item) => ({ ...item, rotation: undefined })),
      candidates: [{ candidacyId: "c-davi", name: "Davi Melo" }],
    });
    renderSection();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
  });

  it("o suplente escolhido com a forma da empresa não quebra a seção e não ganha selo", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderSection();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
  });

  it("no 'Escolher suplentes', a opção com a forma da empresa segue habilitada e sem selo", async () => {
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, chosen: [] });
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: "Escolher suplentes no lugar da empresa" }));
    expect(screen.getByRole("checkbox", { name: "Davi Melo" })).toBeEnabled();
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
  });
});
