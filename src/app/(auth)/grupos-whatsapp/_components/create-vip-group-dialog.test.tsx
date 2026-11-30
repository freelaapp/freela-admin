import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VipStoreSummary } from "@/modules/admin/infrastructure/vip-groups-api";
import { CreateVipGroupDialog } from "./create-vip-group-dialog";

const api = vi.hoisted(() => ({ createVipGroup: vi.fn() }));

vi.mock("@/modules/admin/infrastructure/vip-groups-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createVipGroup: api.createVipGroup,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const loja = (contractorUserId: string, storeName: string, status: VipStoreSummary["status"]) =>
  ({ contractorUserId, storeName, status }) as VipStoreSummary;

const STORES = [
  loja("loja-1", "Outback Campinas", "NONE"),
  loja("loja-2", "Coco Bambu Jundiaí", "NONE"),
  loja("loja-3", "Coco Bambu Recife", "ACTIVE"),
];

function renderDialog(stores = STORES, onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CreateVipGroupDialog stores={stores} isLoading={false} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe("CreateVipGroupDialog", () => {
  beforeEach(() => {
    api.createVipGroup.mockReset();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("o corpo do diálogo rola (seletor + nome + admins não passam da tela)", () => {
    renderDialog();
    expect(screen.getByTestId("cvg-body").className).toContain("overflow-y-auto");
    expect(screen.getByTestId("cvg-body").className).toContain("max-h-[60vh]");
  });

  it("lista só as lojas Grandes Redes sem grupo, com busca", () => {
    renderDialog();
    expect(screen.getByRole("checkbox", { name: "Coco Bambu Jundiaí" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Outback Campinas" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Coco Bambu Recife" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filtrar lojas"), { target: { value: "outback" } });
    expect(screen.queryByRole("checkbox", { name: "Coco Bambu Jundiaí" })).not.toBeInTheDocument();
  });

  it("escolhe a loja e cria pelo ensure (idempotente)", async () => {
    api.createVipGroup.mockResolvedValue({
      group: { status: "ACTIVE", lastError: null },
      details: { warnings: [], description: "d", manualDescription: null, admins: [] },
    });
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole("checkbox", { name: "Coco Bambu Jundiaí" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar grupo VIP" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.createVipGroup).toHaveBeenCalledWith({ contractorUserIds: ["loja-2"], adminPhones: [] });
    expect(toast.success).toHaveBeenCalledWith("Grupo VIP criado com descrição e admins.");
  });

  it("admins extras: manda só os dígitos e bloqueia número inválido", async () => {
    api.createVipGroup.mockResolvedValue({
      group: { status: "ACTIVE", lastError: null },
      details: { warnings: [], description: "d", manualDescription: null, admins: [] },
    });
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Coco Bambu Jundiaí" }));

    fireEvent.change(screen.getByLabelText("Números admins (opcional)"), { target: { value: "123" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Número inválido: 123");
    expect(screen.getByRole("button", { name: "Criar grupo VIP" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Números admins (opcional)"), {
      target: { value: "(11) 98888-7777, 11977776666" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar grupo VIP" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.createVipGroup).toHaveBeenCalledWith({
      contractorUserIds: ["loja-2"],
      adminPhones: ["11988887777", "11977776666"],
    });
  });

  it("várias lojas: a ordem marcada vale (a primeira é a principal) e o nome digitado vai junto", async () => {
    api.createVipGroup.mockResolvedValue({
      group: { status: "ACTIVE", lastError: null },
      details: { warnings: [], description: "d", manualDescription: null, admins: [] },
    });
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Outback Campinas" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Coco Bambu Jundiaí" }));
    expect(screen.getByText(/Grupo de 2 lojas/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome do grupo (opcional)"), { target: { value: "VIP Rede" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar grupo VIP" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.createVipGroup).toHaveBeenCalledWith({
      contractorUserIds: ["loja-1", "loja-2"],
      adminPhones: [],
      groupName: "VIP Rede",
    });
  });

  it("sem nenhuma loja marcada o botão fica desligado", () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Criar grupo VIP" })).toBeDisabled();
  });

  it("WhatsApp recusou a descrição: o diálogo fica aberto com o texto para copiar", async () => {
    api.createVipGroup.mockResolvedValue({
      group: { status: "ACTIVE", lastError: null },
      details: {
        warnings: ["Não consegui trocar a descrição do grupo."],
        description: "Texto pronto",
        manualDescription: "Texto pronto",
        admins: [],
      },
    });
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Coco Bambu Jundiaí" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar grupo VIP" }));

    expect(await screen.findByText("Grupo criado, falta um passo à mão")).toBeInTheDocument();
    expect(screen.getByLabelText("Descrição para colar no grupo")).toHaveValue("Texto pronto");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("422 fora do plano: mostra a mensagem da API e fica aberto", async () => {
    api.createVipGroup.mockRejectedValue(
      Object.assign(new Error("Request failed"), {
        isAxiosError: true,
        response: {
          status: 422,
          data: { error: { code: "STORE_NOT_ENTERPRISE", message: "A loja não está no plano Grandes Redes." } },
        },
      }),
    );
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole("checkbox", { name: "Outback Campinas" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar grupo VIP" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("A loja não está no plano Grandes Redes."));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sem loja sem grupo: avisa e não deixa confirmar", () => {
    renderDialog([loja("loja-3", "Coco Bambu Recife", "ACTIVE")]);
    expect(screen.getByText("Nenhuma loja Grandes Redes sem grupo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar grupo VIP" })).toBeDisabled();
  });
});
