import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/contractor-settings-api", () => ({
  getContractorSettings: vi.fn(),
  getContractorSettingsHistory: vi.fn(),
  updateContractorSettings: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/billing-mode-api", () => ({
  getBillingModeSettings: vi.fn(),
  updateBillingMode: vi.fn(),
}));

import { toast } from "sonner";
import {
  getContractorSettings,
  getContractorSettingsHistory,
  updateContractorSettings,
  type ContractorSettingsView,
  type PaperworkOption,
  type SettingsHistoryEntry,
} from "@/modules/admin/infrastructure/contractor-settings-api";
import { getBillingModeSettings } from "@/modules/admin/infrastructure/billing-mode-api";
import { PreferencesDialog } from "./preferences-dialog";

const option = (key: PaperworkOption["key"], title: string, summary: string): PaperworkOption => ({
  key,
  title,
  summary,
  whatIs: "",
  whatFor: "",
  whenOn: "",
  whenOff: "",
  responsibility: "",
});

const OPTIONS: PaperworkOption[] = [
  option(
    "signedContractEnabled",
    "Contrato assinado",
    "Contrato entre a sua empresa e o freelancer em cada vaga; os dois assinam no app.",
  ),
  option(
    "rpaEnabled",
    "RPA (Recibo de Pagamento a Autônomo)",
    "Recibo de cada pagamento ao freelancer, com o INSS a recolher, emitido pela Freela em nome da sua empresa.",
  ),
  option(
    "inssRemindersEnabled",
    "Lembretes e relatório do INSS (eSocial)",
    "Avisos dos prazos do eSocial e da DCTFWeb e um relatório mensal pronto para o seu contador.",
  ),
];

const VIEW: ContractorSettingsView = {
  signedContractEnabled: true,
  rpaEnabled: true,
  inssRemindersEnabled: false,
  billingMode: "PREPAID",
  editable: true,
  readOnlyReason: null,
  updatedAt: "2026-10-10T17:32:00.000Z",
  updatedBy: "CONTRACTOR",
  options: OPTIONS,
};

/** 10/10 14:32 em Brasília: o dono desligou os lembretes do INSS pelo app. */
const INSS_OFF_BY_OWNER: SettingsHistoryEntry = {
  id: "h1",
  field: "inss_reminders_enabled",
  oldValue: "true",
  newValue: "false",
  actorKind: "CONTRACTOR",
  actorId: "u1",
  actorName: "João Dono",
  origin: "PROFILE",
  channel: "APP",
  reason: null,
  createdAt: "2026-10-10T17:32:00.000Z",
};

const REASON_ERROR = "Escreva o motivo (pelo menos 5 caracteres).";

function axiosError(status: number, code: string, message: string) {
  return { isAxiosError: true, response: { status, data: { error: { code, message } } } };
}

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <PreferencesDialog contractorUserId="u1" companyName="Bar do Zé" onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

const contractSwitch = () => screen.findByRole("switch", { name: /Contrato assinado/ });
const saveButton = () => screen.getByRole("button", { name: "Salvar burocracias" });
const reasonInput = () => screen.getByLabelText("Motivo da mudança (obrigatório)");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getContractorSettings).mockResolvedValue(VIEW);
  vi.mocked(getContractorSettingsHistory).mockResolvedValue([INSS_OFF_BY_OWNER]);
});

// Sem isto a tela de um teste sobra para o seguinte quando os arquivos rodam juntos.
afterEach(cleanup);

describe("PreferencesDialog — aba Burocracias", () => {
  it("três chaves com o resumo de cada uma", async () => {
    renderDialog();

    expect(screen.getByText("Documentos e cobrança · Bar do Zé")).toBeInTheDocument();
    expect(await contractSwitch()).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: /RPA/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: /Lembretes e relatório do INSS/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    for (const { summary } of OPTIONS) expect(screen.getByText(summary)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Valem para as vagas publicadas depois da mudança. Recibo, recibo do freelancer e nota fiscal da taxa sempre saem.",
      ),
    ).toBeInTheDocument();
  });

  it("com a Nota de Débito ligada na API: 'Nota de Débito, recibo do freelancer e nota fiscal da taxa sempre saem.'", async () => {
    vi.mocked(getContractorSettings).mockResolvedValue({
      ...VIEW,
      companyDocuments: { debitNote: true, paymentProof: true },
    });
    renderDialog();

    expect(
      await screen.findByText(
        "Valem para as vagas publicadas depois da mudança. Nota de Débito, recibo do freelancer e nota fiscal da taxa sempre saem.",
      ),
    ).toBeInTheDocument();
  });

  it("'Salvar burocracias' desabilitado sem mudança ou com motivo < 5", async () => {
    renderDialog();
    const contract = await contractSwitch();

    expect(saveButton()).toBeDisabled();
    fireEvent.change(reasonInput(), { target: { value: "Cliente pediu por e-mail" } });
    // Motivo bom, mas nada mudou.
    expect(saveButton()).toBeDisabled();

    fireEvent.click(contract);
    expect(contract).toHaveAttribute("aria-checked", "false");
    expect(saveButton()).toBeEnabled();

    fireEvent.change(reasonInput(), { target: { value: "  abc   " } });
    expect(saveButton()).toBeDisabled();

    // Voltar a chave ao valor salvo = nada mudou de novo.
    fireEvent.change(reasonInput(), { target: { value: "Cliente pediu por e-mail" } });
    fireEvent.click(contract);
    expect(saveButton()).toBeDisabled();
  });

  it("ao sair do campo curto: 'Escreva o motivo (pelo menos 5 caracteres).'", async () => {
    renderDialog();
    await contractSwitch();

    fireEvent.change(reasonInput(), { target: { value: "abc" } });
    expect(screen.queryByText(REASON_ERROR)).not.toBeInTheDocument();
    fireEvent.blur(reasonInput());
    expect(screen.getByText(REASON_ERROR)).toBeInTheDocument();
    expect(reasonInput()).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(reasonInput(), { target: { value: "Cliente pediu" } });
    expect(screen.queryByText(REASON_ERROR)).not.toBeInTheDocument();
  });

  it("422 REASON_REQUIRED aparece no campo", async () => {
    vi.mocked(updateContractorSettings).mockRejectedValue(
      axiosError(422, "REASON_REQUIRED", REASON_ERROR),
    );
    renderDialog();

    fireEvent.click(await contractSwitch());
    fireEvent.change(reasonInput(), { target: { value: "Motivo ok" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText(REASON_ERROR)).toBeInTheDocument();
    expect(reasonInput()).toHaveAttribute("aria-invalid", "true");
    expect(updateContractorSettings).toHaveBeenCalledWith("u1", {
      signedContractEnabled: false,
      reason: "Motivo ok",
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("linha 'Desligado pelo contratante em {dd/mm hh:mm} (app)' quando o updatedBy é o contratante", async () => {
    renderDialog();

    expect(
      await screen.findByText("Desligado pelo contratante em 10/10 14:32 (app)."),
    ).toBeInTheDocument();
  });

  it("salvar manda só o que mudou, com o motivo, e avisa o resumo", async () => {
    vi.mocked(updateContractorSettings).mockResolvedValue({ ...VIEW, signedContractEnabled: false });
    renderDialog();

    fireEvent.click(await contractSwitch());
    fireEvent.change(reasonInput(), { target: { value: "  Cliente pediu por e-mail  " } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Salvo. Contrato assinado: desligado."),
    );
    expect(updateContractorSettings).toHaveBeenCalledWith("u1", {
      signedContractEnabled: false,
      reason: "Cliente pediu por e-mail",
    });
    expect(reasonInput()).toHaveValue("");
    expect(saveButton()).toBeDisabled();
  });
});

/** Um save do admin grava uma linha por campo, com o mesmo instante e motivo. */
const ADMIN_SAVE: SettingsHistoryEntry[] = [
  {
    id: "h3",
    field: "signed_contract_enabled",
    oldValue: "true",
    newValue: "false",
    actorKind: "ADMIN",
    actorId: "a1",
    actorName: "Maria Souza",
    origin: "ADMIN",
    channel: "ADMIN",
    reason: "Contrato comercial assinado em 10/10",
    createdAt: "2026-10-11T18:20:00.000Z",
  },
  {
    id: "h2",
    field: "rpa_enabled",
    oldValue: "true",
    newValue: "false",
    actorKind: "ADMIN",
    actorId: "a1",
    actorName: "Maria Souza",
    origin: "ADMIN",
    channel: "ADMIN",
    reason: "Contrato comercial assinado em 10/10",
    createdAt: "2026-10-11T18:20:00.000Z",
  },
];

const SIGNUP_CHOICE: SettingsHistoryEntry = {
  id: "h0",
  field: "signed_contract_enabled",
  oldValue: null,
  newValue: "true",
  actorKind: "CONTRACTOR",
  actorId: "u1",
  actorName: "João Dono",
  origin: "SIGNUP",
  channel: "WEB",
  reason: null,
  createdAt: "2026-10-05T12:00:00.000Z",
};

describe("PreferencesDialog — aba Histórico", () => {
  it("Histórico: data, ator com nome e papel, origem/canal, de → para, motivo", async () => {
    vi.mocked(getContractorSettingsHistory).mockResolvedValue([
      ...ADMIN_SAVE,
      INSS_OFF_BY_OWNER,
      SIGNUP_CHOICE,
    ]);
    renderDialog();

    fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));

    expect(await screen.findByText("11/10/2026 15:20 · Maria Souza (admin)")).toBeInTheDocument();
    expect(screen.getByText("Contrato assinado: ligado → desligado")).toBeInTheDocument();
    expect(screen.getByText("RPA: ligado → desligado")).toBeInTheDocument();
    // As duas linhas do mesmo save ficam juntas, com o motivo uma vez só.
    expect(screen.getAllByText('Motivo: "Contrato comercial assinado em 10/10"')).toHaveLength(1);

    expect(
      screen.getByText("10/10/2026 14:32 · João Dono (contratante, dono) · app"),
    ).toBeInTheDocument();
    expect(screen.getByText("Lembretes do INSS: ligado → desligado")).toBeInTheDocument();

    expect(
      screen.getByText("05/10/2026 09:00 · João Dono (contratante, dono) · cadastro, web"),
    ).toBeInTheDocument();
    expect(screen.getByText("Contrato assinado: ligado (escolha do cadastro)")).toBeInTheDocument();
  });

  it("Histórico: 'Modo de cobrança: Pré-pago → Faturado semanal' e 'E-mail do financeiro: (vazio) → contas@…' com o motivo", async () => {
    const billingSave = (
      id: string,
      field: string,
      oldValue: string | null,
      newValue: string | null,
    ): SettingsHistoryEntry => ({
      id,
      field,
      oldValue,
      newValue,
      actorKind: "ADMIN",
      actorId: "admin-1",
      actorName: "Maria Souza",
      origin: "ADMIN",
      channel: "ADMIN",
      reason: "Contrato comercial assinado em 10/10",
      createdAt: "2026-10-11T18:20:00.000Z",
    });
    vi.mocked(getContractorSettingsHistory).mockResolvedValue([
      billingSave("b1", "billing_mode", "PREPAID", "INVOICED_7"),
      billingSave("b2", "billing_email", null, "contas@bardoze.com.br"),
      billingSave("b3", "contact_email", "antigo@bardoze.com.br", "novo@bardoze.com.br"),
    ]);
    renderDialog();

    fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));

    expect(await screen.findByText("11/10/2026 15:20 · Maria Souza (admin)")).toBeInTheDocument();
    expect(screen.getByText("Modo de cobrança: Pré-pago → Faturado semanal")).toBeInTheDocument();
    expect(
      screen.getByText("E-mail do financeiro: (vazio) → contas@bardoze.com.br"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("E-mail de contato: antigo@bardoze.com.br → novo@bardoze.com.br"),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Motivo: "Contrato comercial assinado em 10/10"')).toHaveLength(1);
  });

  it("vazio: 'Nenhuma mudança ainda. A empresa usa o padrão: tudo ligado e pré-pago.'", async () => {
    vi.mocked(getContractorSettingsHistory).mockResolvedValue([]);
    renderDialog();

    fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));

    expect(
      await screen.findByText(
        "Nenhuma mudança ainda. A empresa usa o padrão: tudo ligado e pré-pago.",
      ),
    ).toBeInTheDocument();
  });
});

describe("PreferencesDialog — aba Cobrança e chave desligada", () => {
  it("aba Cobrança renderiza a BillingTab (modo de cobrança com os quatro modos)", async () => {
    vi.mocked(getBillingModeSettings).mockResolvedValue({
      mode: "PREPAID",
      since: null,
      email: null,
      contactEmail: "contato@bardoze.com.br",
      editable: true,
      requirements: { missing: [] },
      appUsage: { lastAppDay: null },
      previews: {
        INVOICED_7: {
          period: { start: "2026-10-09", end: "2026-10-15" },
          closeDate: "2026-10-16",
          dueDate: "2026-10-19",
          blockFromDate: "2026-10-23",
        },
        INVOICED_15: {
          period: { start: "2026-10-01", end: "2026-10-15" },
          closeDate: "2026-10-16",
          dueDate: "2026-10-19",
          blockFromDate: "2026-10-23",
        },
        INVOICED_30: {
          period: { start: "2026-10-01", end: "2026-10-31" },
          closeDate: "2026-11-01",
          dueDate: "2026-11-04",
          blockFromDate: "2026-11-08",
        },
      },
      openPreview: null,
      extraordinaryInvoice: null,
    });
    renderDialog();
    await contractSwitch();

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Burocracias",
      "Cobrança",
      "Histórico",
    ]);
    fireEvent.click(screen.getByRole("tab", { name: "Cobrança" }));

    const panel = screen.getByRole("tabpanel");
    const group = await within(panel).findByRole("group", { name: "Modo de cobrança" });
    expect(within(group).getAllByRole("radio")).toHaveLength(4);
    expect(within(panel).getByRole("button", { name: "Salvar cobrança" })).toBeDisabled();
    expect(within(panel).queryByText("O modo de cobrança chega na próxima fase.")).not.toBeInTheDocument();
    expect(getBillingModeSettings).toHaveBeenCalledWith("u1");
  });

  it("readOnlyReason FEATURE_DISABLED: Burocracias mostra 'Disponível em breve', sem chaves; Histórico continua", async () => {
    vi.mocked(getContractorSettings).mockResolvedValue({
      ...VIEW,
      inssRemindersEnabled: true,
      editable: false,
      readOnlyReason: "FEATURE_DISABLED",
      updatedAt: null,
      updatedBy: null,
    });
    renderDialog();

    expect(await screen.findByText("Disponível em breve")).toBeInTheDocument();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Salvar burocracias" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Não conseguimos/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Histórico" }));
    expect(await screen.findByText("Lembretes do INSS: ligado → desligado")).toBeInTheDocument();
  });

  it("PATCH 404 FEATURE_DISABLED vira 'Disponível em breve', sem erro", async () => {
    vi.mocked(updateContractorSettings).mockRejectedValue(
      axiosError(404, "FEATURE_DISABLED", "A escolha de documentos e burocracias ainda não está disponível."),
    );
    renderDialog();

    fireEvent.click(await contractSwitch());
    fireEvent.change(reasonInput(), { target: { value: "Cliente pediu" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("Disponível em breve")).toBeInTheDocument();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
