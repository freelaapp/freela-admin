import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CompatibleInviteSection } from "./compatible-invite-section";
import type { CompatibleFreelancer } from "@/modules/admin/infrastructure/vacancy-outreach-api";
import type { RotationView } from "@/modules/admin/infrastructure/rotation-api";

const api = vi.hoisted(() => ({ getCompatibleFreelancers: vi.fn(), sendCompatibleInvites: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/vacancy-outreach-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCompatibleFreelancers: api.getCompatibleFreelancers,
  sendCompatibleInvites: api.sendCompatibleInvites,
}));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: true }) }));
vi.mock("@/modules/admin/infrastructure/rotation-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getRotationSummary: vi.fn().mockResolvedValue({ mode: "ENFORCE", shadowSince: null, params: null, warnAt: null, sentence: null }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { toast } from "sonner";
import { brasiliaToday } from "@/modules/admin/application/rotation-presentation";

const GROUP = { key: "k", kind: "SINGLE", label: "Bar do Zé", cnpjRoot: null, stores: [{ contractorId: "c1", name: "Bar do Zé" }] };
const blocked: RotationView = {
  mode: "ENFORCE",
  level: "BLOCKED",
  decision: "BLOCK",
  window: "SHORT",
  short: { used: 3, withThis: 4, limit: 3, days: 7 },
  long: { used: 3, withThis: 4, limit: 15, days: 30 },
  employerGroup: GROUP,
  release: null,
  released: false,
  availableFrom: "2026-12-09",
};

function freela(userId: string, name: string, rotation?: RotationView): CompatibleFreelancer {
  return {
    userId,
    providerGlobalId: `pg-${userId}`,
    name,
    phone: "11999990000",
    city: "Jundiaí",
    distanceInKm: 2.5,
    matchScore: 90,
    averageRating: 4.8,
    totalCompletedServices: 12,
    ...(rotation ? { rotation } : {}),
  };
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CompatibleInviteSection vacancyId="vac-1" />
    </QueryClientProvider>,
  );
}

function renderSectionWithDay(vacancyDay: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CompatibleInviteSection vacancyId="vac-1" vacancyDay={vacancyDay} />
    </QueryClientProvider>,
  );
}

async function openList(candidates: CompatibleFreelancer[]) {
  api.getCompatibleFreelancers.mockResolvedValue({ vacancyId: "vac-1", template: "Oi, {nome}!", alreadyInvited: 0, candidates });
  renderSection();
  fireEvent.click(screen.getByRole("button", { name: /ver os 10 mais compatíveis/i }));
  await screen.findByText(candidates[0].name as string);
}

describe("CompatibleInviteSection: rodízio (F3, T27/A4)", () => {
  beforeEach(() => {
    api.getCompatibleFreelancers.mockReset();
    api.sendCompatibleInvites.mockReset();
    vi.mocked(toast.info).mockClear();
  });

  it("sem `rotation` (chave desligada): igual a hoje, todos marcados", async () => {
    await openList([freela("a", "Ana Lima"), freela("b", "Bruno Reis")]);
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
    expect(screen.getByRole("button", { name: /enviar convite para 2 freelas/i })).toBeEnabled();
  });

  it("ENFORCE no limite: linha desligada, fora da contagem e do envio", async () => {
    await openList([freela("a", "Ana Lima", blocked), freela("b", "Bruno Reis")]);
    const box = screen.getByLabelText("Convidar Ana Lima") as HTMLInputElement;
    expect(box).toBeDisabled();
    expect(box.checked).toBe(false);
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("No limite com esta empresa para esta vaga: já tem 3 em 7 dias");
    api.sendCompatibleInvites.mockResolvedValue({ sent: [{ userId: "b", name: "Bruno Reis" }], failed: [], skipped: 0 });
    fireEvent.click(screen.getByRole("button", { name: /enviar convite para 1 freela/i }));
    await waitFor(() => expect(api.sendCompatibleInvites).toHaveBeenCalledWith("vac-1", ["b"], "Oi, {nome}!"));
  });

  it("SHADOW: selo cinza e a pessoa continua marcada e enviável", async () => {
    await openList([freela("a", "Ana Lima", { ...blocked, mode: "SHADOW" }), freela("b", "Bruno Reis")]);
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("só contando");
    expect(screen.getByRole("button", { name: /enviar convite para 2 freelas/i })).toBeEnabled();
  });

  it("o resultado do envio diz quem o servidor pulou pelo limite", async () => {
    await openList([freela("a", "Ana Lima"), freela("b", "Bruno Reis")]);
    api.sendCompatibleInvites.mockResolvedValue({
      sent: [],
      failed: [],
      skipped: 0,
      skippedByRotation: [{ providerGlobalId: "pg-a", name: "Ana Lima" }],
    });
    fireEvent.click(screen.getByRole("button", { name: /enviar convite para 2 freelas/i }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("1 não foi convidado (limite de turnos com esta empresa): Ana Lima")),
    );
  });

  it("'Liberar com motivo' abre o diálogo da pessoa", async () => {
    await openList([freela("a", "Ana Lima", blocked)]);
    fireEvent.click(screen.getByRole("button", { name: "Liberar com motivo" }));
    expect(await screen.findByText("Liberar Ana em Bar do Zé?")).toBeInTheDocument();
  });

  it("a liberação abre valendo até o dia da vaga (senão não cobriria a vaga)", async () => {
    const day = brasiliaToday();
    api.getCompatibleFreelancers.mockResolvedValue({
      vacancyId: "vac-1",
      template: "Oi, {nome}!",
      alreadyInvited: 0,
      candidates: [freela("a", "Ana Lima", blocked)],
    });
    renderSectionWithDay(day);
    fireEvent.click(screen.getByRole("button", { name: /ver os 10 mais compatíveis/i }));
    await screen.findByText("Ana Lima");
    fireEvent.click(screen.getByRole("button", { name: "Liberar com motivo" }));
    expect(await screen.findByLabelText("Vale até")).toHaveValue(day);
  });
});
