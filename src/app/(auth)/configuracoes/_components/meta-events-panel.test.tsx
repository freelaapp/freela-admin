import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MetaEventsPanel } from "./meta-events-panel";

const api = vi.hoisted(() => ({
  fetchNotificationEvents: vi.fn(),
  setNotificationEvent: vi.fn(),
  submitNotificationTemplate: vi.fn(),
  sendNotificationTest: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/notification-events-api", async (orig) => ({ ...(await orig<object>()), ...api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// A API só aceita mudança de super-admin; os testes de ação rodam como super-admin.
const auth = vi.hoisted(() => ({ isSuperAdmin: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => auth }));

const mockEvents = (events: unknown[], legacyCut = { enabled: false, updatedAt: null, updatedBy: null }) =>
  api.fetchNotificationEvents.mockResolvedValue({ events, legacyCut });

const row = (over: object = {}) => ({
  eventKey: "W01_VAGA_APROVADA",
  label: "Aprovado na vaga (confirme)",
  audience: "provider",
  metaEnabled: false,
  updatedAt: null,
  template: { name: "vaga_aprovada_confirmar_v1", status: "APPROVED", category: "UTILITY", rejectedReason: null },
  categoryWarning: false,
  last7Days: { sent: 12, delivered: 11, read: 9, failed: 0 },
  ...over,
});

function apiError(message: string) {
  const err = new AxiosError("fail");
  err.response = { data: { error: { code: "X", message } } } as AxiosError["response"];
  return err;
}

/** Toda linha do mock nasce com a Meta desligada e cai em "Mais": a busca junta grupos e "Mais" numa lista só. */
async function mostrarLinha(texto: string) {
  fireEvent.change(await screen.findByLabelText("Buscar mensagem"), { target: { value: texto } });
}

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MetaEventsPanel /></QueryClientProvider>);
}

describe("MetaEventsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isSuperAdmin = true;
    window.history.replaceState({}, "", "/");
  });

  it("não é super-admin: card só leitura, tudo travado com a dica, e nada é enviado", async () => {
    auth.isSuperAdmin = false;
    mockEvents(
      [
        row(),
        row({
          eventKey: "W02",
          label: "Modelo recusado",
          template: { name: "y", status: "REJECTED", category: null, rejectedReason: "INVALID_FORMAT" },
        }),
      ],
      { enabled: false, updatedAt: null, updatedBy: null },
    );
    renderCard();
    await mostrarLinha("W0");

    // Continua vendo a situação e os números (o GET segue aberto).
    expect(await screen.findByText("Aprovado na vaga: confirme")).toBeInTheDocument();
    expect(screen.getAllByText(/12 saíram · 11 entregues/)).toHaveLength(2);
    expect(screen.getByRole("note")).toHaveTextContent("Só leitura. Só super administradores podem mudar.");

    const aviso = screen.getByRole("switch", { name: /Aprovado na vaga/ });
    fireEvent.click(screen.getByRole("button", { name: /Corte do WhatsApp antigo/ }));
    const corte = await screen.findByRole("switch", { name: "Cortar WhatsApp antigo" });
    const enviarModelo = screen.getByRole("button", { name: "Enviar para aprovação" });
    const teste = screen.getByRole("button", { name: /Enviar teste de/ });
    for (const el of [aviso, corte, enviarModelo, teste]) {
      expect(el).toBeDisabled();
      expect(el).toHaveAttribute("title", "Só super administradores podem mudar.");
    }

    fireEvent.click(aviso);
    fireEvent.click(enviarModelo);
    fireEvent.click(corte);
    expect(api.setNotificationEvent).not.toHaveBeenCalled();
    expect(api.submitNotificationTemplate).not.toHaveBeenCalled();
    expect(screen.queryByText("Ligar o corte do WhatsApp antigo?")).not.toBeInTheDocument();
  });

  it("super-admin: sem a faixa de só leitura", async () => {
    mockEvents([row()]);
    renderCard();
    await mostrarLinha("W01");
    expect(await screen.findByRole("switch", { name: /Aprovado na vaga/ })).toBeEnabled();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("mostra o aviso, a situação do modelo e os números", async () => {
    mockEvents([row()]);
    renderCard();
    await mostrarLinha("W01");
    expect(await screen.findByText("Aprovado na vaga: confirme")).toBeInTheDocument();
    // O código (W01) e o nome do modelo na Meta, para achar o aviso quando citado.
    expect(screen.getByText("W01")).toBeInTheDocument();
    expect(screen.getByText(row().template.name)).toBeInTheDocument();
    expect(screen.getByText("Aprovado")).toBeInTheDocument();
    expect(screen.getByText(/12 saíram · 11 entregues · 9 lidas · 0 recusadas/)).toBeInTheDocument();
  });

  it("liga o aviso", async () => {
    mockEvents([row()]);
    api.setNotificationEvent.mockResolvedValue(undefined);
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("switch", { name: /Aprovado na vaga/ }));
    await waitFor(() => expect(api.setNotificationEvent).toHaveBeenCalledWith("W01_VAGA_APROVADA", true));
  });

  it("interruptor desabilitado quando o modelo não foi aprovado", async () => {
    mockEvents([row({ template: { name: "x", status: "PENDING", category: null, rejectedReason: null } })]);
    renderCard();
    await mostrarLinha("W01");
    expect(await screen.findByRole("switch", { name: /Aprovado na vaga/ })).toBeDisabled();
    expect(screen.getByText("Em análise na Meta")).toBeInTheDocument();
  });

  it("mostra o motivo da recusa e o botão de enviar para aprovação", async () => {
    mockEvents([row({ template: { name: "x", status: "REJECTED", category: null, rejectedReason: "INVALID_FORMAT" } })]);
    api.submitNotificationTemplate.mockResolvedValue(undefined);
    renderCard();
    await mostrarLinha("W01");
    expect(await screen.findByText(/INVALID_FORMAT/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar para aprovação" }));
    await waitFor(() => expect(api.submitNotificationTemplate).toHaveBeenCalledWith("W01_VAGA_APROVADA"));
  });

  it("recarrega a lista depois de enviar para aprovação", async () => {
    const legacyCut = { enabled: false, updatedAt: null, updatedBy: null };
    api.fetchNotificationEvents
      .mockResolvedValueOnce({ events: [row({ template: { name: "x", status: "MISSING", category: null, rejectedReason: null } })], legacyCut })
      .mockResolvedValue({ events: [row({ template: { name: "x", status: "PENDING", category: null, rejectedReason: null } })], legacyCut });
    api.submitNotificationTemplate.mockResolvedValue(undefined);
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("button", { name: "Enviar para aprovação" }));
    await waitFor(() => expect(api.fetchNotificationEvents).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Em análise na Meta")).toBeInTheDocument();
  });

  it("mostra na notificação a mensagem de erro da API ao enviar para aprovação", async () => {
    mockEvents([row({ template: { name: "x", status: "MISSING", category: null, rejectedReason: null } })]);
    api.submitNotificationTemplate.mockRejectedValue(apiError("A Meta recusou: nome inválido"));
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("button", { name: "Enviar para aprovação" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("A Meta recusou: nome inválido"));
  });

  it("envia o teste pelo diálogo, com o telefone como foi digitado, e mostra o motivo se não saiu", async () => {
    mockEvents([row()]);
    api.sendNotificationTest.mockRejectedValue(apiError("Número sem consentimento"));
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("button", { name: /Enviar teste de/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Enviar teste de “Aprovado na vaga: confirme”/)).toBeInTheDocument();
    const confirmar = within(dialog).getByRole("button", { name: /^Enviar teste/ });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Seu WhatsApp (com DDD)"), { target: { value: "(11) 98888-7777" } });
    expect(within(dialog).getByRole("button", { name: "Enviar teste para (11) 98888-7777" })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar teste para (11) 98888-7777" }));
    await waitFor(() => expect(api.sendNotificationTest).toHaveBeenCalledWith("W01_VAGA_APROVADA", "(11) 98888-7777"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Número sem consentimento"));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Número sem consentimento");
  });

  it("teste enviado fecha o diálogo e o número fica guardado para o próximo teste", async () => {
    mockEvents([row()]);
    api.sendNotificationTest.mockResolvedValue(undefined);
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("button", { name: /Enviar teste de/ }));
    fireEvent.change(await screen.findByLabelText("Seu WhatsApp (com DDD)"), { target: { value: "(11) 98888-7777" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar teste para (11) 98888-7777" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Teste enviado."));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Enviar teste de/ }));
    expect(await screen.findByLabelText("Seu WhatsApp (com DDD)")).toHaveValue("(11) 98888-7777");
  });

  it("o corpo do diálogo de teste tem altura limitada com rolagem", async () => {
    mockEvents([row()]);
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("button", { name: /Enviar teste de/ }));
    const body = (await screen.findByLabelText("Seu WhatsApp (com DDD)")).parentElement!;
    expect(body.className).toContain("max-h-[55vh]");
    expect(body.className).toContain("overflow-y-auto");
  });

  it("ligar avisa com Desfazer por 5 s, e Desfazer chama a rota de novo com o valor anterior", async () => {
    mockEvents([row()]);
    api.setNotificationEvent.mockResolvedValue(undefined);
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("switch", { name: /Aprovado na vaga/ }));
    await waitFor(() => expect(api.setNotificationEvent).toHaveBeenCalledWith("W01_VAGA_APROVADA", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [texto, opcoes] = toast.success.mock.calls.at(-1)!;
    expect(texto).toBe("“Aprovado na vaga: confirme” agora sai pelo WhatsApp oficial.");
    expect(opcoes.duration).toBe(5000);
    expect(opcoes.action.label).toBe("Desfazer");
    opcoes.action.onClick();
    await waitFor(() => expect(api.setNotificationEvent).toHaveBeenLastCalledWith("W01_VAGA_APROVADA", false));
    expect(api.setNotificationEvent).toHaveBeenCalledTimes(2);
  });

  it("desligar também avisa com Desfazer", async () => {
    mockEvents([row({ metaEnabled: true })]);
    api.setNotificationEvent.mockResolvedValue(undefined);
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /Confirmação da vaga/ }));
    fireEvent.click(await screen.findByRole("switch", { name: /Aprovado na vaga/ }));
    await waitFor(() => expect(api.setNotificationEvent).toHaveBeenCalledWith("W01_VAGA_APROVADA", false));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success.mock.calls.at(-1)![0]).toBe("“Aprovado na vaga: confirme” voltou ao caminho antigo e ao push.");
  });

  it("mostra a mensagem da API quando ligar o aviso é recusado", async () => {
    mockEvents([row()]);
    api.setNotificationEvent.mockRejectedValue(apiError("Modelo ainda não aprovado"));
    renderCard();
    await mostrarLinha("W01");
    fireEvent.click(await screen.findByRole("switch", { name: /Aprovado na vaga/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Modelo ainda não aprovado"));
  });

  it("mostra o selo Autenticação no A01, sem aviso de categoria", async () => {
    mockEvents([
      row({
        eventKey: "A01_CODIGO_VERIFICACAO",
        label: "Código de verificação (Freela VIP)",
        templateCategory: "AUTHENTICATION",
        template: { name: "codigo_verificacao_v1", status: "APPROVED", category: "AUTHENTICATION", rejectedReason: null },
      }),
    ]);
    renderCard();
    await mostrarLinha("A01");
    expect(await screen.findByText("Código de verificação (Freela VIP)")).toBeInTheDocument();
    expect(screen.getByText("Autenticação")).toBeInTheDocument();
    expect(screen.queryByText(/A Meta mudou a categoria/)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /Corte do WhatsApp antigo/ }));
    expect(await screen.findByText("Cortar WhatsApp antigo")).toBeInTheDocument();
    expect(api.fetchNotificationEvents).toHaveBeenCalledTimes(1);
  });

  // Lote de 01/12, item 8: as 3 linhas novas da API (W09C, W32B, W40B) aparecem sozinhas, com o
  // código, o nome e o modelo que a API manda, sem lista fixa no Admin. Exemplo do que a API
  // `feat/reuniao-0112-api` (3587aaee) devolve antes do envio à Meta: "Ainda não enviado", desligada.
  it("W09C, W32B e W40B aparecem com código, nome e modelo, prontas para enviar à Meta", async () => {
    const nova = (eventKey: string, label: string, name: string) =>
      row({
        eventKey,
        label,
        audience: "contractor",
        template: { name, status: "MISSING", category: null, rejectedReason: null },
        templateCategory: "UTILITY",
        last7Days: { sent: 0, delivered: 0, read: 0, failed: 0 },
      });
    mockEvents([
      row({ eventKey: "W09B_PRESENCA_SEM_INICIO", label: "Compareceu? (início não registrado)" }),
      nova("W09C_PRESENCA_INICIO_LOCALIZACAO", "Compareceu? (início pela localização)", "presenca_confirmar_inicio_localizacao_v1"),
      nova(
        "W32B_CHEGADA_PENDENTE_CONFERIR",
        "Chegada não registrada, com conferência do suporte (contratante)",
        "chegada_pendente_v2",
      ),
      nova(
        "W40B_CHEGADA_LOTE_CONFERIR",
        "Chegada não registrada, várias vagas do dia, com conferência do suporte (contratante)",
        "chegada_lote_v2",
      ),
    ]);
    renderCard();
    await mostrarLinha("W");
    await screen.findByText("Compareceu? (início pela localização)");
    const linhas = screen.getAllByRole("listitem");
    const linhaDe = (codigo: string) => linhas.find((li) => li.querySelector(".font-mono")?.textContent === codigo)!;
    for (const [codigo, nome, modelo] of [
      ["W09C", "Compareceu? (início pela localização)", "presenca_confirmar_inicio_localizacao_v1"],
      ["W32B", "Já chegou? (15 min após o início)", "chegada_pendente_v2"],
      ["W40B", "Chegada da equipe, com conferência do suporte", "chegada_lote_v2"],
    ]) {
      const linha = linhaDe(codigo);
      expect(linha).toBeDefined();
      expect(linha).toHaveTextContent(nome);
      expect(linha).toHaveTextContent(modelo);
      expect(linha).toHaveTextContent("Ainda não enviado");
      // Nasce desligada e só liga depois de aprovada; o envio para aprovação já está disponível.
      const chave = screen.getByRole("switch", { name: `Enviar “${nome}” pelo WhatsApp oficial` });
      expect(chave).not.toBeChecked();
      expect(chave).toBeDisabled();
    }
    // O código do W09B continua "W09B" (o W09C não se confunde com ele).
    expect(linhaDe("W09B")).toHaveTextContent("Compareceu? (início não marcado)");
    expect(screen.getAllByRole("button", { name: "Enviar para aprovação" })).toHaveLength(3);
  });

  describe("grupos, busca e \"Mais mensagens\"", () => {
    const on = (eventKey: string, over: object = {}) => row({ eventKey, label: eventKey, metaEnabled: true, ...over });

    it("mensagem que a API manda sem grupo conhecido cai em Outros, com o label da API", async () => {
      mockEvents([on("Z99_MENSAGEM_NOVA", { label: "Mensagem nova da API" })]);
      renderCard();
      const header = await screen.findByRole("button", { name: /Outros/ });
      expect(header).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(header);
      expect(await screen.findByText("Mensagem nova da API")).toBeInTheDocument();
    });

    it("a tela abre com os grupos fechados e a contagem de ligadas", async () => {
      mockEvents([on("W01_VAGA_APROVADA"), on("W02_CONFIRMACAO_ULTIMO_AVISO", { audience: "provider" })]);
      renderCard();
      const header = await screen.findByRole("button", { name: /Confirmação da vaga/ });
      expect(header).toHaveTextContent("2 mensagens · 2 ligadas");
      expect(header).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("switch", { name: /Aprovado na vaga/ })).not.toBeInTheDocument();
      fireEvent.click(header);
      expect(await screen.findByRole("switch", { name: /Aprovado na vaga/ })).toBeInTheDocument();
    });

    it("desligadas e trocadas vão para Mais; o W32 só vai quando o W32B está ligado", async () => {
      mockEvents([
        on("W01_VAGA_APROVADA"),
        on("W32_CHEGADA_PENDENTE"),
        on("W32B_CHEGADA_PENDENTE_CONFERIR"),
        row({ eventKey: "W42_CONVITE_VAGA_PERTO", label: "x", metaEnabled: false }),
      ]);
      renderCard();
      const mais = await screen.findByRole("button", { name: /Mais mensagens \(2\)/ });
      fireEvent.click(mais);
      expect(await screen.findByText("Desligadas na Meta (1)")).toBeInTheDocument();
      expect(screen.getByText("Trocadas por versão nova (1)")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Chegada e presença/ })).toHaveTextContent("1 mensagem · 1 ligada");
    });

    it("W32 continua no grupo quando o W32B está desligado", async () => {
      mockEvents([on("W32_CHEGADA_PENDENTE"), row({ eventKey: "W32B_CHEGADA_PENDENTE_CONFERIR", label: "b", metaEnabled: false })]);
      renderCard();
      expect(await screen.findByRole("button", { name: /Chegada e presença/ })).toHaveTextContent("1 mensagem · 1 ligada");
      expect(screen.getByRole("button", { name: /Mais mensagens \(1\)/ })).toBeInTheDocument();
    });

    it("ligar uma linha de Mais não a tira de lá", async () => {
      mockEvents([row({ eventKey: "W42_CONVITE_VAGA_PERTO", label: "x" })]);
      api.setNotificationEvent.mockResolvedValue(undefined);
      renderCard();
      fireEvent.click(await screen.findByRole("button", { name: /Mais mensagens \(1\)/ }));
      fireEvent.click(await screen.findByRole("switch", { name: /Convite para vaga perto/ }));
      await waitFor(() => expect(api.setNotificationEvent).toHaveBeenCalledWith("W42_CONVITE_VAGA_PERTO", true));
      // Depois do recarregamento, a linha continua em Mais (e o grupo dela continua sem ela).
      await waitFor(() => expect(api.fetchNotificationEvents.mock.calls.length).toBeGreaterThan(1));
      expect(screen.getByRole("switch", { name: /Convite para vaga perto/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Seleção e convite/ })).not.toBeInTheDocument();
    });

    it("a busca ignora acento e maiúscula e acha pelo código, pelo nome e pelo modelo", async () => {
      mockEvents([
        on("W02_CONFIRMACAO_ULTIMO_AVISO", { template: { name: "confirmacao_ultimo_aviso_v1", status: "APPROVED", category: "UTILITY", rejectedReason: null } }),
        on("W01_VAGA_APROVADA"),
      ]);
      renderCard();
      await mostrarLinha("ULTIMO aviso");
      expect(await screen.findByText("Último aviso para confirmar")).toBeInTheDocument();
      expect(screen.queryByText("Aprovado na vaga: confirme")).not.toBeInTheDocument();
      await mostrarLinha("confirmacao_ultimo");
      expect(screen.getByText("Último aviso para confirmar")).toBeInTheDocument();
      await mostrarLinha("w01");
      expect(screen.getByText("Aprovado na vaga: confirme")).toBeInTheDocument();
    });

    it("filtro por público", async () => {
      mockEvents([on("W01_VAGA_APROVADA", { audience: "provider" }), on("W07_FREELANCER_CANCELOU", { audience: "contractor" })]);
      renderCard();
      fireEvent.click(await screen.findByRole("radio", { name: "Empresa 1" }));
      expect(screen.getByRole("button", { name: /Confirmação da vaga/ })).toHaveTextContent("1 mensagem");
      fireEvent.click(screen.getByRole("button", { name: /Confirmação da vaga/ }));
      expect(screen.getByText("Freelancer desistiu")).toBeInTheDocument();
      expect(screen.queryByText("Aprovado na vaga: confirme")).not.toBeInTheDocument();
    });

    it("Precisa de atenção procura em todas, inclusive em Mais; com 0 fica desativado", async () => {
      mockEvents([
        on("W01_VAGA_APROVADA"),
        row({
          eventKey: "W42_CONVITE_VAGA_PERTO",
          label: "x",
          template: { name: "convite_vaga_perto_v1", status: "REJECTED", category: null, rejectedReason: "INVALID_FORMAT" },
        }),
      ]);
      renderCard();
      const botao = await screen.findByRole("button", { name: /Precisa de atenção 1/ });
      fireEvent.click(botao);
      expect(await screen.findByText("Convite para vaga perto")).toBeInTheDocument();
      expect(screen.queryByText("Aprovado na vaga: confirme")).not.toBeInTheDocument();
    });

    it("Precisa de atenção com 0 fica desativado", async () => {
      mockEvents([on("W01_VAGA_APROVADA")]);
      renderCard();
      expect(await screen.findByRole("button", { name: /Precisa de atenção 0/ })).toBeDisabled();
    });

    it("o grupo aberto vai para o endereço e volta a abrir com ?grupo=", async () => {
      window.history.replaceState({}, "", "/configuracoes?grupo=confirmacao");
      mockEvents([on("W01_VAGA_APROVADA")]);
      renderCard();
      expect(await screen.findByRole("switch", { name: /Aprovado na vaga/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Confirmação da vaga/ }));
      expect(window.location.search).toBe("");
      fireEvent.click(screen.getByRole("button", { name: /Confirmação da vaga/ }));
      expect(window.location.search).toBe("?grupo=confirmacao");
      window.history.replaceState({}, "", "/");
    });
  });

  describe("estados", () => {
    const miss = { name: "x", status: "MISSING", category: null, rejectedReason: null };

    it("erro ao carregar: mensagem e Tentar de novo, que busca de novo", async () => {
      api.fetchNotificationEvents.mockRejectedValueOnce(apiError("falhou")).mockResolvedValue({
        events: [row({ metaEnabled: true })],
        legacyCut: { enabled: false, updatedAt: null, updatedBy: null },
      });
      renderCard();
      expect(
        await screen.findByText("Não conseguimos carregar as mensagens. Confira a conexão e tente de novo."),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
      expect(await screen.findByRole("button", { name: /Confirmação da vaga/ })).toBeInTheDocument();
    });

    it("carregando: esqueleto, não um spinner sozinho", () => {
      api.fetchNotificationEvents.mockReturnValue(new Promise(() => {}));
      renderCard();
      expect(screen.getByRole("status", { name: "Carregando mensagens" })).toBeInTheDocument();
    });

    it("busca sem resultado: texto e Limpar busca", async () => {
      mockEvents([row({ metaEnabled: true })]);
      renderCard();
      await mostrarLinha("xyz");
      expect(await screen.findByText(/Nenhuma mensagem com “xyz”/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
      expect(screen.getByLabelText("Buscar mensagem")).toHaveValue("");
      expect(screen.getByRole("button", { name: /Confirmação da vaga/ })).toBeInTheDocument();
    });

    it("todas as linhas em Ainda não enviado: faixa amarela, e Enviar para aprovação continua liberado", async () => {
      mockEvents([row({ template: miss }), row({ eventKey: "W02_CONFIRMACAO_ULTIMO_AVISO", template: miss })]);
      renderCard();
      expect(await screen.findByText(/Não conseguimos consultar a Meta agora/)).toBeInTheDocument();
      await mostrarLinha("W01");
      expect(await screen.findByRole("button", { name: "Enviar para aprovação" })).toBeEnabled();
    });

    it("uma linha só em Ainda não enviado também mostra a faixa (só avisa)", async () => {
      mockEvents([row({ template: miss })]);
      renderCard();
      expect(await screen.findByText(/Não conseguimos consultar a Meta agora/)).toBeInTheDocument();
    });

    it("recusas acima de 30% em 7 dias: faixa amarela com a conta", async () => {
      mockEvents([
        row({ last7Days: { sent: 1646, delivered: 0, read: 0, failed: 1244 } }),
        row({ eventKey: "W02_CONFIRMACAO_ULTIMO_AVISO", last7Days: { sent: 0, delivered: 0, read: 0, failed: 0 } }),
      ]);
      renderCard();
      expect(
        await screen.findByText(/a Meta recusou 1\.244 de 2\.890 tentativas \(43%\)\. Conta: recusadas ÷ \(saíram \+ recusadas\), somando as 2 mensagens\./),
      ).toBeInTheDocument();
    });

    it("poucas recusas: sem faixa", async () => {
      mockEvents([row({ metaEnabled: true, last7Days: { sent: 100, delivered: 90, read: 80, failed: 5 } })]);
      renderCard();
      await screen.findByRole("button", { name: /Confirmação da vaga/ });
      expect(screen.queryByText(/a Meta recusou/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Não conseguimos consultar a Meta/)).not.toBeInTheDocument();
    });
  });

  describe("faixa vermelha da Meta (F7, só com metaHealth da API)", () => {
    const on = row({ metaEnabled: true });
    const failing = (over: object = {}) => ({
      state: "FAILING",
      since: "2026-12-04T11:28:00.000Z",
      lastOkAt: "2026-12-04T11:20:00.000Z",
      lastError: { code: 131042, text: "Business eligibility payment issue" },
      last24h: { attempts: 412, sent: 0, failed: 412 },
      ...over,
    });
    const comSaude = (metaHealth?: object) =>
      api.fetchNotificationEvents.mockResolvedValue({
        events: [on],
        legacyCut: { enabled: false, updatedAt: null, updatedBy: null },
        ...(metaHealth ? { metaHealth } : {}),
      });

    it("FAILING com 131042: faixa com a data, o motivo e o que fazer, sem citar a Z-API", async () => {
      comSaude(failing());
      renderCard();
      const alerta = await screen.findByRole("alert");
      expect(alerta).toHaveTextContent("O WhatsApp oficial está parado desde 04/12 às 08h28.");
      expect(alerta).toHaveTextContent("A Meta está recusando todas as mensagens por pagamento pendente na conta (erro 131042).");
      expect(alerta).toHaveTextContent("Últimas 24 h: 0 de 412 mensagens saíram.");
      expect(alerta).toHaveTextContent("O que fazer: regularizar o pagamento na conta da Meta.");
      expect(alerta).not.toHaveTextContent(/Z-API/);
    });

    it("outro código: texto genérico com o código e o texto da Meta", async () => {
      comSaude(failing({ lastError: { code: 131999, text: "Algo novo" } }));
      renderCard();
      expect(await screen.findByRole("alert")).toHaveTextContent("(erro 131999: Algo novo)");
    });

    it("sem o campo metaHealth: nenhuma faixa vermelha", async () => {
      comSaude();
      renderCard();
      await screen.findByRole("button", { name: /Confirmação da vaga/ });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("state OK: nenhuma faixa vermelha", async () => {
      comSaude(failing({ state: "OK" }));
      renderCard();
      await screen.findByRole("button", { name: /Confirmação da vaga/ });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
