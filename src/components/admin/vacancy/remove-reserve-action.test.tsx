import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { RemoveReserveAction } from "./remove-reserve-action";
import type { VacancyReservesView } from "@/modules/admin/infrastructure/admin-api";

/**
 * "Desvincular suplente" (03/12, pedido do Denner depois da reclamação do Diego de 02/12): tira o
 * suplente pela TROCA DA LISTA (PUT de suplentes), com a lista relida na hora de confirmar.
 */
const api = vi.hoisted(() => ({
  getVacancyReserves: vi.fn(),
  adminReplaceReserves: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
  adminReplaceReserves: api.adminReplaceReserves,
}));

// O diálogo de quem autorizou tem testes próprios; aqui basta reenviar com uma autorização.
const AUTORIZACAO = { authorizedByUserId: "u1", channel: "CALL", note: "Carla pediu" };
vi.mock("@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog", () => ({
  SupportAuthorizationDialog: ({
    title,
    facts,
    onConfirm,
  }: {
    title: string;
    facts: string[];
    onConfirm: (a: unknown) => Promise<void>;
  }) => (
    <div role="dialog" aria-label="Quem da empresa autorizou">
      <p>{title}</p>
      {facts.map((f) => (
        <p key={f}>{f}</p>
      ))}
      <button type="button" onClick={() => void onConfirm(AUTORIZACAO)}>
        Confirmar autorização
      </button>
    </div>
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const linha = (id: string, name: string, position: number, status = "HELD") => ({
  candidacyId: id,
  name,
  reserveId: `r-${id}`,
  position,
  status,
  designatedBy: "CONTRACTOR",
});

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-12-03T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [linha("c-bia", "Bia Lima", 1), linha("c-cai", "Cai Rocha", 2)],
  candidates: [],
  canChoose: true,
  canCall: true,
  autoFill: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: { calls: [], principalChanges: [] },
};

const CHAMADA = { callId: "k1" } as VacancyReservesView["openCall"];

function axiosErro(status: number, code: string, message: string, details?: unknown) {
  return Object.assign(new Error(message), {
    isAxiosError: true,
    response: { status, data: { error: { code, message, details } } },
  });
}

function renderAcao(candidacyId = "c-bia", nome = "Bia Lima") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RemoveReserveAction vacancyId="v1" candidacyId={candidacyId} nome={nome} />
    </QueryClientProvider>,
  );
}

async function abrirETirar(nome = "Bia Lima") {
  fireEvent.click(await screen.findByRole("button", { name: `Desvincular suplente: ${nome}` }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Tirar da lista" }));
  return dialog;
}

describe("RemoveReserveAction: Desvincular suplente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminReplaceReserves.mockResolvedValue({ ...VIEW, chosen: [linha("c-cai", "Cai Rocha", 1)] });
  });

  it("botão à vista; a confirmação diz o que acontece (quem fica, titular, reposição, aviso)", async () => {
    renderAcao();
    const botao = await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" });
    expect(botao).toBeEnabled();
    expect(botao.className).toContain("min-h-11");
    fireEvent.click(botao);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Tirar Bia Lima da lista de suplentes?");
    expect(dialog).toHaveTextContent("A candidatura continua na vaga.");
    expect(dialog).toHaveTextContent("Ana Souza continua como titular.");
    expect(dialog).toHaveTextContent("Fica na lista: 1 Cai Rocha.");
    // "tenta": o preenchimento automático pode não achar ninguém (e aí a empresa não é avisada).
    expect(dialog).toHaveTextContent(
      "o sistema tenta pôr o próximo candidato na lista sozinho; se conseguir, a empresa recebe o aviso.",
    );
    expect(within(dialog).queryByTestId("suplentes-saem-junto")).toBeNull();
    expect(dialog).toHaveTextContent("Se Bia Lima já sabia que era suplente, recebe uma mensagem");
    // Quem fica na lista entra na ordem aprovada em nome da empresa: o aviso da troca automática.
    expect(within(dialog).getByTestId("reserve-auto-swap-notice")).toBeInTheDocument();
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
  });

  it("suplente 1 de 2: relê a lista e o PUT leva só o suplente 2", async () => {
    renderAcao();
    await abrirETirar();
    await waitFor(() => expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", ["c-cai"]));
    expect(api.adminReplaceReserves).toHaveBeenCalledTimes(1);
    // Releu na hora de confirmar (a primeira leitura é a do botão).
    expect(api.getVacancyReserves.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(toast.success).toHaveBeenCalledWith("Bia Lima saiu da lista de suplentes.");
  });

  it("suplente 2 de 2: o PUT leva só o suplente 1", async () => {
    renderAcao("c-cai", "Cai Rocha");
    await abrirETirar("Cai Rocha");
    await waitFor(() => expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", ["c-bia"]));
  });

  it("único suplente: o PUT vai com a lista vazia e a confirmação diz que a vaga fica sem suplente", async () => {
    const so = { ...VIEW, chosen: [linha("c-bia", "Bia Lima", 1)] };
    api.getVacancyReserves.mockResolvedValue(so);
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Agora a vaga fica sem suplente.");
    expect(within(dialog).queryByTestId("reserve-auto-swap-notice")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", []));
  });

  it("na releitura a pessoa já saiu: nada é mandado", async () => {
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, chosen: [linha("c-cai", "Cai Rocha", 1)] });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Bia Lima já não está na lista de suplentes."));
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
  });

  it("na releitura a lista mudou (outra pessoa entrou): nada é mandado", async () => {
    const umSo = { ...VIEW, chosen: [linha("c-bia", "Bia Lima", 1)] };
    api.getVacancyReserves.mockResolvedValue(umSo);
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [linha("c-bia", "Bia Lima", 1), linha("c-dan", "Dan Reis", 2)],
    });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("A lista de suplentes mudou agora há pouco. Confira e tente de novo."),
    );
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
  });

  it("na releitura abriu uma chamada: nada é mandado", async () => {
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, openCall: CHAMADA });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("chamada de suplente")));
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
  });

  it("chamada aberta: botão apagado, com o porquê, e sem diálogo", async () => {
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, openCall: CHAMADA });
    renderAcao();
    const botao = await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAccessibleDescription(
      "Há uma chamada de suplente em andamento. Espere a resposta ou cancele a chamada na seção Suplentes.",
    );
    fireEvent.click(botao);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("quem não está mais na lista: sem botão", async () => {
    renderAcao("c-zé", "Zé");
    await waitFor(() => expect(api.getVacancyReserves).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Desvincular suplente/ })).toBeNull();
  });

  it("422 SUPPORT_AUTHORIZATION_REQUIRED: abre quem autorizou e reenvia a MESMA lista com a autorização", async () => {
    api.adminReplaceReserves.mockRejectedValueOnce(
      axiosErro(422, "SUPPORT_AUTHORIZATION_REQUIRED", "Registre quem da empresa autorizou."),
    );
    renderAcao();
    await abrirETirar();
    const auth = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    expect(auth).toHaveTextContent("Tirar Bia Lima da lista de suplentes em nome da empresa?");
    expect(auth).toHaveTextContent("Fica na lista: 1 Cai Rocha.");
    fireEvent.click(within(auth).getByRole("button", { name: "Confirmar autorização" }));
    await waitFor(() =>
      expect(api.adminReplaceReserves).toHaveBeenLastCalledWith("v1", ["c-cai"], AUTORIZACAO),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Bia Lima saiu da lista de suplentes."));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a API recusa por causa de quem FICA: o erro diz o nome do outro suplente", async () => {
    api.adminReplaceReserves.mockRejectedValueOnce(
      axiosErro(409, "PROVIDER_SCHEDULE_CONFLICT", "Esta pessoa já foi escolhida para outro serviço no mesmo horário.", {
        candidacyId: "c-cai",
      }),
    );
    renderAcao();
    await abrirETirar();
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    const msg = vi.mocked(toast.error).mock.calls[0][0] as string;
    expect(msg).toContain("Não deu para tirar Bia Lima: Cai Rocha");
    expect(msg).toContain("já foi escolhida para outro serviço");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("outro erro: mostra a mensagem da API e fecha o diálogo (a lista relida pode ser outra)", async () => {
    api.adminReplaceReserves.mockRejectedValueOnce(
      axiosErro(409, "RESERVE_CALL_OPEN", "Um suplente foi chamado e ainda não respondeu. Espere a resposta para trocar."),
    );
    renderAcao();
    await abrirETirar();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Um suplente foi chamado e ainda não respondeu. Espere a resposta para trocar.",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("vagas iguais: quem é suplente só da outra vaga sai junto, e o diálogo avisa pelo nome", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      groupReserves: [
        { position: 1, name: "Bia Lima", providerGlobalId: null },
        { position: 2, name: "Cai Rocha", providerGlobalId: null },
        { position: 3, name: "Edu Paz", providerGlobalId: "p-edu" },
      ],
    });
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("suplentes-saem-junto")).toHaveTextContent(
      "Também sai da lista: Edu Paz. É suplente de outra vaga igual a esta (mesma empresa, função e horário)",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", ["c-cai"]));
  });

  it("na releitura entrou alguém na outra vaga igual (sairia junto sem aviso): nada é mandado", async () => {
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      groupReserves: [
        { position: 1, name: "Bia Lima", providerGlobalId: null },
        { position: 2, name: "Cai Rocha", providerGlobalId: null },
        { position: 3, name: "Edu Paz", providerGlobalId: null },
      ],
    });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("A lista de suplentes mudou agora há pouco. Confira e tente de novo."),
    );
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
  });

  it("a releitura falha: avisa, nada é mandado e o botão continua lá", async () => {
    renderAcao();
    fireEvent.click(await screen.findByRole("button", { name: "Desvincular suplente: Bia Lima" }));
    api.getVacancyReserves.mockRejectedValueOnce(axiosErro(503, "UNAVAILABLE", "Fora do ar."));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(api.adminReplaceReserves).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Desvincular suplente: Bia Lima" })).toBeInTheDocument();
  });

  it("autorização: relê antes de reenviar; com a lista mudada, não reenvia", async () => {
    api.adminReplaceReserves.mockRejectedValueOnce(
      axiosErro(422, "SUPPORT_AUTHORIZATION_REQUIRED", "Registre quem da empresa autorizou."),
    );
    renderAcao();
    await abrirETirar();
    const auth = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [linha("c-bia", "Bia Lima", 1), linha("c-dan", "Dan Reis", 2)],
    });
    fireEvent.click(within(auth).getByRole("button", { name: "Confirmar autorização" }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("A lista de suplentes mudou agora há pouco. Confira e tente de novo."),
    );
    expect(api.adminReplaceReserves).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
