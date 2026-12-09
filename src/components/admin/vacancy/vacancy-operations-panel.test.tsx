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
    // Alvo de toque de 44px no celular; o botão fica na própria linha, fora dos passos fechados.
    expect(desvincular.className).toContain("min-h-11");
    expect(desvincular.closest("details")).toBeNull();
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
  it("sem a vaga para a troca da lista: suplente sem botão; os controles dos suplentes ficam logo abaixo", () => {
    reservesApi.getVacancyReserves.mockClear();
    const props = renderBlock({ suplentesControls: <p data-testid="controles-teste">Mudar suplentes no lugar da empresa</p> });
    const linha = screen.getByTestId("linha-suplente");
    expect(within(linha).queryByRole("button", { name: /Desvincular/ })).toBeNull();
    // Sem o atalho "Trocar suplente": os botões estão ali mesmo.
    expect(screen.queryByTestId("atalho-suplentes")).toBeNull();
    expect(within(screen.getByTestId("quem-vai-trabalhar")).getByTestId("controles-teste")).toBeInTheDocument();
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
    const props = renderBlock({ reservesVacancyId: "vaga-1" });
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

  it("suplente 'não selecionado' (vaga paga): sem o 'Desvincular da vaga' da candidatura", () => {
    renderBlock({ candidacies: [ana, { ...joao, status: "NOT_SELECTED" }] });
    expect(within(screen.getByTestId("linha-suplente")).queryByRole("button", { name: /Desvincular/ })).toBeNull();
  });

  it("três lugares fixos: com 1 suplente, o Suplente 2 aparece vazio e diz o que o sistema faz", () => {
    renderBlock({});
    const vazio = screen.getByTestId("lugar-vazio");
    expect(vazio).toHaveTextContent("Suplente 2 — vazio");
    expect(within(vazio).getByTestId("status-lugar-vazio").textContent).toMatch(/\S/);
  });

  it("sem suplente: os dois lugares aparecem vazios (o aviso com as ações fica no Suplente 1)", () => {
    renderBlock({ reserves: [] });
    const vazios = screen.getAllByTestId("lugar-vazio");
    expect(vazios).toHaveLength(2);
    expect(vazios[0]).toHaveTextContent("Suplente 1 — vazio");
    expect(vazios[1]).toHaveTextContent("Suplente 2 — vazio");
    expect(within(vazios[0]).getByTestId("aviso-sem-suplente")).toBeInTheDocument();
    expect(within(vazios[1]).queryByTestId("aviso-sem-suplente")).toBeNull();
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
      return ctx({
        now: brt("18:30"),
        ops: { ...operations, presence: presencaCom("STARTED", "Em andamento", { startedBy, startedAt: brt("18:15").toISOString() }) },
        operations,
      });
    };

    it("aparece perto do selo (fora dos passos) quando o sistema iniciou e a tela manda a vaga (JOBS)", () => {
      renderBlock({ ctx: iniciado("SYSTEM_GEO"), undoAutoStartVacancyId: "vac-1" });
      const botao = screen.getByRole("button", { name: "Desfazer início automático" });
      expect(botao).toBeInTheDocument();
      expect(botao.closest("details")).toBeNull();
      // O selo e o botão andam juntos (§2.4): "Em andamento" pelo sistema + "Desfazer início automático".
      expect(within(screen.getByTestId("cartao-titular")).getByTestId("selo-pessoa")).toHaveTextContent("Em andamento");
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
        'O serviço já começou. Não dá para desvincular. Se ele não está lá, use "Desfazer início automático" logo acima.',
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
    expect(linha).toHaveTextContent("Casa a 6,1 km da vaga");
    expect(linha).toHaveTextContent("Suplente 1 · aguardando");
    expect(linha).toHaveTextContent("Só recebe mensagem se houver chamada.");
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

  it("erro no detalhe de presença: 'Sem dado' + Tentar de novo fora dos passos; dentro deles só texto", () => {
    const props = renderBlock({ operationsError: true });
    // 1 aviso fora dos passos (com o botão) + passos 3 e 5 (só texto).
    expect(screen.getAllByText("Sem dado de presença agora")).toHaveLength(3);
    const retentar = screen.getAllByRole("button", { name: "Tentar de novo" });
    expect(retentar).toHaveLength(1);
    expect(retentar[0].closest("details")).toBeNull();
    fireEvent.click(retentar[0]);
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

// Desenho de 07/12 (01-tela-vaga-reservas.md): um selo por pessoa, botões à vista, passos fechados.
describe("Quem vai trabalhar: selos, ordem de chamada e aviso de falta de suplente (07/12)", () => {
  const maria: VacancyReserveItem = { ...reserva, reserveId: "r2", candidacyId: "cand-maria", name: "Maria Alves", position: 2 };
  const mariaC: VacancyCandidacyItem = { ...joao, id: "cand-maria", providerName: "Maria Alves", providerPhone: "11911112222" };
  const joaoComTel: VacancyCandidacyItem = { ...joao, providerPhone: "11922223333" };

  const viewBase = (over: Record<string, unknown> = {}) =>
    ({
      enabled: true,
      max: 2,
      holdUntil: brt("17:30").toISOString(),
      principal: null,
      reserves: [],
      eligible: [],
      openCall: null,
      history: { calls: [], principalChanges: [] },
      ...over,
    }) as never;

  it("o caso do print: confirmou, turno começou há 1h, sem sinal de chegada: 'Ainda não iniciou', nunca 'Confirmou'", () => {
    renderBlock({
      ctx: ctx({
        now: brt("19:00"),
        confirmedAt: brt("20:34").toISOString().replace("2026-11-29", "2026-11-27"),
        ops: opsCom({
          presence: presencaCom("AWAITING_START", "Ainda não iniciou"),
          arrivalCheck: { askedAt: brt("18:15").toISOString(), answer: null, answeredAt: null, outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
        }),
      }),
      reserves: [],
      reservesView: viewBase({ holdUntil: brt("17:45").toISOString(), history: { calls: [], principalChanges: [] } }),
      mapaHref: "/mapa?vaga=v1&dia=2026-11-29&repor=1",
      contractorPhone: "11955556666",
    });
    const cartao = screen.getByTestId("cartao-titular");
    const selo = within(cartao).getByTestId("selo-pessoa");
    expect(selo).toHaveTextContent("Ainda não iniciou");
    expect(selo).toHaveTextContent("⚠");
    expect(selo.textContent?.trim()).not.toMatch(/Confirmou/);
    expect(within(cartao).queryAllByTestId("selo-pessoa")).toHaveLength(1);
    expect(within(cartao).getByTestId("detalhe-do-selo")).toHaveTextContent("O turno começou há 1h (18h). Sem sinal de chegada.");
    // Sem suplente e prazo vencido com titular em risco: aviso vermelho, com o mapa e o contratante.
    const aviso = screen.getByTestId("aviso-sem-suplente");
    expect(aviso).toHaveTextContent("Sem suplente para chamar. O prazo dos suplentes acabou às 17h45.");
    expect(within(aviso).getByRole("link", { name: /Achar substituto no mapa/ })).toHaveAttribute("href", "/mapa?vaga=v1&dia=2026-11-29&repor=1");
    expect(within(aviso).getByRole("link", { name: /WhatsApp do contratante/ })).toHaveAttribute("href", "https://wa.me/5511955556666");
    expect(screen.getByTestId("contagem-da-vaga")).toHaveTextContent("1 titular e 0 suplentes agora");
    // O "Desvincular da vaga" continua à vista.
    expect(screen.getByRole("button", { name: "Desvincular da vaga: Ana Souza" })).toBeVisible();
  });

  it("ordem T, S1, S2 e quem saiu; lista ordenada com nome acessível", () => {
    renderBlock({
      candidacies: [ana, joaoComTel, mariaC],
      reserves: [maria, reserva],
      reservesView: viewBase({
        history: {
          calls: [],
          principalChanges: [
            { id: "t1", kind: "SUBSTITUTED", fromCandidacyId: "cand-bruno", toCandidacyId: "cand-ana", reason: "PRINCIPAL_WITHDREW", note: null, actorKind: "ADMIN", occurredAt: brt("14:40").toISOString() },
          ],
        },
      }),
    });
    const lista = screen.getByRole("list", { name: "Quem vai trabalhar, na ordem de chamada" });
    const rotulos = within(lista)
      .getAllByRole("article")
      .map((a) => a.getAttribute("data-testid"));
    expect(rotulos).toEqual(["cartao-titular", "linha-suplente", "linha-suplente", "linha-saiu"]);
    const suplentes = screen.getAllByTestId("linha-suplente");
    expect(suplentes[0]).toHaveTextContent("João Lima");
    expect(suplentes[1]).toHaveTextContent("Maria Alves");
    const saiu = screen.getByTestId("linha-saiu");
    expect(saiu).toHaveTextContent("Saiu da vaga");
    expect(saiu).toHaveTextContent("Desistiu da vaga");
    expect(saiu).toHaveTextContent("pelo suporte");
    expect(screen.getByTestId("contagem-da-vaga")).toHaveTextContent("1 titular e 2 suplentes");
  });

  it("selo é texto com ícone, não só cor", () => {
    renderBlock();
    const selo = within(screen.getByTestId("cartao-titular")).getByTestId("selo-pessoa");
    expect(selo.textContent).toMatch(/Não respondeu|Confirmou/);
    expect(selo.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("'Chamar agora' só no primeiro suplente aguardando e com canCall", () => {
    renderBlock({
      candidacies: [ana, joaoComTel, mariaC],
      reserves: [reserva, maria],
      reservesView: viewBase({ canCall: true }),
    });
    const [s1, s2] = screen.getAllByTestId("linha-suplente");
    const botao = within(s1).getByRole("link", { name: "Chamar João Lima, suplente 1, agora" });
    expect(botao).toHaveTextContent("Chamar agora");
    expect(botao.className).toContain("min-h-11");
    expect(within(s2).queryByText("Chamar agora")).toBeNull();
  });

  it("sem canCall, ou com chamada aberta: sem 'Chamar agora'", () => {
    renderBlock({ candidacies: [ana, joaoComTel], reserves: [reserva], reservesView: viewBase({ canCall: false }) });
    expect(screen.queryByText("Chamar agora")).toBeNull();
  });

  it("suplente chamado mostra o selo com a hora do prazo", () => {
    renderBlock({
      candidacies: [ana, joaoComTel],
      reserves: [{ ...reserva, status: "OFFERED" }],
      reservesView: viewBase({
        canCall: true,
        openCall: { callId: "c", status: "OPEN", reason: "X", closeReason: null, createdAt: brt("15:00").toISOString(), offeredTo: { candidacyId: "cand-joao", name: "João Lima", position: 1, expiresAt: brt("18:32").toISOString() } },
      }),
    });
    const linha = screen.getByTestId("linha-suplente");
    expect(linha).toHaveTextContent("Chamado · até 18h32");
    expect(linha).toHaveTextContent("Se não aceitar até 18h32, chamamos o próximo.");
    expect(within(linha).queryByText("Chamar agora")).toBeNull();
  });

  it("passos fechados e nada que peça toque dentro deles", () => {
    renderBlock();
    const passos = screen.getByTestId("passos-do-titular");
    expect(passos).not.toHaveAttribute("open");
    expect(passos).toHaveTextContent("Ver os 5 passos de Ana");
    expect(within(passos).queryAllByRole("button")).toHaveLength(0);
    const confirmar = screen.getByRole("button", { name: /Confirmar presença por ele/ });
    expect(confirmar.closest("details")).toBeNull();
    expect(confirmar.className).toContain("min-h-11");
  });

  it("'Confirmar por telefone' fora dos passos, com 44 px, quando a confirmação do dia não foi respondida", () => {
    const props = renderBlock({
      ctx: ctx({ confirmedAt: brt("10:00").toISOString(), ops: opsCom({ presence: presencaCom("SCHEDULED", "Agendado") }) }),
      titular: { ...ana, prestartCheck: { status: "NO_RESPONSE", skipReason: null, voidReason: null, sentAt: brt("14:00").toISOString(), deadlineAt: brt("15:00").toISOString(), answeredAt: null, answerChannel: null, answeredLate: false, contractorDecision: null } },
      onPrestartConfirm: vi.fn(),
    });
    const botao = screen.getByRole("button", { name: "Confirmar por telefone" });
    expect(botao.closest("details")).toBeNull();
    expect(botao.className).toContain("min-h-11");
    fireEvent.click(botao);
    expect(props.onPrestartConfirm).toHaveBeenCalledWith("cand-ana", "Ana Souza");
  });

  it("'Pagamento:' e os avisos do suporte ficam fora dos passos fechados", () => {
    renderBlock({
      payment: <span>nenhum pagamento ao freelancer gerado ainda.</span>,
      ctx: ctx({
        ops: opsCom({
          openSupportCases: [{ id: "c1", reason: "NO_SHOW", status: "OPEN", openedAt: brt("15:00").toISOString(), escalatedAt: null }],
          openContestation: true,
        }),
      }),
    });
    expect(screen.getByTestId("linha-pagamento").closest("details")).toBeNull();
    expect(screen.getByTestId("avisos-do-suporte").closest("details")).toBeNull();
  });

  it("botões de contato em grade, com 44 px no celular", () => {
    renderBlock();
    const ligar = screen.getByRole("link", { name: "Ligar para Ana Souza" });
    expect(ligar.className).toContain("min-h-11");
    expect(ligar.parentElement).toHaveClass("grid", "grid-cols-2", "gap-2");
  });

  it("sem suplente e com candidatos: aviso âmbar com 'Escolher suplentes no lugar da empresa'", () => {
    renderBlock({ reserves: [], reservesView: viewBase({ canChoose: true, candidates: [{}, {}] }) });
    const aviso = screen.getByTestId("aviso-sem-suplente");
    expect(aviso).toHaveTextContent("Esta vaga não tem suplente. Se Ana faltar, não há quem chamar. 2 candidatos podem entrar na lista.");
    expect(aviso).toHaveTextContent("Só a pedido da empresa. Fica registrado que foi o suporte.");
    expect(within(aviso).getByRole("link", { name: "Escolher suplentes no lugar da empresa" })).toHaveAttribute("href", "#suplentes-da-vaga");
  });

  it("sem a lista de suplentes carregada o aviso cai no padrão e não inventa causa", () => {
    renderBlock({ reserves: [] });
    expect(screen.getByTestId("aviso-sem-suplente")).toHaveTextContent("Sem suplente agora.");
  });

  it("pessoas que saíram da lista viram uma frase com link para o histórico", () => {
    renderBlock({
      reserves: [],
      reservesView: viewBase({
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [
            { candidacyId: "a", releaseReason: "ACCEPTED_ELSEWHERE", releasedAt: brt("09:00").toISOString() },
            { candidacyId: "b", releaseReason: "HOLD_ENDED", releasedAt: brt("10:00").toISOString() },
          ],
        },
      }),
    });
    const frase = screen.getByTestId("saidas-da-lista");
    expect(frase).toHaveTextContent("2 pessoas saíram da lista de suplentes");
    expect(within(frase).getByRole("link", { name: "Ver no histórico" })).toHaveAttribute("href", "#suplentes-da-vaga");
  });

  it("'Ver no histórico' troca a aba quando a tela manda a ação", () => {
    const onVerHistorico = vi.fn();
    renderBlock({
      onVerHistorico,
      reserves: [],
      reservesView: viewBase({
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [{ candidacyId: "a", releaseReason: "ACCEPTED_ELSEWHERE", releasedAt: brt("09:00").toISOString() }],
        },
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Ver no histórico" }));
    expect(onVerHistorico).toHaveBeenCalled();
  });

  it("erro nos suplentes: o titular continua na tela", () => {
    renderBlock({ reserves: undefined, reservesError: true });
    expect(screen.getByTestId("cartao-titular")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os suplentes. Verifique a conexão.");
  });
});

describe("Chamar agora e Cancelar a chamada (07/12)", () => {
  const viewCall = (over: Record<string, unknown> = {}) =>
    ({
      enabled: true,
      max: 2,
      holdUntil: brt("17:30").toISOString(),
      principal: null,
      reserves: [],
      eligible: [],
      openCall: null,
      canCall: true,
      history: { calls: [], principalChanges: [] },
      ...over,
    }) as never;
  const joaoTel: VacancyCandidacyItem = { ...joao, providerPhone: "11922223333" };

  it("com onCallNow, 'Chamar agora' é um botão que abre o formulário da seção", () => {
    const onCallNow = vi.fn();
    renderBlock({ candidacies: [ana, joaoTel], reservesView: viewCall(), onCallNow });
    const botao = screen.getByRole("button", { name: "Chamar João Lima, suplente 1, agora" });
    expect(botao.className).toContain("min-h-11");
    fireEvent.click(botao);
    expect(onCallNow).toHaveBeenCalledTimes(1);
  });

  it("suplente chamado: 'Cancelar a chamada (manter Ana)' com 44 px", () => {
    renderBlock({
      candidacies: [ana, joaoTel],
      reservesVacancyId: "vac-1",
      reserves: [{ ...reserva, status: "OFFERED" }],
      reservesView: viewCall({
        openCall: { callId: "call-1", status: "OPEN", reason: "X", closeReason: null, createdAt: brt("15:00").toISOString(), offeredTo: { candidacyId: "cand-joao", name: "João Lima", position: 1, expiresAt: brt("18:32").toISOString() } },
      }),
    });
    const botao = screen.getByRole("button", { name: "Cancelar a chamada (manter Ana)" });
    expect(botao.className).toContain("min-h-11");
    expect(botao.closest("details")).toBeNull();
  });
});

describe("erro ou carregamento do titular não esconde o resto (07/12)", () => {
  it("erro nos candidatos: o erro fica na linha do titular e os suplentes, o aviso e 'saiu da vaga' continuam", () => {
    renderBlock({
      titular: null,
      candidaciesError: true,
      reserves: [reserva],
      reservesView: { enabled: true, max: 2, holdUntil: brt("17:30").toISOString(), principal: null, reserves: [], eligible: [], openCall: null, history: { calls: [], principalChanges: [] } } as never,
    });
    expect(screen.getByText(/Não foi possível carregar quem vai trabalhar/)).toBeInTheDocument();
    expect(screen.getByTestId("linha-suplente")).toHaveTextContent("João Lima");
  });

  it("carregando o titular: esqueleto no lugar do cartão, suplentes à mostra", () => {
    renderBlock({ titular: null, candidaciesLoading: true, candidacies: undefined, reserves: [reserva] });
    expect(screen.getByTestId("titular-esqueleto")).toBeInTheDocument();
    expect(screen.getByTestId("linha-suplente")).toBeInTheDocument();
  });

  it("sem lista de suplentes por erro: o titular continua na tela (e o aviso de falta não inventa causa)", () => {
    renderBlock({ reserves: undefined, reservesError: true });
    expect(screen.getByTestId("cartao-titular")).toBeInTheDocument();
    expect(screen.queryByTestId("aviso-sem-suplente")).toBeNull();
  });
});
