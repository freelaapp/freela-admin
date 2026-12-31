import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { VacancyReservesSection } from "./vacancy-reserves-section";
import type {
  VacancyReserveChange,
  VacancyReservesView,
} from "@/modules/admin/infrastructure/admin-api";
import type { ReserveApprovalRequest } from "@/modules/admin/infrastructure/reserve-approvals-api";

const api = vi.hoisted(() => ({
  getVacancyReserves: vi.fn(),
  adminOpenReserveCall: vi.fn(),
  adminCancelReserveCall: vi.fn(),
  adminReplaceReserves: vi.fn(),
  adminReinstateReserve: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
  adminOpenReserveCall: api.adminOpenReserveCall,
  adminCancelReserveCall: api.adminCancelReserveCall,
  adminReplaceReserves: api.adminReplaceReserves,
  adminReinstateReserve: api.adminReinstateReserve,
}));

vi.mock(
  "@/app/(auth)/fila-do-suporte/_components/approve-on-behalf-dialog",
  () => ({
    ApproveOnBehalfDialog: ({ requestId }: { requestId?: string | null }) => (
      <div role="dialog" aria-label="Aprovar em nome da empresa">{`pedido ${requestId}`}</div>
    ),
  }),
);

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const reserva = (
  id: string,
  name: string,
  position: number,
  status = "HELD",
) => ({
  candidacyId: id,
  name,
  averageRating: 4.8,
  city: "Jundiaí",
  matchScore: 92,
  reserveId: `r-${id}`,
  position,
  status,
  designatedBy: "CONTRACTOR",
});

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-10-31T20:00:00.000Z", // 17:00 em Brasília
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  chosen: [reserva("c-bia", "Bia Lima", 1), reserva("c-cai", "Cai Rocha", 2)],
  candidates: [],
  canChoose: true,
  canCall: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: { calls: [], principalChanges: [] },
};

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <VacancyReservesSection vacancyId="v1" />
    </QueryClientProvider>,
  );
}

describe("VacancyReservesSection (lista escolhida pela empresa, 28/10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("mostra a lista da empresa na ordem, até quando vale e que elas não sabem", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderSection();

    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByText("Suplente 1")).toBeInTheDocument();
    expect(screen.getByText("Suplente 2")).toBeInTheDocument();
    expect(screen.getAllByText("Escolhido pela empresa")).toHaveLength(2);
    expect(screen.getByText(/Valem até 17:00/)).toBeInTheDocument();
    expect(
      screen.getByText(/Cada suplente recebe uma mensagem/),
    ).toBeInTheDocument();
  });

  it('F3: diz quem já aceitou ser suplente e quem ainda precisa ser chamado', async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [
        { ...reserva("c-bia", "Bia Lima", 1), consentGivenAt: "2026-12-12T17:32:00.000Z" },
        { ...reserva("c-cai", "Cai Rocha", 2), consentGivenAt: null },
      ],
    });
    renderSection();

    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    const selos = screen.getAllByTestId("aceite-suplente");
    expect(selos).toHaveLength(2);
    expect(selos[0]).toHaveTextContent(
      "✓ Aceitou ser suplente em 12/12 às 14:32: se o titular sair com a vaga paga, pode assumir sozinho",
    );
    expect(selos[1]).toHaveTextContent(
      "Ainda não aceitou ser suplente: se o titular sair, precisa ser chamado",
    );
  });

  it("sem o campo da F3 na API, o cartão continua como antes", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderSection();
    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByTestId("aceite-suplente")).not.toBeInTheDocument();
  });

  it('lista escolhida e vaga ainda não paga: sem "Chamar suplente", com o motivo', async () => {
    api.getVacancyReserves.mockResolvedValue({ ...VIEW, canCall: false });
    renderSection();

    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Chamar suplente/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/depois que a empresa pagar a vaga/),
    ).toBeInTheDocument();
  });

  it("empresa não escolheu: diz isso e quantos outros candidatos poderiam entrar", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [],
      canCall: false,
      candidates: [{ candidacyId: "c-davi", name: "Davi Melo" }],
    });
    renderSection();

    expect(
      await screen.findByText(
        "A empresa não escolheu suplentes. 1 outro candidato pode entrar na lista; a empresa marca no botão Escolher como suplente de cada candidato, na tela da vaga.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Chamar suplente/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/topou/)).not.toBeInTheDocument();
  });

  it("API anterior (sem chosen/canCall): usa reserves e deixa chamar", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: undefined,
      candidates: undefined,
      canChoose: undefined,
      canCall: undefined,
      reserves: [reserva("c-bia", "Bia Lima", 1, "HELD")],
    });
    renderSection();

    expect(await screen.findByText("Bia Lima")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Chamar suplente/ }),
    ).toBeInTheDocument();
  });

  it('"Chamar suplente" manda o motivo com a chave de idempotência', async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall.mockResolvedValue({});
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: /Chamar suplente/ }),
    );
    expect(
      screen.getByText("Chamar Bia (suplente 1) no lugar da empresa?"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Não confirmou presença"));
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() =>
      expect(api.adminOpenReserveCall).toHaveBeenCalledWith(
        "v1",
        { reason: "PRESTART_NO_RESPONSE" },
        expect.stringMatching(/^admin-reserve-v1-/),
      ),
    );
  });

  it("nenhum motivo vem marcado: sem escolher, não dá para chamar", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: /Chamar suplente/ }),
    );
    for (const nome of [
      "Não confirmou presença",
      "Avisou que não vai",
      "Outro motivo",
    ]) {
      expect(screen.getByLabelText(nome)).not.toBeChecked();
    }
    const chamar = screen.getByRole("button", { name: "Chamar Bia" });
    expect(chamar).toBeDisabled();
    fireEvent.click(chamar);
    expect(api.adminOpenReserveCall).not.toHaveBeenCalled();
  });

  it("a API recusa (titular já confirmou): mostra a mensagem dela e desmarca o motivo", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    const erro = Object.assign(new Error("422"), {
      isAxiosError: true,
      response: {
        status: 422,
        data: {
          error: {
            code: "RESERVE_CALL_PRINCIPAL_ALREADY_CONFIRMED",
            message:
              "Este freelancer já confirmou presença. Escolha outro motivo.",
          },
        },
      },
    });
    api.adminOpenReserveCall.mockRejectedValue(erro);
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: /Chamar suplente/ }),
    );
    fireEvent.click(screen.getByLabelText("Não confirmou presença"));
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Este freelancer já confirmou presença. Escolha outro motivo.",
      ),
    );
    expect(screen.getByLabelText("Não confirmou presença")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Chamar Bia" })).toBeDisabled();
  });

  it('"Outro motivo" só chama com a nota', async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall.mockResolvedValue({});
    renderSection();

    fireEvent.click(
      await screen.findByRole("button", { name: /Chamar suplente/ }),
    );
    fireEvent.click(screen.getByLabelText("Outro motivo"));
    expect(screen.getByRole("button", { name: "Chamar Bia" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "empresa pediu por telefone" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() =>
      expect(api.adminOpenReserveCall).toHaveBeenCalledWith(
        "v1",
        { reason: "CONTRACTOR_CHOICE", note: "empresa pediu por telefone" },
        expect.any(String),
      ),
    );
  });

  it("chamada aberta: mostra quem foi chamada e cancela mantendo o escolhido", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [
        reserva("c-bia", "Bia Lima", 1, "OFFERED"),
        reserva("c-cai", "Cai Rocha", 2),
      ],
      canCall: false,
      openCall: {
        callId: "call-1",
        status: "OPEN",
        reason: "PRESTART_NO_RESPONSE",
        closeReason: null,
        createdAt: "2026-10-31T18:30:00.000Z",
        offeredTo: {
          candidacyId: "c-bia",
          name: "Bia",
          position: 1,
          expiresAt: "2026-10-31T18:45:00.000Z",
        },
      },
    });
    api.adminCancelReserveCall.mockResolvedValue(undefined);
    renderSection();

    expect(
      await screen.findByText(
        /Chamada aberta: Bia \(suplente 1\) tem até 15:45/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Chamar suplente/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Cancelar a chamada (manter Ana)" }),
    );

    await waitFor(() =>
      expect(api.adminCancelReserveCall).toHaveBeenCalledWith("v1", "call-1"),
    );
  });

  const doisChamados = (alsoOfferedTo?: unknown) => ({
    ...VIEW,
    chosen: [reserva("c-bia", "Bia Lima", 1, "OFFERED"), reserva("c-cai", "Cai Rocha", 2, "OFFERED")],
    canCall: false,
    openCall: {
      callId: "call-1",
      status: "OPEN",
      reason: "PRESTART_NO_RESPONSE",
      closeReason: null,
      createdAt: "2026-10-31T18:30:00.000Z",
      offeredTo: { candidacyId: "c-bia", name: "Bia", position: 1, expiresAt: "2026-10-31T18:45:00.000Z" },
      ...(alsoOfferedTo === undefined ? {} : { alsoOfferedTo }),
    },
  });

  it("dois chamados juntos: os dois nomes e o prazo que vai mais longe", async () => {
    api.getVacancyReserves.mockResolvedValue(
      doisChamados([{ name: "Cai Rocha", position: 2, expiresAt: "2026-10-31T18:50:00.000Z" }]),
    );
    renderSection();

    expect(
      await screen.findByText(
        "Chamada aberta: chamamos Bia e Cai. Quem aceitar primeiro até 15:50 entra no lugar.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\(suplente 1\) tem até/)).not.toBeInTheDocument();
  });

  it("dois chamados juntos sem prazo na resposta: a frase sai sem hora", async () => {
    const semPrazo = doisChamados([{ name: "Cai Rocha", position: 2, expiresAt: null }]);
    api.getVacancyReserves.mockResolvedValue({
      ...semPrazo,
      openCall: { ...semPrazo.openCall, offeredTo: { ...semPrazo.openCall.offeredTo, expiresAt: null } },
    });
    renderSection();

    expect(
      await screen.findByText("Chamada aberta: chamamos Bia e Cai. Quem aceitar primeiro entra no lugar."),
    ).toBeInTheDocument();
  });

  it('"Chamar suplente" com dois chamados: o aviso diz os dois nomes', async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall.mockResolvedValue(
      doisChamados([{ name: "Cai Rocha", position: 2, expiresAt: "2026-10-31T18:50:00.000Z" }]).openCall,
    );
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: /Chamar suplente/ }));
    fireEvent.click(screen.getByLabelText("Não confirmou presença"));
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Chamamos Bia e Cai."));
  });

  it("alsoOfferedTo vazio: a frase de um só", async () => {
    api.getVacancyReserves.mockResolvedValue(doisChamados([]));
    renderSection();

    expect(await screen.findByText(/Chamada aberta: Bia \(suplente 1\) tem até 15:45/)).toBeInTheDocument();
  });

  it("histórico: quem perdeu para o outro não aparece como \"na espera\"", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      history: {
        principalChanges: [],
        calls: [
          {
            id: "call-9",
            status: "FILLED",
            reason: "PRESTART_NO_RESPONSE",
            note: null,
            closeReason: null,
            requestedByKind: "SYSTEM",
            replacedCandidacyId: "c-ana",
            filledByCandidacyId: "c-bia",
            createdAt: "2026-10-31T18:30:00.000Z",
            closedAt: "2026-10-31T18:40:00.000Z",
            offers: [
              { candidacyId: "c-bia", position: 1, status: "ACCEPTED" },
              { candidacyId: "c-cai", position: 2, status: "HELD" },
            ],
          },
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(/Cai Rocha \(suplente 2\): outra pessoa aceitou primeiro/),
    ).toBeInTheDocument();
  });

  it("histórico: troca e chamada, com nomes e quem pediu", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      principal: { candidacyId: "c-bia", name: "Bia Lima" },
      chosen: [reserva("c-cai", "Cai Rocha", 1)],
      history: {
        calls: [
          {
            id: "call-1",
            status: "FILLED",
            reason: "PRINCIPAL_WITHDREW",
            note: null,
            closeReason: null,
            requestedByKind: "SYSTEM",
            replacedCandidacyId: "c-ana",
            filledByCandidacyId: "c-bia",
            createdAt: "2026-10-31T17:00:00.000Z",
            closedAt: "2026-10-31T17:05:00.000Z",
            offers: [
              {
                candidacyId: "c-bia",
                position: 1,
                status: "ACCEPTED",
                offeredAt: "2026-10-31T17:00:00.000Z",
                offerExpiresAt: "2026-10-31T17:15:00.000Z",
              },
            ],
          },
        ],
        principalChanges: [
          {
            id: "pc-1",
            kind: "SUBSTITUTED",
            fromCandidacyId: "c-ana",
            toCandidacyId: "c-bia",
            reason: "PRINCIPAL_WITHDREW",
            note: null,
            actorKind: "SYSTEM",
            occurredAt: "2026-10-31T17:05:00.000Z",
          },
        ],
      },
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <VacancyReservesSection
          vacancyId="v1"
          candidacies={[{ id: "c-ana", providerName: "Ana Souza" } as never]}
        />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/Ana Souza saiu e Bia Lima entrou/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/o sistema chamou o suplente no lugar de Ana Souza/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bia Lima \(suplente 1\): aceitou/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Um suplente aceitou: Bia Lima entrou/),
    ).toBeInTheDocument();
  });

  describe("o suporte escolhe no lugar da empresa (ponte até o app 1.0.45)", () => {
    const pessoa = (id: string, name: string) => ({ candidacyId: id, name });
    const SEM_LISTA: VacancyReservesView = {
      ...VIEW,
      chosen: [],
      canCall: false,
      candidates: [
        pessoa("c-bia", "Bia Lima"),
        pessoa("c-cai", "Cai Rocha"),
        pessoa("c-davi", "Davi Melo"),
      ],
    };

    it("marca na ordem do toque, avisa o que acontece e guarda", async () => {
      api.getVacancyReserves.mockResolvedValue(SEM_LISTA);
      api.adminReplaceReserves.mockResolvedValue(SEM_LISTA);
      renderSection();

      fireEvent.click(
        await screen.findByRole("button", {
          name: "Escolher suplentes no lugar da empresa",
        }),
      );
      expect(screen.getByText(/Só quando a empresa pedir/)).toBeInTheDocument();
      expect(screen.getByText(/Ninguém é avisado agora/)).toBeInTheDocument();
      expect(screen.getByText(/Escolhido pelo suporte/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("checkbox", { name: "Cai Rocha" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Bia Lima" }));
      expect(
        screen.getByRole("checkbox", { name: "Cai Rocha, suplente 1" }),
      ).toBeChecked();
      expect(
        screen.getByRole("checkbox", { name: "Davi Melo" }),
      ).toBeDisabled();
      expect(
        screen.getByText("Máximo de 2. Desmarque uma para trocar."),
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: "Guardar 2 suplentes" }),
      );

      await waitFor(() =>
        expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", [
          "c-cai",
          "c-bia",
        ]),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Suplentes guardados: 1 Cai · 2 Bia.",
        ),
      );
    });

    it("ninguém aceito ainda (29/10): a seção aparece e o suporte já pode escolher", async () => {
      const ANTES_DO_ACEITE: VacancyReservesView = {
        ...SEM_LISTA,
        principal: null,
      };
      api.getVacancyReserves.mockResolvedValue(ANTES_DO_ACEITE);
      api.adminReplaceReserves.mockResolvedValue(ANTES_DO_ACEITE);
      renderSection();

      expect(
        await screen.findByText(
          /Ninguém aceito ainda e a empresa não escolheu suplentes\. 3 candidatos podem entrar na lista, antes ou depois do aceite/,
        ),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", {
          name: "Escolher suplentes no lugar da empresa",
        }),
      );
      fireEvent.click(screen.getByRole("checkbox", { name: "Bia Lima" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Guardar 1 suplente" }),
      );

      await waitFor(() =>
        expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", ["c-bia"]),
      );
    });

    it("ninguém aceito e fora do prazo (canChoose falso): não mostra nada", async () => {
      api.getVacancyReserves.mockResolvedValue({
        ...SEM_LISTA,
        principal: null,
        canChoose: false,
        candidates: [],
      });
      const { container } = renderSection();
      await waitFor(() => expect(api.getVacancyReserves).toHaveBeenCalled());
      expect(container).toBeEmptyDOMElement();
    });

    it("lista já escolhida: vem marcada; desmarcar a 1 sobe a 2", async () => {
      api.getVacancyReserves.mockResolvedValue({
        ...VIEW,
        candidates: [pessoa("c-davi", "Davi Melo")],
      });
      api.adminReplaceReserves.mockResolvedValue(VIEW);
      renderSection();

      fireEvent.click(
        await screen.findByRole("button", {
          name: "Mudar suplentes no lugar da empresa",
        }),
      );
      expect(
        screen.getByRole("button", { name: "Guardar 2 suplentes" }),
      ).toBeDisabled();
      fireEvent.click(
        screen.getByRole("checkbox", { name: "Bia Lima, suplente 1" }),
      );
      expect(
        screen.getByRole("checkbox", { name: "Cai Rocha, suplente 1" }),
      ).toBeChecked();
      fireEvent.click(screen.getByRole("checkbox", { name: "Davi Melo" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Guardar 2 suplentes" }),
      );

      await waitFor(() =>
        expect(api.adminReplaceReserves).toHaveBeenCalledWith("v1", [
          "c-cai",
          "c-davi",
        ]),
      );
    });

    it("erro da API: mostra a mensagem e o editor continua aberto", async () => {
      api.getVacancyReserves.mockResolvedValue(SEM_LISTA);
      api.adminReplaceReserves.mockRejectedValue({
        isAxiosError: true,
        response: {
          data: { error: { message: "A empresa bloqueou esta pessoa." } },
        },
      });
      renderSection();

      fireEvent.click(
        await screen.findByRole("button", {
          name: "Escolher suplentes no lugar da empresa",
        }),
      );
      fireEvent.click(screen.getByRole("checkbox", { name: "Bia Lima" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Guardar 1 suplente" }),
      );

      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(
        screen.getByRole("group", {
          name: "Escolher suplentes no lugar da empresa",
        }),
      ).toBeInTheDocument();
    });

    it("API anterior (sem canChoose) ou chamada aberta: não oferece escolher", async () => {
      api.getVacancyReserves.mockResolvedValue({
        ...SEM_LISTA,
        canChoose: undefined,
      });
      renderSection();
      expect(
        await screen.findByText(/A empresa não escolheu suplentes/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /suplentes no lugar da empresa/ }),
      ).not.toBeInTheDocument();
    });
  });

  it("histórico da lista: quem escolheu, quem tirou (com e-mail) e quem saiu sozinho", async () => {
    const linha = (over: Record<string, unknown>) => ({
      reserveId: `r-${over.candidacyId}-${over.designatedAt}`,
      position: 1,
      status: "RELEASED",
      callId: null,
      designatedBy: "CONTRACTOR",
      designatedByLabel: "rafael@bardoze.com",
      releaseReason: null,
      releasedBy: null,
      releasedByLabel: null,
      releasedAt: null,
      ...over,
    });
    const T1 = "2026-10-31T14:05:00.000Z";
    const T2 = "2026-10-31T14:20:00.000Z";
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [reserva("c-cai", "Cai Rocha", 2)],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          linha({
            candidacyId: "c-cai",
            name: "Cai Rocha",
            position: 2,
            status: "HELD",
            designatedBy: "ADMIN",
            designatedByLabel: "suporte@freela.com",
            designatedAt: T2,
          }),
          linha({
            candidacyId: "c-davi",
            name: "Davi Melo",
            position: 2,
            designatedAt: T1,
            releaseReason: "REPLACED_BY_CONTRACTOR",
            releasedBy: "ADMIN",
            releasedByLabel: "suporte@freela.com",
            releasedAt: T2,
          }),
          linha({
            candidacyId: "c-bia",
            name: "Bia Lima",
            designatedAt: T1,
            releaseReason: "ACCEPTED_ELSEWHERE",
            releasedAt: "2026-10-31T15:00:00.000Z",
          }),
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(
        /a empresa escolheu os suplentes: 1 Bia Lima · 2 Davi Melo \(rafael@bardoze.com\)/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /o suporte escolheu os suplentes: 2 Cai Rocha; tirou Davi Melo da lista de suplentes \(suporte@freela.com\)/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Bia Lima saiu da lista de suplentes: foi escolhido em outra vaga no mesmo horário/,
      ),
    ).toBeInTheDocument();
  });

  it("fluxo v2 (B1/C1): o sistema escolheu, a empresa removeu com 1 toque e o suplente saiu pela prontidão", async () => {
    const linha = (over: Record<string, unknown>) => ({
      reserveId: `r-${over.candidacyId}-${over.designatedAt}`,
      position: 1,
      status: "RELEASED",
      callId: null,
      designatedBy: "SYSTEM",
      designatedByLabel: null,
      releaseReason: null,
      releasedBy: null,
      releasedByLabel: null,
      releasedAt: null,
      ...over,
    });
    const T1 = "2026-11-04T14:05:00.000Z";
    const T2 = "2026-11-04T14:20:00.000Z";
    const T3 = "2026-11-04T18:00:00.000Z";
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [reserva("c-cai", "Cai Rocha", 1)],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          linha({
            candidacyId: "c-davi",
            name: "Davi Melo",
            position: 2,
            designatedAt: T1,
            releaseReason: "REMOVED_BY_CONTRACTOR",
            releasedBy: "CONTRACTOR",
            releasedByLabel: "rafael@bardoze.com",
            releasedAt: T2,
          }),
          linha({
            candidacyId: "c-bia",
            name: "Bia Lima",
            designatedAt: T1,
            status: "LEFT",
            releaseReason: "NOT_READY",
            releasedAt: T3,
          }),
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(/o sistema escolheu os suplentes: 1 Bia Lima · 2 Davi Melo/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/tirou Davi Melo da lista de suplentes \(rafael@bardoze.com\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Bia Lima saiu da lista de suplentes: disse que não pode ficar de prontidão/,
      ),
    ).toBeInTheDocument();
  });

  it('fluxo v2 (B2): quem tocou em "Sair da fila" aparece com o motivo', async () => {
    const linha = (over: Record<string, unknown>) => ({
      reserveId: `r-${over.candidacyId}-${over.designatedAt}`,
      position: 1,
      status: "RELEASED",
      callId: null,
      designatedBy: "SYSTEM",
      designatedByLabel: null,
      releaseReason: null,
      releasedBy: null,
      releasedByLabel: null,
      releasedAt: null,
      ...over,
    });
    const T1 = "2026-11-04T14:00:00.000Z";
    const T2 = "2026-11-04T16:10:00.000Z";
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [reserva("c-cai", "Cai Rocha", 1)],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          linha({
            candidacyId: "c-bia",
            name: "Bia Lima",
            designatedAt: T1,
            status: "LEFT",
            releaseReason: "LEFT_QUEUE",
            releasedAt: T2,
          }),
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(/Bia Lima saiu da lista de suplentes: tocou em "Sair da fila"/),
    ).toBeInTheDocument();
  });

  it("histórico da lista: mudar a ordem e o fim pelo prazo", async () => {
    const T = "2026-10-31T14:30:00.000Z";
    const base = {
      callId: null,
      designatedBy: "CONTRACTOR",
      designatedByLabel: null,
      releasedBy: null,
      releasedByLabel: null,
    };
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          {
            ...base,
            reserveId: "r-cai-2",
            candidacyId: "c-cai",
            name: "Cai Rocha",
            position: 1,
            status: "RELEASED",
            designatedAt: T,
            releaseReason: "HOLD_ENDED",
            releasedAt: "2026-10-31T20:00:00.000Z",
          },
          {
            ...base,
            reserveId: "r-cai-1",
            candidacyId: "c-cai",
            name: "Cai Rocha",
            position: 2,
            status: "RELEASED",
            designatedAt: "2026-10-31T14:00:00.000Z",
            releaseReason: "REORDERED",
            releasedAt: T,
          },
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(/a empresa mudou a ordem: Cai Rocha passou para 1/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/a lista de suplentes terminou: prazo das 17:00/),
    ).toBeInTheDocument();
  });

  it("lote 3: a posição da ESCOLHA (o 2 subiu para 1), nome completo e \"Nenhum suplente ativo agora\"", async () => {
    const T1 = "2026-11-04T18:00:00.000Z";
    const base = {
      callId: null,
      designatedBy: "CONTRACTOR",
      designatedByLabel: "rafael@bardoze.com",
      designatedAt: T1,
      releasedBy: null,
      releasedByLabel: null,
    };
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [],
      reserves: [],
      candidates: [],
      eligible: [],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          {
            ...base,
            reserveId: "r-ana",
            candidacyId: "c-ana",
            name: "Ana Souza",
            position: 1,
            designatedPosition: 1,
            status: "LEFT",
            releaseReason: "LEFT_QUEUE",
            releasedAt: "2026-11-04T18:30:00.000Z",
          },
          {
            ...base,
            reserveId: "r-bia",
            candidacyId: "c-bia",
            name: "Bia Lima",
            position: 1,
            designatedPosition: 2,
            status: "RELEASED",
            releaseReason: "HOLD_ENDED",
            releasedAt: "2026-11-04T20:00:00.000Z",
          },
        ],
      },
    });
    renderSection();

    expect(
      await screen.findByText(/a empresa escolheu os suplentes: 1 Ana Souza · 2 Bia Lima/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ana Souza saiu da lista de suplentes: tocou em "Sair da fila"/)).toBeInTheDocument();
    expect(screen.getByText("Nenhum suplente ativo agora.")).toBeInTheDocument();
    expect(screen.queryByText(/A empresa não escolheu suplentes/)).not.toBeInTheDocument();
  });

  it('lote 3: o motivo "Não chegou" e "pelo sistema" (não o código cru nem "por o sistema")', async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      history: {
        calls: [],
        principalChanges: [
          {
            id: "pc-1",
            kind: "SUBSTITUTED",
            fromCandidacyId: "c-ana",
            toCandidacyId: "c-bia",
            reason: "PRINCIPAL_NOT_ARRIVED",
            actorKind: "SYSTEM",
            note: null,
            occurredAt: "2026-11-04T18:20:00.000Z",
          },
        ],
        reserveChanges: [],
      },
    });
    renderSection();

    expect(await screen.findByText("Não chegou (a empresa avisou) · pelo sistema")).toBeInTheDocument();
    expect(screen.queryByText(/PRINCIPAL_NOT_ARRIVED/)).not.toBeInTheDocument();
    expect(screen.queryByText(/por o sistema/)).not.toBeInTheDocument();
  });

  describe("risco trabalhista F1: quem aprovou a troca", () => {
    const troca = (over: object = {}) => ({
      id: "pc-1",
      kind: "SUBSTITUTED",
      fromCandidacyId: "c-ana",
      toCandidacyId: "c-bia",
      reason: "PRINCIPAL_WITHDREW",
      actorKind: "CONTRACTOR",
      note: null,
      occurredAt: "2026-11-23T17:05:00.000Z",
      ...over,
    });
    const withChanges = (...changes: object[]) =>
      api.getVacancyReserves.mockResolvedValue({
        ...VIEW,
        history: { calls: [], principalChanges: changes, reserveChanges: [] },
      });

    it("mostra a linha Base com o texto pronto da API", async () => {
      withChanges(
        troca({
          approvalBasis: "COMPANY_LIST",
          approvedByLabel: "Lista da empresa (fulano@x.com, 23/11/2026 14:05)",
        }),
      );
      renderSection();
      expect(
        await screen.findByText("Base: Lista da empresa (fulano@x.com, 23/11/2026 14:05)"),
      ).toBeInTheDocument();
    });

    it("sem o texto da API usa o fallback; sem registro mostra troca anterior ao controle", async () => {
      withChanges(
        troca({ id: "pc-1", approvalBasis: "SUPPORT", occurredAt: "2026-11-23T18:00:00.000Z" }),
        troca({ id: "pc-2", approvalBasis: null }),
      );
      renderSection();
      expect(await screen.findByText("Base: Suporte")).toBeInTheDocument();
      expect(screen.getByText("Base: Sem registro (troca anterior ao controle)")).toBeInTheDocument();
    });

    it("API antiga (sem os campos): a linha Base não aparece", async () => {
      withChanges(troca());
      renderSection();
      expect(await screen.findByText(/Desistiu da vaga/)).toBeInTheDocument();
      expect(screen.queryByText(/Base:/)).not.toBeInTheDocument();
    });
  });

  describe('E7: "Recolocar como suplente"', () => {
    const T1 = "2026-11-18T04:31:00.000Z";
    const T2 = "2026-11-18T13:40:00.000Z";
    const saida = (
      over: Partial<VacancyReserveChange> &
        Pick<VacancyReserveChange, "candidacyId" | "name" | "status">,
    ): VacancyReserveChange => ({
      reserveId: `r-${over.candidacyId}-${over.status}`,
      position: 1,
      callId: "call-1",
      designatedBy: "CONTRACTOR",
      designatedByLabel: "rafael@bardoze.com",
      designatedAt: "2026-11-17T21:38:00.000Z",
      releaseReason: null,
      releasedBy: null,
      releasedByLabel: null,
      releasedAt: null,
      reinstatedAt: null,
      ...over,
    });
    /** Caso Spoleto: as duas suplentes deixaram vencer de madrugada; lista vazia, sem chamada. */
    const SPOLETO: VacancyReservesView = {
      ...VIEW,
      chosen: [],
      canCall: false,
      canReinstate: true,
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          saida({ candidacyId: "c-bia", name: "Bia Lima", status: "EXPIRED" }),
          saida({
            candidacyId: "c-cai",
            name: "Cai Rocha",
            position: 2,
            status: "DECLINED",
          }),
          saida({
            candidacyId: "c-davi",
            name: "Davi Melo",
            status: "RELEASED",
            callId: null,
            releaseReason: "ACCEPTED_ELSEWHERE",
            releasedAt: T1,
          }),
        ],
      },
    };

    it("lista quem não pôde ou não respondeu (não quem saiu por outro motivo) e recoloca", async () => {
      api.getVacancyReserves.mockResolvedValue(SPOLETO);
      api.adminReinstateReserve.mockResolvedValue({
        ...SPOLETO,
        chosen: [reserva("c-bia", "Bia Lima", 1)],
      });
      renderSection();

      const grupo = await screen.findByRole("group", { name: "Saíram da lista" });
      expect(grupo).toHaveTextContent("Bia Lima");
      expect(grupo).toHaveTextContent("não respondeu a tempo");
      expect(grupo).toHaveTextContent("Cai Rocha");
      expect(grupo).toHaveTextContent("não pôde quando foi chamado");
      expect(grupo).not.toHaveTextContent("Davi Melo");

      fireEvent.click(
        screen.getAllByRole("button", { name: /Recolocar como suplente/ })[0],
      );

      await waitFor(() =>
        expect(api.adminReinstateReserve).toHaveBeenCalledWith(
          "v1",
          "r-c-bia-EXPIRED",
        ),
      );
      expect(window.confirm).toHaveBeenCalledWith(
        expect.stringContaining(
          "Entra no fim da lista e recebe o aviso de suplente quando a vaga estiver paga",
        ),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("Bia voltou como suplente 1."),
      );
    });

    it('vaga sem titular (desistiu de madrugada): manda tocar em "Chamar suplente" em seguida', async () => {
      api.getVacancyReserves.mockResolvedValue({ ...SPOLETO, principal: null });
      api.adminReinstateReserve.mockResolvedValue({
        ...SPOLETO,
        principal: null,
        chosen: [reserva("c-bia", "Bia Lima", 1)],
      });
      renderSection();

      fireEvent.click(
        (await screen.findAllByRole("button", { name: /Recolocar como suplente/ }))[0],
      );

      await waitFor(() => expect(api.adminReinstateReserve).toHaveBeenCalled());
      expect(window.confirm).toHaveBeenCalledWith(
        expect.stringContaining(
          'A vaga está sem titular: Bia só fica sabendo quando for chamada, então toque em "Chamar suplente" em seguida.',
        ),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          'Bia voltou como suplente 1. Toque em "Chamar suplente" para oferecer a vaga.',
        ),
      );
    });

    it("com chamada aberta: o aviso diz que só recebe a oferta se ninguém antes aceitar", async () => {
      api.getVacancyReserves.mockResolvedValue({
        ...SPOLETO,
        chosen: [reserva("c-cai", "Cai Rocha", 1, "OFFERED")],
        openCall: {
          callId: "call-2",
          status: "OPEN",
          reason: "PRINCIPAL_UNCONFIRMED",
          closeReason: null,
          createdAt: "2026-11-18T11:17:00.000Z",
          offeredTo: {
            candidacyId: "c-cai",
            name: "Cai Rocha",
            position: 1,
            expiresAt: "2026-11-18T11:32:00.000Z",
          },
        },
      });
      api.adminReinstateReserve.mockResolvedValue(SPOLETO);
      renderSection();

      fireEvent.click(
        await screen.findByRole("button", { name: /Recolocar como suplente/ }),
      );

      await waitFor(() => expect(api.adminReinstateReserve).toHaveBeenCalled());
      expect(window.confirm).toHaveBeenCalledWith(
        expect.stringContaining("só recebe a oferta se ninguém antes aceitar"),
      );
      // Quem está na lista agora (a Cai, chamada) não aparece entre as saídas.
      expect(
        screen.getByRole("group", { name: "Saíram da lista" }),
      ).not.toHaveTextContent("Cai Rocha");
    });

    it("a API recusa (ocupada no horário): mostra a mensagem dela", async () => {
      api.getVacancyReserves.mockResolvedValue(SPOLETO);
      api.adminReinstateReserve.mockRejectedValue({
        isAxiosError: true,
        response: {
          status: 409,
          data: {
            error: {
              code: "PROVIDER_SCHEDULE_CONFLICT",
              message: "Esta pessoa já foi escolhida para outro serviço no mesmo horário.",
            },
          },
        },
      });
      renderSection();

      fireEvent.click(
        (await screen.findAllByRole("button", { name: /Recolocar como suplente/ }))[0],
      );

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Esta pessoa já foi escolhida para outro serviço no mesmo horário.",
        ),
      );
    });

    it("API anterior (sem canReinstate), lista fechada ou cheia: sem o botão", async () => {
      api.getVacancyReserves.mockResolvedValue({ ...SPOLETO, canReinstate: undefined });
      const { unmount } = renderSection();
      expect(await screen.findByText(/Nenhum suplente ativo agora/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Recolocar como suplente/ }),
      ).not.toBeInTheDocument();
      unmount();

      api.getVacancyReserves.mockResolvedValue({ ...SPOLETO, canReinstate: false });
      renderSection();
      expect(await screen.findByText(/Nenhum suplente ativo agora/)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Recolocar como suplente/ }),
      ).not.toBeInTheDocument();
    });

    it("já recolocada: some das saídas e o histórico diz que o suporte recolocou", async () => {
      api.getVacancyReserves.mockResolvedValue({
        ...SPOLETO,
        chosen: [{ ...reserva("c-bia", "Bia Lima", 1), designatedBy: "ADMIN" }],
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [
            saida({
              reserveId: "r-bia-novo",
              candidacyId: "c-bia",
              name: "Bia Lima",
              status: "HELD",
              callId: null,
              designatedBy: "ADMIN",
              designatedByLabel: "suporte@freela.com",
              designatedAt: T2,
            }),
            saida({
              candidacyId: "c-bia",
              name: "Bia Lima",
              status: "EXPIRED",
              reinstatedAt: T2,
            }),
            saida({
              candidacyId: "c-cai",
              name: "Cai Rocha",
              position: 2,
              status: "DECLINED",
            }),
          ],
        },
      });
      renderSection();

      expect(
        await screen.findByText(
          /o suporte recolocou Bia Lima como suplente 1 \(suporte@freela\.com\)/,
        ),
      ).toBeInTheDocument();
      const grupo = screen.getByRole("group", { name: "Saíram da lista" });
      expect(grupo).not.toHaveTextContent("Bia Lima");
      expect(grupo).toHaveTextContent("Cai Rocha");
    });
  });

  it("chave desligada e sem histórico: não mostra nada", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      enabled: false,
      chosen: [],
    });
    const { container } = renderSection();
    await waitFor(() => expect(api.getVacancyReserves).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("erro da API (vaga de outro módulo): não mostra nada", async () => {
    api.getVacancyReserves.mockRejectedValue(new Error("404"));
    const { container } = renderSection();
    await waitFor(() => expect(api.getVacancyReserves).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("VacancyReservesSection: OK da empresa para o suplente (F2, E6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  const pedido = (over: Partial<ReserveApprovalRequest> = {}): ReserveApprovalRequest => ({
    requestId: "q1",
    version: 2,
    status: "OPEN",
    trigger: "CALL_OPENED",
    callReason: "PRINCIPAL_WITHDREW",
    title: "Ana não vai mais",
    subject: { candidacyId: "c-ana", firstName: "Ana" },
    suggested: {
      reserveId: "r-c-bia",
      candidacyId: "c-bia",
      name: "Bia Lima",
      firstName: "Bia",
      profileImage: null,
      averageRating: 4.8,
      completedServices: 32,
      distanceInKm: 2.1,
      workedHereCount: 0,
      confirmedAvailable: true,
      position: 1,
    },
    vacancy: { title: "Garçom", startTime: "2026-10-31T21:00:00.000Z", endTime: "2026-11-01T02:00:00.000Z" },
    deadlineAt: "2026-10-31T17:30:00.000Z", // 14:30 em Brasília
    expiredAt: null,
    createdAt: "2026-10-31T16:10:00.000Z",
    optionsCount: 2,
    decision: null,
    offer: null,
    ...over,
  });

  const comChave = (over: Partial<VacancyReservesView> & Record<string, unknown> = {}) =>
    ({
      ...VIEW,
      chosen: [
        {
          ...reserva("c-bia", "Bia Lima", 1),
          designatedBy: "SYSTEM",
          approval: { status: "PROPOSED", basis: null, byName: null, at: null, requestId: "q1", requestStatus: "OPEN", deadlineAt: "2026-10-31T17:30:00.000Z", version: 2 },
        },
        { ...reserva("c-cai", "Cai Rocha", 2), designatedBy: "CONTRACTOR", approval: { status: "APPROVED", basis: "COMPANY_LIST", byName: "Carla Mendes", at: "2026-10-31T15:00:00.000Z", requestId: null, requestStatus: null, deadlineAt: null, version: null } },
      ],
      approvalRequests: [pedido()],
      policy: { autoApproveNext: false, version: 0, setBy: null, editable: true, lockedReason: null },
      ...over,
    }) as unknown as VacancyReservesView;

  it("pedido pendente: selo âmbar com o prazo, sem o botão Abrir o caso, com Aprovar em nome da empresa", async () => {
    api.getVacancyReserves.mockResolvedValue(comChave());
    renderSection();
    expect(await screen.findByText("Pedido de OK aberto")).toBeInTheDocument();
    expect(screen.getByText("Aguardando o OK da empresa até 14:30")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir o caso" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar em nome da empresa" }));
    expect(await screen.findByRole("dialog", { name: "Aprovar em nome da empresa" })).toHaveTextContent("pedido q1");
  });

  it("pedido vencido: diz que o caso está aberto na fila e dá o link Abrir o caso", async () => {
    api.getVacancyReserves.mockResolvedValue(
      comChave({ approvalRequests: [pedido({ status: "EXPIRED", expiredAt: "2026-10-31T17:30:00.000Z" })] }),
    );
    renderSection();
    expect(
      await screen.findByText("O prazo da empresa venceu às 14:30. Caso aberto na fila do suporte."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o caso" })).toHaveAttribute("href", "/fila-do-suporte");
    expect(screen.getByRole("button", { name: "Aprovar em nome da empresa" })).toBeInTheDocument();
  });

  it("pedido já decidido não ganha o bloco", async () => {
    api.getVacancyReserves.mockResolvedValue(
      comChave({ approvalRequests: [pedido({ status: "APPROVED" })] }),
    );
    renderSection();
    await screen.findByText("Bia Lima");
    expect(screen.queryByText("Pedido de OK aberto")).not.toBeInTheDocument();
  });

  it("selo da linha: sugestão sem OK, e o selo de quem foi aprovado", async () => {
    api.getVacancyReserves.mockResolvedValue(comChave());
    renderSection();
    expect(await screen.findByText("Sugestão do sistema, sem OK")).toBeInTheDocument();
    expect(screen.queryByText("Escolhido pelo sistema")).not.toBeInTheDocument();
    expect(screen.getByText("Escolhido pela empresa")).toBeInTheDocument();
  });

  it("aprovada pelo suporte ou pela regra automática: o selo diz quem", async () => {
    api.getVacancyReserves.mockResolvedValue(
      comChave({
        chosen: [
          { ...reserva("c-bia", "Bia Lima", 1), designatedBy: "SYSTEM", approval: { status: "APPROVED", basis: "COMPANY_APPROVED", byName: "Carla Mendes", at: "2026-10-31T15:00:00.000Z", requestId: null, requestStatus: null, deadlineAt: null, version: null } },
          { ...reserva("c-cai", "Cai Rocha", 2), designatedBy: "SYSTEM", approval: { status: "APPROVED", basis: "AUTO_RULE", byName: null, at: null, requestId: null, requestStatus: null, deadlineAt: null, version: null } },
        ],
        approvalRequests: [],
      }),
    );
    renderSection();
    expect(await screen.findByText("Aprovado pela empresa")).toBeInTheDocument();
    expect(screen.getByText("Regra automática da empresa")).toBeInTheDocument();
    expect(screen.queryByText("Sugestão do sistema, sem OK")).not.toBeInTheDocument();
  });

  it("selo da linha: o texto da API (histórico) vence o mapa local; suporte sem trilha diz só 'Suporte'", async () => {
    const hist = (reserveId: string, candidacyId: string, name: string, basis: string, label: string) => ({
      reserveId, candidacyId, name, position: 1, status: "HELD", callId: null,
      designatedBy: "CONTRACTOR", designatedByLabel: null, designatedAt: "2026-10-31T15:00:00.000Z",
      releaseReason: null, releasedBy: null, releasedByLabel: null, releasedAt: null, reinstatedAt: null,
      approvalStatus: "APPROVED", approvalBasis: basis, approvalLabel: label,
    });
    const aprovada = (basis: string) => ({ status: "APPROVED" as const, basis, byName: null, at: null, requestId: null, requestStatus: null, deadlineAt: null, version: null });
    api.getVacancyReserves.mockResolvedValue(
      comChave({
        chosen: [
          { ...reserva("c-bia", "Bia Lima", 1), designatedBy: "CONTRACTOR", approval: aprovada("COMPANY_LIST") },
          { ...reserva("c-cai", "Cai Rocha", 2), designatedBy: "ADMIN", approval: aprovada("SUPPORT") },
          { ...reserva("c-dan", "Dan Souza", 3), designatedBy: "ADMIN", approval: aprovada("SUPPORT") },
        ],
        approvalRequests: [],
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [
            hist("r-c-bia", "c-bia", "Bia Lima", "COMPANY_LIST", "Lista da empresa (carla@loja.com, 31/10 12h00)"),
            hist("r-c-cai", "c-cai", "Cai Rocha", "SUPPORT", "Suporte"),
          ],
        },
      }),
    );
    renderSection();
    const lista = await screen.findAllByText("Lista da empresa (carla@loja.com, 31/10 12h00)");
    // o selo é o da linha (a trilha longa quebra em vez de estourar: sem shrink-0)
    expect(lista.some((el) => el.className.includes("break-words") && !el.className.includes("shrink-0"))).toBe(true);
    expect(screen.getAllByText("Suporte").length).toBeGreaterThan(0);
    expect(screen.queryByText("Aprovado pelo suporte em nome da empresa")).not.toBeInTheDocument();
  });

  it("chamada aberta esperando o OK (sem oferta): mostra o pedido e deixa cancelar a chamada", async () => {
    api.getVacancyReserves.mockResolvedValue(
      comChave({
        openCall: {
          callId: "k1",
          status: "OPEN",
          reason: "PRINCIPAL_WITHDREW",
          closeReason: null,
          createdAt: "2026-10-31T16:10:00.000Z",
          offeredTo: null,
          awaitingApproval: { requestId: "q1", reserveId: "r-c-bia", deadlineAt: "2026-10-31T17:30:00.000Z" },
        },
      } as never),
    );
    api.adminCancelReserveCall.mockResolvedValue(undefined);
    renderSection();
    await screen.findByText("Pedido de OK aberto");
    fireEvent.click(screen.getByRole("button", { name: /Cancelar a chamada/ }));
    await waitFor(() => expect(api.adminCancelReserveCall).toHaveBeenCalledWith("v1", "k1"));
  });

  it("histórico: mostra o rótulo da aprovação de cada linha que a API manda", async () => {
    api.getVacancyReserves.mockResolvedValue(
      comChave({
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [
            {
              reserveId: "r-c-bia", candidacyId: "c-bia", name: "Bia Lima", position: 1, status: "HELD", callId: null,
              designatedBy: "SYSTEM", designatedByLabel: null, designatedAt: "2026-10-31T15:00:00.000Z",
              releaseReason: null, releasedBy: null, releasedByLabel: null, releasedAt: null, reinstatedAt: null,
              approvalStatus: "PROPOSED", approvalBasis: null, approvalLabel: "Sugestão do sistema, sem OK",
            },
          ],
        },
      }),
    );
    renderSection();
    expect(await screen.findByText("Bia Lima: Sugestão do sistema, sem OK")).toBeInTheDocument();
  });

  it("Chamar suplente com sugestão sem OK: 422 RESERVE_APPROVAL_NEEDED com o pedido (contrato da API final) avisa e relê a vaga", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    api.adminOpenReserveCall.mockRejectedValue(
      Object.assign(new Error("422"), {
        isAxiosError: true,
        response: {
          status: 422,
          data: {
            error: {
              code: "RESERVE_APPROVAL_NEEDED",
              message: "O Freela sugeriu Bia, que ainda não tem o seu OK. Aprove antes de chamar.",
              details: {
                requestId: "q9",
                reserveId: "r-c-bia",
                candidacyId: "c-bia",
                firstName: "Bia",
                vacancyId: "v2",
                version: 1,
              },
            },
          },
        },
      }),
    );
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Chamar suplente/ }));
    fireEvent.click(screen.getByLabelText("Não confirmou presença"));
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'O Freela sugeriu Bia, que ainda não tem o seu OK. Aprove antes de chamar. Abrimos o pedido de OK: use "Aprovar em nome da empresa" abaixo.',
      ),
    );
    // O pedido nasceu na API: a vaga é lida de novo para ele aparecer.
    await waitFor(() => expect(api.getVacancyReserves).toHaveBeenCalledTimes(2));
  });

  it("gêmeo campo ausente (chave da API desligada): selo 'Escolhido pelo sistema' e nenhum bloco novo", async () => {
    api.getVacancyReserves.mockResolvedValue({
      ...VIEW,
      chosen: [{ ...reserva("c-bia", "Bia Lima", 1), designatedBy: "SYSTEM" }],
    });
    renderSection();
    expect(await screen.findByText("Escolhido pelo sistema")).toBeInTheDocument();
    expect(screen.queryByText("Pedido de OK aberto")).not.toBeInTheDocument();
    expect(screen.queryByText("Sugestão do sistema, sem OK")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aprovar em nome da empresa" })).not.toBeInTheDocument();
  });
});

// Desenho de 07/12: o "Chamar agora" do cartão do suplente 1 abre este mesmo formulário.
describe("VacancyReservesSection: formulário de chamada controlado pela página (07/12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderControlado(callFormOpen: boolean, onChange = vi.fn()) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <VacancyReservesSection vacancyId="v1" callFormOpen={callFormOpen} onCallFormOpenChange={onChange} />
      </QueryClientProvider>,
    );
    return onChange;
  }

  it("com a prop aberta, o formulário já aparece, sem clicar em 'Chamar suplente'", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    renderControlado(true);
    expect(await screen.findByRole("group", { name: "Chamar suplente" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chamar suplente" })).toBeNull();
  });

  it("com a prop fechada, o botão avisa a página ao abrir", async () => {
    api.getVacancyReserves.mockResolvedValue(VIEW);
    const onChange = renderControlado(false);
    fireEvent.click(await screen.findByRole("button", { name: "Chamar suplente" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
