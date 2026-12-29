import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CycleDialog } from "./cycle-dialog";
import type { VipCycle } from "@/modules/admin/infrastructure/freela-vip-api";

const h = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), suggest: vi.fn() }));

const STORES = [
  { id: "c-l1", userId: "l1", name: "Coco Bambu Jundiaí", contactName: null, city: "Jundiaí", uf: "SP" },
  { id: "c-l2", userId: "l2", name: "Coco Bambu Campinas", contactName: null, city: "Campinas", uf: "SP" },
];
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({
  getContractorOptions: async () => ({ data: STORES, hasMore: false }),
}));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipCycleMutations: () => ({
    create: { mutate: h.create, isPending: false },
    update: { mutate: h.update, isPending: false },
  }),
  useVipRoleSuggestions: () => ({ mutate: h.suggest, isPending: false }),
}));

const CYCLE = {
  id: "c1",
  targetContractorUserId: "l1",
  contractorUserIds: ["l1", "l2"],
  targetOrganizationId: null,
  name: "Rodada rede",
  cities: ["Campinas"],
  roles: ["garcom"],
  targetVacancies: 30,
  invitesPerVacancy: 4,
  radiusKm: 25,
  backgroundJustification: null,
  startsAt: null,
  endsAt: null,
  linkOpen: true,
  enrollmentCap: null,
  slackPercent: 80,
  active: true,
  createdByAdminId: "a",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
} as VipCycle;

function openEdit(cycle: VipCycle = CYCLE) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <CycleDialog open cycle={cycle} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

function open() {
  const client = new QueryClient();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <CycleDialog open onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

/** Marca uma loja pelo seletor. */
async function pick(name: RegExp) {
  const field = screen.getByRole("combobox", { name: "Lojas do ciclo (Premium)" });
  fireEvent.focus(field);
  fireEvent.click(field);
  fireEvent.click(await screen.findByRole("option", { name }));
  fireEvent.keyDown(field, { key: "Escape" });
}

describe("CycleDialog (1+ lojas)", () => {
  afterEach(cleanup);
  beforeEach(() => {
    h.create.mockReset();
    h.update.mockReset();
    h.suggest.mockReset();
  });

  it("achado 2: na edição a loja principal fica travada e não dá para desmarcar", async () => {
    openEdit();
    const chosen = screen.getByRole("list", { name: "Lojas escolhidas" });
    expect(await within(chosen).findByRole("button", { name: /Tirar Coco Bambu Campinas/ })).toBeEnabled();
    expect(within(chosen).queryByRole("button", { name: /Tirar Coco Bambu Jundiaí/ })).not.toBeInTheDocument();
    expect(within(chosen).getByText("principal, não muda")).toBeInTheDocument();
    await pick(/Coco Bambu Jundiaí/);
    expect(within(chosen).getAllByRole("listitem")).toHaveLength(2);
  });

  it("achado 2: ao salvar a edição a principal segue na frente, mesmo com a ordem da API trocada", async () => {
    openEdit({ ...CYCLE, contractorUserIds: ["l2", "l1"] } as VipCycle);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0][0].input.targetContractorUserIds).toEqual(["l1", "l2"]);
  });

  it("achado 9: apagar a folga na edição manda null (volta ao padrão), não omite o campo", async () => {
    openEdit();
    fireEvent.change(screen.getByLabelText("Folga de convites em % (opcional)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0][0].input).toHaveProperty("slackPercent", null);
  });

  it("achado 9: na criação, folga vazia continua omitida", async () => {
    open();
    await pick(/Coco Bambu Jundiaí/);
    fireEvent.change(screen.getByLabelText("Nome do ciclo"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Cidades (separe por vírgula)"), { target: { value: "Campinas" } });
    fireEvent.change(screen.getByLabelText("Funções (slugs, separe por vírgula)"), { target: { value: "garcom" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0].slackPercent).toBeUndefined();
  });

  it("sem loja marcada pede para escolher", async () => {
    open();
    expect(screen.getByText("Selecione pelo menos uma loja.")).toBeInTheDocument();
  });

  it("cria o ciclo com todas as lojas marcadas, a primeira como principal", async () => {
    open();
    await pick(/Coco Bambu Campinas/);
    await pick(/Coco Bambu Jundiaí/);
    fireEvent.change(screen.getByLabelText("Nome do ciclo"), { target: { value: "Rodada rede" } });
    fireEvent.change(screen.getByLabelText("Cidades (separe por vírgula)"), { target: { value: "Campinas" } });
    fireEvent.change(screen.getByLabelText("Funções (slugs, separe por vírgula)"), { target: { value: "garcom" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({ targetContractorUserIds: ["l2", "l1"], name: "Rodada rede" }),
    );
    expect(h.create.mock.calls[0][0]).not.toHaveProperty("targetContractorUserId");
  });

  describe("rede: funções livres, sugestão e nota de corte", () => {
    async function fillBasics() {
      await pick(/Coco Bambu Jundiaí/);
      await pick(/Coco Bambu Campinas/);
      fireEvent.change(screen.getByLabelText("Nome do ciclo"), { target: { value: "VIP rede" } });
      fireEvent.change(screen.getByLabelText("Cidades (separe por vírgula)"), { target: { value: "Campinas" } });
    }

    it("Livre: sem função digitada salva com roles vazio", async () => {
      open();
      await fillBasics();
      expect(screen.getByText(/Informe ao menos uma função ou marque/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("switch", { name: "Livre (qualquer função)" }));
      expect(screen.getByLabelText("Funções (slugs, separe por vírgula)")).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
      await waitFor(() => expect(h.create).toHaveBeenCalled());
      expect(h.create.mock.calls[0][0].roles).toEqual([]);
    });

    it("um clique em Sugerir busca pelas lojas marcadas e preenche as funções mais abertas", async () => {
      h.suggest.mockImplementation((_stores: string[], opts: { onSuccess: (r: unknown) => void }) =>
        opts.onSuccess({
          days: 90,
          since: "2026-09-04T00:00:00Z",
          roles: [
            { role: "garcom", label: "Garçom", vacancies: 20 },
            { role: "cumim", label: "Cumim", vacancies: 12 },
          ],
          totalVacancies: 32,
          outsideCatalogVacancies: 0,
          explanation: "Nos últimos 90 dias as 2 lojas abriram 32 vagas; aqui estão as funções mais abertas (até 8).",
        }),
      );
      open();
      await fillBasics();
      fireEvent.click(screen.getByRole("button", { name: "Sugerir pelas vagas das lojas" }));
      expect(h.suggest.mock.calls[0][0]).toEqual(["l1", "l2"]);
      expect(screen.getByLabelText("Funções (slugs, separe por vírgula)")).toHaveValue("garcom, cumim");
      expect(screen.getByRole("status")).toHaveTextContent("Garçom (20), Cumim (12).");
      fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
      await waitFor(() => expect(h.create).toHaveBeenCalled());
      expect(h.create.mock.calls[0][0].roles).toEqual(["garcom", "cumim"]);
    });

    it("Sugerir fica desligado sem loja marcada", async () => {
      open();
      expect(screen.getByRole("button", { name: "Sugerir pelas vagas das lojas" })).toBeDisabled();
    });

    it("nota de corte do ciclo aceita vírgula na criação; vazia é omitida", async () => {
      open();
      await fillBasics();
      fireEvent.change(screen.getByLabelText("Funções (slugs, separe por vírgula)"), { target: { value: "garcom" } });
      fireEvent.change(screen.getByLabelText("Nota de corte do ciclo (opcional)"), { target: { value: "4,5" } });
      fireEvent.click(screen.getByRole("button", { name: /Criar|Salvar/ }));
      await waitFor(() => expect(h.create).toHaveBeenCalled());
      expect(h.create.mock.calls[0][0].minAverageRating).toBe(4.5);
    });

    it("nota de corte inválida bloqueia o salvar com a mensagem", async () => {
      open();
      await fillBasics();
      fireEvent.change(screen.getByLabelText("Nota de corte do ciclo (opcional)"), { target: { value: "4,55" } });
      expect(screen.getByText(/nota de corte deve ser de 0 a 5/)).toBeInTheDocument();
    });

    it("na edição: ciclo sem função abre como Livre; apagar a nota manda null (volta à da configuração)", async () => {
      openEdit({ ...CYCLE, roles: [], minAverageRating: 4.8 } as VipCycle);
      expect(screen.getByRole("switch", { name: "Livre (qualquer função)" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByLabelText("Nota de corte do ciclo (opcional)")).toHaveValue("4,8");
      fireEvent.change(screen.getByLabelText("Nota de corte do ciclo (opcional)"), { target: { value: "" } });
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(h.update).toHaveBeenCalled());
      expect(h.update.mock.calls[0][0].input).toHaveProperty("minAverageRating", null);
      expect(h.update.mock.calls[0][0].input.roles).toEqual([]);
    });
  });
});
