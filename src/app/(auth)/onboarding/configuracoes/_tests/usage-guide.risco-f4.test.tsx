import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Risco trabalhista F4 (5, A12): a tela de configurações com a orientação de uso. */

const api = vi.hoisted(() => ({
  getOrientationSettings: vi.fn(),
  getOrientationSummary: vi.fn(),
  updateOrientationSettings: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/orientation-api", async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: true }) }));

import ConfiguracoesOnboardingPage from "../page";

const settings = {
  gateMode: "OFF",
  newSignupsSince: null,
  gateFixedJobs: false,
  defaultCapacity: 15,
  maxCapacity: 20,
  defaultDurationMin: 60,
  bookingClosesMinBefore: 60,
  maxChanges: 2,
  maxNoShows: 2,
  sessionsShown: 4,
  joinOpensMinBefore: 15,
  resultGraceMin: 30,
  convocationMinDays: 7,
  dailyMessageCap: 200,
  updatedAt: null,
  updatedByAdminName: null,
  gateWired: true,
};
const usageGuide = {
  enabled: true,
  version: { id: "v1", code: "2026-12-01", legalReviewPending: false },
  video: {
    url: "https://cdn.example/orientacao-2026-12.mp4",
    durationSec: 365,
    sizeMb: 40,
    captionsUrl: null,
    transcript: null,
  },
  attendanceResults: ["APPROVED", "NO_SHOW"],
};
const summary = {
  generatedAt: "2026-11-11T15:30:00.000Z",
  gateMode: "OFF",
  cutoff: "2026-11-11T15:30:00.000Z",
  cutoffStamped: false,
  freelancers: { active: 1000, approved: 40, rejected: 5, withoutGlobal: 10, pending: 955, pendingSinceCutoff: 7 },
  blockedByMode: { OFF: 5, NEW_ONLY: 12, ALL: 960 },
  booked: 0,
  queue: 955,
  nextSession: null,
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConfiguracoesOnboardingPage />
    </QueryClientProvider>,
  );
}

describe("Configurações com a orientação de uso (A12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getOrientationSummary.mockResolvedValue(summary);
  });

  it("sem usageGuide: 'Faltas até travar' continua e o bloco do vídeo não aparece", async () => {
    api.getOrientationSettings.mockResolvedValue(settings);
    renderPage();
    expect(await screen.findByLabelText("Faltas até travar")).toBeInTheDocument();
    expect(screen.queryByText("Vídeo da orientação")).not.toBeInTheDocument();
  });

  it("com usageGuide: as faltas máximas somem; vídeo (link, duração, tamanho) e versão só para leitura", async () => {
    api.getOrientationSettings.mockResolvedValue({ ...settings, usageGuide });
    renderPage();
    expect(await screen.findByText("Vídeo da orientação")).toBeInTheDocument();
    expect(screen.queryByLabelText("Faltas até travar")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o vídeo" })).toHaveAttribute(
      "href",
      "https://cdn.example/orientacao-2026-12.mp4",
    );
    expect(screen.getByText(/6 min 5 s · 40 MB/)).toBeInTheDocument();
    expect(screen.getByText("Versão das regras de uso")).toBeInTheDocument();
    expect(screen.getByText("01/12/2026")).toBeInTheDocument();
    // Só leitura: nada de campo para editar o vídeo ou a versão.
    expect(screen.queryByLabelText(/Vídeo da orientação/)).not.toBeInTheDocument();
  });
});
