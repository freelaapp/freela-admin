import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import type { OpsContext } from "@/modules/admin/application/vacancy-operations-presentation";
import type { VacancyCandidacyItem, VacancyReserveItem } from "@/modules/admin/infrastructure/admin-api";
import { VacancyNowBlock, VacancyWhoWorksBlock, type WhoWorksProps } from "./vacancy-operations-panel";

const reservesApi = vi.hoisted(() => ({
  getVacancyReserves: vi.fn(),
  adminReplaceReserves: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getProviderHistory: vi.fn(async () => []),
  getVacancyReserves: reservesApi.getVacancyReserves,
  adminReplaceReserves: reservesApi.adminReplaceReserves,
}));

const brt = (hhmm: string) => new Date(`2026-11-29T${hhmm}:00-03:00`);

const ctx = (over: Partial<OpsContext> = {}): OpsContext => ({
  now: brt("15:50"),
  shift: { startTime: brt("18:00").toISOString(), endTime: brt("23:00").toISOString() },
  nome: "Ana Souza",
  ops: opsCom(),
  operations: null,
  confirmedAt: null,
  reviewHref: "/verificacao-servicos?job=job-1",
  ...over,
});

const provider = {
  profileImage: null,
  jobTitle: "Garçom",
  bio: null,
  tier: "OURO",
  tierLabel: "Ouro",
  averageRating: 4.8,
  totalRatings: 23,
  completedServices: 10,
  totalCompletedServices: 40,
  age: 30,
  reputationScore: 92,
  lowPriority: false,
  distanceInKm: 4.2,
  distanceApprox: false,
  neighborhood: null,
  city: "Campinas",
  uf: "SP",
  curriculum: null,
  presentationVideoUrl: null,
  providerGlobalId: null,
};

const ana: VacancyCandidacyItem = {
  id: "cand-ana",
  providerId: "p-ana",
  providerName: "Ana Souza",
  providerPhone: "11987654321",
  providerEmail: "ana@x.com",
  provider,
  status: "ACCEPTED",
  createdAt: "2026-11-20T12:00:00.000Z",
  confirmedAt: null,
};
const joao: VacancyCandidacyItem = {
  ...ana,
  id: "cand-joao",
  providerId: "p-joao",
  providerName: "João Lima",
  providerPhone: null,
  status: "PENDING",
  provider: { ...provider, averageRating: 4.6, totalRatings: 12, distanceInKm: 6.1 },
};
const reserva: VacancyReserveItem = {
  reserveId: "r1",
  candidacyId: "cand-joao",
  name: "João Lima",
  position: 1,
  status: "HELD",
  designatedBy: "CONTRACTOR",
};

function renderBlock(over: Partial<WhoWorksProps> = {}) {
  const props: WhoWorksProps = {
    ctx: ctx(),
    titular: ana,
    candidacies: [ana, joao],
    candidaciesLoading: false,
    candidaciesError: false,
    onRetryCandidacies: vi.fn(),
    reserves: [reserva],
    reservesError: false,
    onRetryReserves: vi.fn(),
    operationsError: false,
    onRetryOperations: vi.fn(),
    onConfirm: vi.fn(),
    onUnlink: vi.fn(),
    ...over,
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <VacancyWhoWorksBlock {...props} />
    </QueryClientProvider>,
  );
  return props;
}

describe("bloco Quem vai trabalhar (telas.md a.5)", () => {
  it("Titular com números, distância, passos em lista ordenada e contatos", () => {
    renderBlock();
    const cartao = screen.getByTestId("cartao-titular");
    expect(cartao).toHaveTextContent("Titular");
    expect(cartao).toHaveTextContent("★ 4,8 (23) · Score 92 · Ouro");
    expect(cartao).toHaveTextContent("Casa a 4,2 km da vaga");
    const passos = within(cartao).getByRole("list", { name: "Passos de Ana Souza" });
    expect(passos.tagName).toBe("OL");
    expect(within(passos).getAllByRole("listitem")).toHaveLength(5);
    expect(passos).toHaveTextContent("Ainda não confirmou");
    expect(passos).toHaveTextContent("Começa em 2h10 (18h)");
    const wa = within(cartao).getByRole("link", { name: "Abrir o WhatsApp de Ana Souza" });
    expect(wa).toHaveAttribute("href", "https://wa.me/5511987654321");
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(cartao).getByRole("link", { name: "Ligar para Ana Souza" })).toHaveAttribute("href", "tel:11987654321");
  });

  it("'Confirmar presença por ele' à vista quando não confirmou; some quando confirmou", () => {
    const props = renderBlock();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença por ele/ }));
    expect(props.onConfirm).toHaveBeenCalledWith("cand-ana", "Ana Souza");
  });

  it("titular que confirmou: sem o botão", () => {
    renderBlock({ ctx: ctx({ confirmedAt: brt("14:10").toISOString() }) });
    expect(screen.queryByRole("button", { name: /Confirmar presença por ele/ })).toBeNull();
    expect(screen.getByTestId("cartao-titular")).toHaveTextContent("Confirmou às 14h10");
  });

  // 02/12: escondido no "⋯", o suporte cancelou a vaga inteira querendo só tirar o freelancer.
  it("'Desvincular da vaga' à vista no cartão do titular, sem abrir menu", () => {
    const props = renderBlock();
    const cartao = screen.getByTestId("cartao-titular");
    expect(within(cartao).queryByRole("button", { name: /Mais ações para/ })).toBeNull();
    const desvincular = within(cartao).getByRole("button", { name: "Desvincular da vaga: Ana Souza" });
    expect(desvincular).toBeVisible();
    expect(desvincular).toHaveTextContent("Desvincular da vaga");
    // Alvo de toque de 44px no celular; a linha quebra e o botão desce para baixo do nome.
    expect(desvincular.className).toContain("min-h-11");
    expect(desvincular.parentElement?.parentElement).toHaveClass("flex-wrap");
    expect(desvincular).toBeEnabled();
    fireEvent.click(desvincular);
    expect(props.onUnlink).toHaveBeenCalledTimes(1);
    expect(props.onUnlink).toHaveBeenCalledWith({ candidacyId: "cand-ana", providerName: "Ana Souza" });
  });

  it("sem a ação (a tela não manda onUnlink): sem o 'Desvincular'", () => {
    renderBlock({ onUnlink: undefined });
    expect(screen.queryByRole("button", { name: /Desvincular da vaga/ })).toBeNull();
  });

  // Revisão de 02/12: a rota do "Desvincular" da candidatura não tira ninguém da lista de
  // suplentes. Desde 03/12 o suplente tem o "Desvincular suplente", pela troca da lista.
  it("sem a vaga para a troca da lista: suplente sem botão; atalho à vista para a seção Suplentes", () => {
    reservesApi.getVacancyReserves.mockClear();
    const props = renderBlock({ canChangeReserves: true });
    const linha = screen.getByTestId("linha-suplente");
    expect(within(linha).queryByRole("button", { name: /Desvincular/ })).toBeNull();
    const atalho = within(screen.getByTestId("atalho-suplentes")).getByRole("link", { name: "Trocar suplente" });
    expect(atalho).toHaveAttribute("href", "#suplentes-da-vaga");
    expect(atalho.className).toContain("min-h-11");
    expect(screen.getByTestId("atalho-suplentes")).toHaveTextContent(
      'Para trocar ou pôr outro, na seção Suplentes use "Mudar suplentes no lugar da empresa".',
    );
    // O único "Desvincular" é o do titular.
    expect(screen.getAllByRole("button", { name: /Desvincular da vaga/ })).toHaveLength(1);
    expect(props.onUnlink).not.toHaveBeenCalled();
    expect(reservesApi.getVacancyReserves).not.toHaveBeenCalled();
  });

  it("'Desvincular suplente' à vista na linha do suplente; tira pela troca da lista, nunca pelo onUnlink", async () => {
    reservesApi.getVacancyReserves.mockResolvedValue({
      enabled: true,
      max: 2,
      holdUntil: brt("19:30").toISOString(),
      principal: { candidacyId: "cand-ana", name: "Ana Souza" },
      chosen: [reserva],
      candidates: [],
      canChoose: true,
      reserves: [],
      eligible: [],
      openCall: null,
      history: { calls: [], principalChanges: [] },
    });
    reservesApi.adminReplaceReserves.mockResolvedValue({ enabled: true, chosen: [], reserves: [] });
    const props = renderBlock({ canChangeReserves: true, reservesVacancyId: "vaga-1" });
    const linha = screen.getByTestId("linha-suplente");
    const botao = await within(linha).findByRole("button", { name: "Desvincular suplente: João Lima" });
    fireEvent.click(botao);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Tirar João Lima da lista de suplentes?");
    expect(dialog).toHaveTextContent("Ana Souza continua como titular.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Tirar da lista" }));
    await waitFor(() => expect(reservesApi.adminReplaceReserves).toHaveBeenCalledWith("vaga-1", []));
    expect(props.onUnlink).not.toHaveBeenCalled();
    // O "Desvincular da vaga" continua só no titular.
    expect(screen.getAllByRole("button", { name: /Desvincular da vaga/ })).toHaveLength(1);
  });

  it("suplente 'não selecionado' (vaga paga): sem o 'Desvincular da vaga' da candidatura, com o atalho", () => {
    renderBlock({ candidacies: [ana, { ...joao, status: "NOT_SELECTED" }], canChangeReserves: true });
    expect(within(screen.getByTestId("linha-suplente")).queryByRole("button", { name: /Desvincular/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Trocar suplente" })).toBeInTheDocument();
  });

  it("lista de suplentes que não dá para mudar agora (chamada aberta, fora do prazo): atalho neutro", () => {
    renderBlock({ canChangeReserves: false });
    const atalho = within(screen.getByTestId("atalho-suplentes")).getByRole("link", { name: "Ver a seção Suplentes" });
    expect(atalho).toHaveAttribute("href", "#suplentes-da-vaga");
    expect(screen.queryByRole("link", { name: "Trocar suplente" })).toBeNull();
    expect(screen.getByTestId("atalho-suplentes")).not.toHaveTextContent("Mudar suplentes");
  });

  it("sem suplente: sem o atalho (o texto 'Sem suplente' já aponta a seção)", () => {
    renderBlock({ reserves: [], canChangeReserves: true });
    expect(screen.queryByTestId("atalho-suplentes")).toBeNull();
  });

  // Igual ao site da empresa: começado o serviço, a API recusa; o botão fica apagado com o porquê.
  it("serviço já começou: 'Desvincular da vaga' apagado, com a frase, e o clique não faz nada", () => {
    const props = renderBlock({
      ctx: ctx({
        now: brt("18:30"),
        ops: opsCom({
          presence: presencaCom("STARTED", "Em andamento", { startedBy: "PROVIDER", startedAt: brt("18:05").toISOString() }),
        }),
      }),
    });
    const cartao = screen.getByTestId("cartao-titular");
    const desvincular = within(cartao).getByRole("button", { name: "Desvincular da vaga: Ana Souza" });
    expect(desvincular).toBeDisabled();
    expect(desvincular).toHaveAccessibleDescription("O serviço já começou. Não dá para desvincular.");
    expect(cartao).toHaveTextContent("O serviço já começou. Não dá para desvincular.");
    expect(cartao).not.toHaveTextContent("Desfazer início automático");
    fireEvent.click(desvincular);
    expect(props.onUnlink).not.toHaveBeenCalled();
  });

  it("serviço ainda não começou: sem a frase", () => {
    renderBlock({ jobStatus: "SCHEDULED" });
    expect(screen.queryByText(/O serviço já começou/)).toBeNull();
    expect(screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" })).toBeEnabled();
  });

  // Revisão de 02/12: concluído sem ninguém tocar em "Iniciar" (o "Compareceu" da empresa, o
  // "Finalizar e pagar" ou a liberação automática): o início fica nulo e a API recusa (422).
  it("serviço concluído sem início gravado: 'Desvincular' apagado, 'já terminou'", () => {
    const props = renderBlock({ jobStatus: "COMPLETED", ctx: ctx({ now: brt("23:30") }) });
    const desvincular = within(screen.getByTestId("cartao-titular")).getByRole("button", {
      name: "Desvincular da vaga: Ana Souza",
    });
    expect(desvincular).toBeDisabled();
    expect(desvincular).toHaveAccessibleDescription("O serviço já terminou. Não dá para desvincular.");
    fireEvent.click(desvincular);
    expect(props.onUnlink).not.toHaveBeenCalled();
  });

  it("serviço em andamento na lista, sem início no bloco: apagado, 'já começou'", () => {
    renderBlock({ jobStatus: "IN_PROGRESS" });
    expect(screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" })).toHaveAccessibleDescription(
      "O serviço já começou. Não dá para desvincular.",
    );
  });

  it("com repasse da vaga: apagado (a API recusa enquanto houver repasse)", () => {
    renderBlock({ jobStatus: "SCHEDULED", ctx: ctx({ ops: opsCom({ payout: { status: "FAILED" } }) }) });
    const desvincular = screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" });
    expect(desvincular).toBeDisabled();
    expect(desvincular).toHaveAccessibleDescription(
      "Já há pagamento ao freelancer nesta vaga. Não dá para desvincular.",
    );
  });

  it("sem telefone: 'Sem telefone no cadastro' e sem os botões", () => {
    renderBlock({ titular: { ...ana, providerPhone: null } });
    const cartao = screen.getByTestId("cartao-titular");
    expect(cartao).toHaveTextContent("Sem telefone no cadastro");
    expect(within(cartao).queryByRole("link", { name: /WhatsApp|Ligar/ })).toBeNull();
  });

  it("'Pagamento:' só quando a tela manda (Financeiro)", () => {
    renderBlock();
    expect(screen.queryByTestId("linha-pagamento")).toBeNull();
  });

  // Residual ADM-3: o bloco do repasse (`by-vacancy`) não tem o saque; o `ops.payout` tem.
  it("'Pagamento falhou' na linha 'Pagamento:' quando o saque falhou (só com Financeiro)", () => {
    const ops = opsCom({
      payout: {
        status: "COMPLETED",
        withdrawalStatus: "FAILED",
        withdrawalFailure: { requestedAt: brt("14:30").toISOString() },
      },
    });
    renderBlock({ ctx: ctx({ ops }), payment: <span>Concluído</span> });
    const linha = screen.getByTestId("linha-pagamento");
    expect(linha).toHaveTextContent("Pagamento falhou: o Pix para a conta de Ana não saiu (saque pedido às 14h30)");
    expect(within(linha).getByRole("link", { name: "Reenviar no Financeiro" })).toHaveAttribute(
      "href",
      "/financeiro?aba=pagamentos-aos-freelancers",
    );
  });

  it("sem Financeiro (sem a linha 'Pagamento:'), o saque que falhou não aparece; pago à mão também não", () => {
    const falhou = opsCom({
      payout: { status: "COMPLETED", withdrawalStatus: "FAILED", withdrawalFailure: { requestedAt: null } },
    });
    renderBlock({ ctx: ctx({ ops: falhou }) });
    expect(screen.queryByText(/Pagamento falhou/)).toBeNull();
  });

  it("pago à mão (marca antiga): a linha 'Pagamento:' sem o aviso", () => {
    const manual = opsCom({
      payout: { status: "COMPLETED", withdrawalStatus: "PAID_MANUALLY", withdrawalFailure: null },
    });
    renderBlock({ ctx: ctx({ ops: manual }), payment: <span>Concluído</span> });
    expect(screen.getByTestId("linha-pagamento")).not.toHaveTextContent("Pagamento falhou");
  });

  it("vaga sem titular: o aviso também aparece no cartão 'Vaga sem titular'", () => {
    const ops = opsCom({
      payout: { status: "COMPLETED", withdrawalStatus: "FAILED", withdrawalFailure: { requestedAt: null } },
    });
    renderBlock({ ctx: ctx({ nome: null, semTitular: true, ops }), titular: null, payment: <span>Concluído</span> });
    expect(screen.getByTestId("linha-pagamento")).toHaveTextContent("Pagamento falhou: o Pix para a conta do freelancer não saiu");
  });

  // Residual API-6: o suporte desfaz o início automático pela localização (permissão JOBS).
  describe("Desfazer início automático no passo 'Iniciou'", () => {
    const iniciado = (startedBy: "SYSTEM_GEO" | "PROVIDER") => {
      const operations = {
        ...opsCom(),
        vacancyId: "vac-1",
        jobId: "job-1",
        shift: { startTime: brt("18:00").toISOString(), endTime: brt("23:00").toISOString(), relation: "DURING" as const },
        principal: { candidacyId: "cand-ana", providerId: "p-ana", userId: "u-ana", name: "Ana Souza", phone: null, confirmedAt: null, prestart: null },
        contractor: { name: "Coco Bambu", contactPhone: null },
        arrivalSignal: null,
        start: {
          startedAt: brt("18:15").toISOString(),
          startedBy,
          locationStatus: null,
          distanceMeters: null,
          autoStart: { at: brt("18:15").toISOString(), distanceMeters: 80, undoneAt: null, undoneByUserId: null },
        },
        attendanceDetail: null,
        reserves: [],
      };
      return ctx({ now: brt("18:30"), ops: operations, operations });
    };

    it("aparece no passo 'Iniciou' quando o sistema iniciou e a tela manda a vaga (JOBS)", () => {
      renderBlock({ ctx: iniciado("SYSTEM_GEO"), undoAutoStartVacancyId: "vac-1" });
      const passos = screen.getByRole("list", { name: "Passos de Ana Souza" });
      expect(within(passos).getByRole("button", { name: "Desfazer início automático" })).toBeInTheDocument();
    });

    it("não aparece sem a permissão (a tela não manda a vaga) nem quando o início foi do freelancer", () => {
      renderBlock({ ctx: iniciado("SYSTEM_GEO") });
      expect(screen.queryByRole("button", { name: "Desfazer início automático" })).toBeNull();
    });

    it("início do freelancer (ele tocou Iniciar): sem o botão", () => {
      renderBlock({ ctx: iniciado("PROVIDER"), undoAutoStartVacancyId: "vac-1" });
      expect(screen.queryByRole("button", { name: "Desfazer início automático" })).toBeNull();
    });

    it("início automático: 'Desvincular' apagado aponta o 'Desfazer início automático' (só quando ele aparece)", () => {
      renderBlock({ ctx: iniciado("SYSTEM_GEO"), undoAutoStartVacancyId: "vac-1" });
      const desvincular = screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" });
      expect(desvincular).toBeDisabled();
      expect(desvincular).toHaveAccessibleDescription(
        'O serviço já começou. Não dá para desvincular. Se ele não está lá, use "Desfazer início automático" abaixo.',
      );
    });

    it("início automático sem a permissão do desfazer: a frase não aponta um botão que não aparece", () => {
      renderBlock({ ctx: iniciado("SYSTEM_GEO") });
      expect(screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" })).toHaveAccessibleDescription(
        "O serviço já começou. Não dá para desvincular.",
      );
    });
  });

  it("suplente compacto com posição, números, situação e contato", () => {
    renderBlock();
    const linha = screen.getByTestId("linha-suplente");
    expect(linha).toHaveTextContent("Suplente 1");
    expect(linha).toHaveTextContent("João Lima");
    expect(linha).toHaveTextContent("★ 4,6 (12)");
    expect(linha).toHaveTextContent("Casa a 6,1 km da vaga · Em espera");
    expect(linha).toHaveTextContent("Sem telefone no cadastro");
  });

  it("sem suplente / erro nos suplentes", () => {
    renderBlock({ reserves: [] });
    // "agora": depois do "Desvincular suplente" a empresa pode ter escolhido e o suporte tirado.
    expect(screen.getByText(/Sem suplente agora\./)).toBeInTheDocument();
    expect(screen.queryByText(/A empresa não escolheu suplentes/)).toBeNull();
  });

  it("erro nos suplentes: aviso e Tentar de novo", () => {
    const props = renderBlock({ reserves: undefined, reservesError: true });
    expect(screen.getByText(/Não foi possível carregar os suplentes./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(props.onRetryReserves).toHaveBeenCalled();
  });

  it("erro no detalhe de presença: passos 3 e 5 dizem 'Sem dado de presença agora'", () => {
    const props = renderBlock({ operationsError: true });
    expect(screen.getAllByText("Sem dado de presença agora")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Tentar de novo" })[0]);
    expect(props.onRetryOperations).toHaveBeenCalled();
  });

  it("erro nos candidatos: mensagem no lugar do cartão", () => {
    renderBlock({ titular: null, candidaciesError: true });
    expect(screen.getByText(/Não foi possível carregar quem vai trabalhar/)).toBeInTheDocument();
    expect(screen.queryByTestId("cartao-titular")).toBeNull();
  });

  // Revisão ADM-2: vaga reaberta (titular desvinculado depois do pagamento) com o serviço marcado.
  it("vaga sem titular: o cartão diz 'Vaga sem titular', sem passos, sem contato e sem 'Confirmar'", () => {
    renderBlock({ ctx: ctx({ nome: null, semTitular: true }), titular: null, candidacies: [joao] });
    const cartao = screen.getByTestId("cartao-titular");
    expect(cartao).toHaveTextContent("Vaga sem titular");
    expect(within(cartao).queryByText("Titular")).toBeNull();
    expect(within(cartao).queryByRole("list", { name: /Passos de/ })).toBeNull();
    expect(cartao).not.toHaveTextContent("Ainda não confirmou");
    expect(cartao).not.toHaveTextContent("Sem telefone no cadastro");
    expect(screen.queryByRole("button", { name: /Confirmar presença por ele/ })).toBeNull();
    expect(within(cartao).queryByRole("button", { name: /Desvincular da vaga/ })).toBeNull();
    // Os suplentes continuam.
    expect(screen.getAllByTestId("linha-suplente")).toHaveLength(1);
  });

  it("vaga sem titular com Financeiro: a linha 'Pagamento:' continua no cartão", () => {
    renderBlock({ ctx: ctx({ nome: null, semTitular: true }), titular: null, payment: <span>retido</span> });
    expect(screen.getByTestId("linha-pagamento")).toHaveTextContent("Pagamento: retido");
  });

  // Revisão ADM-5 (telas.md a.5): "Caso no suporte" e "Contestação da empresa" no cartão.
  it("caso aberto na Fila e contestação da empresa: linhas com link no cartão", () => {
    renderBlock({
      ctx: ctx({
        now: brt("19:00"),
        ops: opsCom({
          openSupportCases: [{ id: "c1", reason: "NO_SHOW", status: "OPEN", openedAt: brt("18:20").toISOString(), escalatedAt: null }],
          openContestation: true,
        }),
      }),
    });
    const avisos = within(screen.getByTestId("cartao-titular")).getByRole("list", { name: "Avisos do suporte" });
    expect(avisos).toHaveTextContent("Caso no suporte: Não chegou desde 18h20");
    expect(within(avisos).getByRole("link", { name: "Abrir o caso" })).toHaveAttribute("href", "/fila-do-suporte");
    expect(avisos).toHaveTextContent("O contratante contestou este serviço");
    expect(within(avisos).getByRole("link", { name: "Abrir a contestação" })).toHaveAttribute("href", "/contestacoes");
  });

  it("sem caso e sem contestação: nenhuma linha de aviso", () => {
    renderBlock();
    expect(screen.queryByRole("list", { name: "Avisos do suporte" })).toBeNull();
  });

  it("vaga sem titular com caso de resgate: o aviso aparece também", () => {
    renderBlock({
      ctx: ctx({
        nome: null,
        semTitular: true,
        ops: opsCom({ openSupportCases: [{ id: "c1", reason: "ALL_FAILED", status: "OPEN", openedAt: brt("15:00").toISOString(), escalatedAt: null }] }),
      }),
      titular: null,
    });
    expect(screen.getByRole("list", { name: "Avisos do suporte" })).toHaveTextContent("Caso no suporte: Ninguém aceitou o chamado desde 15h");
  });

  it("carregando: esqueleto do titular", () => {
    renderBlock({ titular: null, candidaciesLoading: true });
    expect(screen.getByTestId("titular-esqueleto")).toBeInTheDocument();
  });
});

describe("bloco Agora", () => {
  it("frase com ícone e aria-live", () => {
    render(<VacancyNowBlock ctx={ctx({ confirmedAt: brt("14:10").toISOString() })} />);
    const bloco = screen.getByTestId("bloco-agora");
    expect(within(bloco).getByRole("heading", { name: "Agora" })).toBeInTheDocument();
    expect(bloco).toHaveTextContent("Começa em 2h10 (18h). Ana confirmou às 14h10.");
    expect(bloco.querySelector("[aria-live='polite']")).not.toBeNull();
  });
});
