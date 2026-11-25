import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CompatibleInviteSection } from "./compatible-invite-section";
import type { CompatibleFreelancer } from "@/modules/admin/infrastructure/vacancy-outreach-api";

/**
 * A prévia do "Convidar compatíveis" com o `rotation` que a API manda DE VERDADE: a forma mínima da
 * porta `ROTATION_INVITE_FILTER` (api-freela `common/vacancy-outreach/ports/rotation-invite-filter.port.ts`
 * e `rotation-invite-filter.adapter.ts`), com os números da janela que pesa soltos e SEM `level`,
 * `short`, `long`, `employerGroup` nem `release`. Antes da correção, `rotationBadge` lia
 * `windowCount(rotation).withThis` de `undefined` e a página Vagas caía (achado 1 da revisão final da F3).
 */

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

/** O JSON da porta, campo a campo, como o adaptador monta (`out.set(person, { mode, decision, ... })`). */
const PORT = {
  shadowBlock: {
    mode: "SHADOW",
    decision: "BLOCK",
    released: false,
    window: "LONG",
    used: 15,
    withThis: 16,
    limit: 15,
    days: 30,
    availableFrom: "2026-12-12",
  },
  enforceBlock: {
    mode: "ENFORCE",
    decision: "BLOCK",
    released: false,
    window: "SHORT",
    used: 3,
    withThis: 4,
    limit: 3,
    days: 7,
    availableFrom: "2026-12-09",
  },
  enforceWarn: {
    mode: "ENFORCE",
    decision: "WARN",
    released: false,
    window: "LONG",
    used: 11,
    withThis: 12,
    limit: 15,
    days: 30,
    availableFrom: null,
  },
  enforceAllow: {
    mode: "ENFORCE",
    decision: "ALLOW",
    released: false,
    window: null,
    used: 1,
    withThis: 2,
    limit: 15,
    days: 30,
    availableFrom: null,
  },
} as const;

function freela(userId: string, name: string, rotation?: unknown): CompatibleFreelancer {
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
    ...(rotation ? { rotation: rotation as CompatibleFreelancer["rotation"] } : {}),
  };
}

async function openList(candidates: CompatibleFreelancer[]) {
  api.getCompatibleFreelancers.mockResolvedValue({ vacancyId: "vac-1", template: "Oi, {nome}!", alreadyInvited: 0, candidates });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CompatibleInviteSection vacancyId="vac-1" vacancyDay="2026-12-01" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /ver os 10 mais compatíveis/i }));
  await screen.findByText(candidates[0].name as string);
}

describe("CompatibleInviteSection: rodízio com a forma mínima da porta (F3, T27; achado 1)", () => {
  beforeEach(() => {
    api.getCompatibleFreelancers.mockReset();
    api.sendCompatibleInvites.mockReset();
  });

  it("OFF (sem `rotation`): igual a hoje, todos marcados e nenhum selo", async () => {
    await openList([freela("a", "Ana Lima"), freela("b", "Bruno Reis")]);
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /enviar convite para 2 freelas/i })).toBeEnabled();
  });

  it("SHADOW + BLOCK: renderiza o selo cinza com os números soltos e não trava ninguém", async () => {
    await openList([freela("a", "Ana Lima", PORT.shadowBlock), freela("b", "Bruno Reis")]);
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent(
      "Passaria do limite: com esta vaga, seriam 16 turnos em 30 dias (limite 15; só contando)",
    );
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /enviar convite para 2 freelas/i })).toBeEnabled();
  });

  it("ENFORCE + BLOCK: linha desligada, fora do envio, e sem 'Liberar com motivo' que não faria nada (sem empresa)", async () => {
    await openList([freela("a", "Ana Lima", PORT.enforceBlock), freela("b", "Bruno Reis")]);
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent(
      "No limite com esta empresa para esta vaga: já tem 3 em 7 dias · pode voltar a partir de 09/12",
    );
    const box = screen.getByLabelText("Convidar Ana Lima") as HTMLInputElement;
    expect(box).toBeDisabled();
    expect(box.checked).toBe(false);
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
    api.sendCompatibleInvites.mockResolvedValue({ sent: [{ userId: "b", name: "Bruno Reis" }], failed: [], skipped: 0 });
    fireEvent.click(screen.getByRole("button", { name: /enviar convite para 1 freela$/i }));
    await waitFor(() => expect(api.sendCompatibleInvites).toHaveBeenCalledWith("vac-1", ["b"], "Oi, {nome}!"));
  });

  it("ENFORCE + WARN: selo âmbar com a conta da API e a pessoa segue enviável", async () => {
    await openList([freela("a", "Ana Lima", PORT.enforceWarn)]);
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("Perto do limite: com esta vaga, 12 de 15 em 30 dias");
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
    expect(screen.getByRole("button", { name: /enviar convite para 1 freela$/i })).toBeEnabled();
  });

  it("ENFORCE + ALLOW (janela nula): nenhum selo, linha como hoje", async () => {
    await openList([freela("a", "Ana Lima", PORT.enforceAllow)]);
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
  });

  it("forma desconhecida (sem números): não quebra e não mostra selo", async () => {
    await openList([freela("a", "Ana Lima", { mode: "ENFORCE", decision: "BLOCK", released: false, window: "SHORT" })]);
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Convidar Ana Lima")).toBeEnabled();
  });
});
