import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Risco trabalhista F4 (5, A11): o detalhe do freelancer com a orientação de uso. */

const auth = vi.hoisted(() => ({ isSuperAdmin: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: () => true, isSuperAdmin: auth.isSuperAdmin }),
}));

const h = vi.hoisted(() => ({
  useOrientationProvider: vi.fn(),
  settings: vi.fn(),
  sessions: vi.fn(),
}));
vi.mock("@/modules/admin/application/use-orientation", () => ({
  useOrientationProvider: h.useOrientationProvider,
  useOrientationProviderAction: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useBookingLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useOrientationSessions: h.sessions,
  useOrientationSettings: h.settings,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { OrientationProviderSection } from "./orientation-provider-section";

const USAGE_GUIDE = {
  enabled: true,
  version: { id: "v1", code: "2026-12-01", legalReviewPending: false },
  video: { url: "https://x/v.mp4", durationSec: 365, sizeMb: 40, captionsUrl: null, transcript: null },
  attendanceResults: ["APPROVED", "NO_SHOW"],
};

const noGuide = {
  doneVia: null,
  rulesAcceptance: null,
  videoProgress: null,
  legacyRejected: null,
  lowPriority: { active: false, since: null },
};

function detail(over: Record<string, unknown> = {}) {
  return {
    providerGlobalId: "pg-1",
    profile: null,
    status: "PENDING",
    statusAt: "2026-11-24T17:05:00.000Z",
    approvedVia: null,
    noShows: 2,
    changes: 0,
    current: null,
    enrollments: [],
    events: [],
    guide: noGuide,
    ...over,
  };
}

const liveEnrollment = {
  id: "e1",
  sessionId: "s1",
  status: "APPROVED",
  origin: "APP",
  bookedAt: "2026-11-10T10:00:00.000Z",
  resultAt: "2026-11-12T13:00:00.000Z",
  notes: null,
  cancelledReason: null,
  session: { startsAt: "2026-11-12T12:00:00.000Z", endsAt: "2026-11-12T13:00:00.000Z", status: "FINISHED" },
};

function setup(data: unknown, usageGuide: unknown = USAGE_GUIDE) {
  h.useOrientationProvider.mockReturnValue({ data, isLoading: false, isError: false });
  h.settings.mockReturnValue({ data: { bookingClosesMinBefore: 120, ...(usageGuide ? { usageGuide } : {}) } });
  h.sessions.mockReturnValue({ data: [], isLoading: false });
  return render(<OrientationProviderSection providerGlobalId="pg-1" listStatus="PENDING" />);
}

describe("OrientationProviderSection com a orientação de uso (A11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isSuperAdmin = true;
  });

  it("situação 1: Pendente", () => {
    setup(detail());
    expect(screen.getByTestId("guide-situation")).toHaveTextContent("Pendente");
  });

  it("situação 2: viu o vídeo, com a versão das regras", () => {
    setup(
      detail({
        status: "APPROVED",
        approvedVia: "VIDEO",
        guide: {
          ...noGuide,
          doneVia: "VIDEO",
          videoProgress: { versionId: "v1", positionSec: 365, completedAt: "2026-11-24T17:05:00.000Z", mode: "VIDEO" },
          rulesAcceptance: {
            versionCode: "2026-12-01",
            via: "VIDEO",
            released: true,
            channel: "APP",
            acceptedAt: "2026-11-24T17:06:00.000Z",
            currentVersion: true,
          },
        },
      }),
    );
    expect(screen.getByTestId("guide-situation")).toHaveTextContent(
      "Viu o vídeo em 24/11 14h05 · regras aceitas (versão 01/12/2026)",
    );
    // Quem veio do vídeo não tem "Corrigir presença": a presença não decide nada (T31).
    expect(screen.queryByRole("button", { name: "Corrigir presença" })).not.toBeInTheDocument();
  });

  it("situação 3: participou ao vivo, com o aceite das regras; Corrigir presença aparece", () => {
    setup(
      detail({
        status: "APPROVED",
        approvedVia: "CLASS",
        enrollments: [liveEnrollment],
        guide: {
          ...noGuide,
          doneVia: "LIVE",
          rulesAcceptance: {
            versionCode: "2026-12-01",
            via: "CLASS",
            released: true,
            channel: "SITE",
            acceptedAt: "2026-11-12T14:00:00.000Z",
            currentVersion: true,
          },
        },
      }),
    );
    expect(screen.getByTestId("guide-situation")).toHaveTextContent(
      "Participou ao vivo em 12/11 · regras aceitas em 12/11",
    );
    expect(screen.getByRole("button", { name: "Corrigir presença" })).toBeInTheDocument();
  });

  it("situação 4: liberado pelo suporte, com quem e o motivo", () => {
    setup(
      detail({
        status: "APPROVED",
        approvedVia: "MANUAL",
        events: [
          {
            id: "ev1",
            action: "status_changed",
            actorType: "ADMIN",
            actorId: "a1",
            actorName: "Ana Lima",
            detail: { from: "PENDING", to: "APPROVED", via: "MANUAL", reason: "Já trabalhou com a gente" },
            createdAt: "2026-11-20T15:00:00.000Z",
          },
        ],
        guide: { ...noGuide, doneVia: "SUPPORT" },
      }),
    );
    expect(screen.getByTestId("guide-situation")).toHaveTextContent(
      'Liberado pelo suporte em 20/11/2026 por Ana Lima: "Já trabalhou com a gente"',
    );
  });

  it("situação 5: registro antigo (não liberado), baixa prioridade com a data em que sai", () => {
    setup(
      detail({
        status: "APPROVED",
        approvedVia: "MANUAL",
        guide: {
          ...noGuide,
          doneVia: "SUPPORT",
          legacyRejected: {
            releasedAt: "2026-12-01T12:00:00.000Z",
            rejectedAt: "2026-10-12T15:00:00.000Z",
            notes: null,
          },
          lowPriority: { active: true, since: "2026-12-01T12:00:00.000Z" },
        },
      }),
    );
    expect(screen.getByTestId("guide-situation")).toHaveTextContent(
      "Participou (registro antigo: não liberado em 12/10/2026) · baixa prioridade",
    );
    expect(screen.getByTestId("guide-low-priority")).toHaveTextContent(
      "Baixa prioridade: sim · desde 01/12 · motivo: orientação antiga (não liberado em 12/10) · sai em 01/03",
    );
  });

  it("participou ao vivo e falta confirmar as regras", () => {
    setup(detail({ status: "PENDING", enrollments: [liveEnrollment], guide: noGuide }));
    expect(screen.getByTestId("guide-situation")).toHaveTextContent("Participou, falta confirmar as regras");
  });

  it("com usageGuide, somem 'Permitir novo encontro' (o antigo 'Permitir nova aula') e 'Zerar faltas'", () => {
    setup(detail({ status: "REJECTED", noShows: 2 }));
    expect(screen.queryByRole("button", { name: /Permitir nov[oa]/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zerar faltas/ })).not.toBeInTheDocument();
  });

  it("sem usageGuide, os dois continuam (com o rótulo neutro)", () => {
    setup(detail({ status: "REJECTED", noShows: 2, guide: undefined }), null);
    expect(screen.getByRole("button", { name: "Permitir novo encontro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zerar faltas (2)" })).toBeInTheDocument();
    expect(screen.queryByTestId("guide-situation")).not.toBeInTheDocument();
  });

  it("'Liberar sem orientação' no lugar de 'Aprovar sem aula'", () => {
    setup(detail());
    expect(screen.getByRole("button", { name: "Liberar sem orientação" })).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/aula|reprovad|aprovad/i);
  });
});
