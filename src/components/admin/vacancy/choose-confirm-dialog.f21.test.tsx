import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { ChooseConfirmDialog } from "./choose-confirm-dialog";
import { listReserveApprovals } from "@/modules/admin/infrastructure/reserve-approvals-api";

/**
 * F2.1, ruling de completude de 25/11: o "Escolher titular e suplentes" do Admin é o suporte
 * escolhendo no lugar da empresa. Com a chave da F2 ligada, a API responde 422
 * SUPPORT_AUTHORIZATION_REQUIRED sem quem da empresa autorizou; o diálogo de quem autorizou toma o
 * lugar da confirmação e reenvia o MESMO titular e os MESMOS suplentes com `authorization`. Sem o
 * 422 (chave desligada ou API de antes), o pedido sai como sempre.
 */
vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

function precisaAutorizacao() {
  return Object.assign(new Error("422"), {
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        error: {
          code: "SUPPORT_AUTHORIZATION_REQUIRED",
          message: "Registre quem da empresa autorizou.",
        },
      },
    },
  });
}

const AUTORIZACAO = {
  authorizedByUserId: "u1",
  authorizedByName: null,
  channel: "CALL",
  authorizedAt: null,
  note: "Carla pediu por telefone",
};

const RESULTADO = {
  candidacy: { candidacyId: "c1", vacancyId: "v1", providerId: "p-c1", status: "ACCEPTED" },
  reserves: null,
  billing: "INVOICE" as const,
};

type Props = ComponentProps<typeof ChooseConfirmDialog>;

function props(over: Partial<Props> = {}): Props {
  return {
    vacancyId: "v1",
    subtitle: "Atendente · sex 06/11, das 17h",
    company: "Empresa Teste",
    valueLabel: "R$ 160,00",
    way: "INVOICE",
    principal: { id: "c1", name: "Ana Souza" },
    reserves: [
      { id: "c2", name: "João Lima" },
      { id: "c3", name: "Maria Alves" },
    ],
    maxReserves: 2,
    autoFill: false,
    othersCount: 1,
    roundInProgress: false,
    submit: vi.fn(),
    busy: false,
    onFail: vi.fn(),
    onClose: vi.fn(),
    onDone: vi.fn(),
    ...over,
  };
}

let client: QueryClient;

function renderIt(p: Props) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ChooseConfirmDialog {...p} />
    </QueryClientProvider>,
  );
  return {
    ...view,
    rerenderWith: (next: Props) =>
      view.rerender(
        <QueryClientProvider client={client}>
          <ChooseConfirmDialog {...next} />
        </QueryClientProvider>,
      ),
  };
}

/** Preenche o diálogo e devolve o painel dele. */
async function autorizar() {
  const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
  const d = within(dialog);
  fireEvent.click(await d.findByRole("radio", { name: "Carla Mendes" }));
  fireEvent.click(d.getByRole("radio", { name: "Ligação" }));
  fireEvent.change(d.getByLabelText(/O que a pessoa disse/), {
    target: { value: "Carla pediu por telefone" },
  });
  return d;
}

const aprovar = () =>
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aprovar e lançar na fatura" }),
  );

describe("ChooseConfirmDialog: F2.1, quem da empresa autorizou", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listReserveApprovals).mockResolvedValue({
      requests: [],
      policy: null,
      authorizers: [{ userId: "u1", name: "Carla Mendes", role: "OWNER" }],
    });
  });

  it("422 → diálogo → o MESMO titular e os MESMOS suplentes vão de novo com a autorização", async () => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(precisaAutorizacao())
      .mockResolvedValueOnce(RESULTADO);
    const p = props({ submit });
    renderIt(p);

    aprovar();

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    // O primeiro pedido é o de sempre: sem o campo `authorization`.
    expect(submit.mock.calls[0][0]).toStrictEqual({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
    });

    const d = await autorizar();
    // O diálogo toma o lugar da confirmação.
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(d.getByText("Aprovar Ana Souza em nome da empresa?")).toBeInTheDocument();
    expect(
      d.getByText("Titular: Ana Souza. Suplentes: 1 João Lima · 2 Maria Alves."),
    ).toBeInTheDocument();
    expect(d.getByText(/entra agora na fatura da Empresa Teste/)).toBeInTheDocument();
    expect(d.getByText(/Fica registrado: escolha feita por você em nome de Carla/)).toBeInTheDocument();
    expect(p.onFail).not.toHaveBeenCalled();
    fireEvent.click(d.getByRole("button", { name: "Aprovar e lançar na fatura" }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit).toHaveBeenLastCalledWith({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
      authorization: AUTORIZACAO,
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ana Souza vai trabalhar. Suplentes: 1 João Lima, 2 Maria Alves. Valor lançado na fatura.",
      ),
    );
    expect(p.onDone).toHaveBeenCalledTimes(1);
  });

  it("a lista relida por trás do diálogo (suplente desmarcado) não muda o reenvio: vai o que voltou com o 422", async () => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(precisaAutorizacao())
      .mockResolvedValueOnce(RESULTADO);
    const p = props({ submit });
    const view = renderIt(p);

    aprovar();
    await autorizar();
    // O refetch tirou a Maria da marcação enquanto o diálogo estava aberto.
    view.rerenderWith({ ...p, reserves: [{ id: "c2", name: "João Lima" }] });
    const d = within(screen.getByRole("dialog", { name: "Quem da empresa autorizou" }));
    expect(
      d.getByText("Titular: Ana Souza. Suplentes: 1 João Lima · 2 Maria Alves."),
    ).toBeInTheDocument();
    fireEvent.click(d.getByRole("button", { name: "Aprovar e lançar na fatura" }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit).toHaveBeenLastCalledWith({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
      authorization: AUTORIZACAO,
    });
  });

  it("Voltar no diálogo: nada é reenviado e a confirmação volta, sem erro", async () => {
    const submit = vi.fn().mockRejectedValueOnce(precisaAutorizacao());
    const p = props({ submit });
    renderIt(p);

    aprovar();
    const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));

    const confirmacao = await screen.findByRole("alertdialog");
    expect(within(confirmacao).getByText("Aprovar Ana Souza para trabalhar?")).toBeInTheDocument();
    expect(within(confirmacao).queryByRole("alert")).not.toBeInTheDocument();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(p.onFail).not.toHaveBeenCalled();
    expect(p.onDone).not.toHaveBeenCalled();
  });

  it("a vaga foi preenchida com o diálogo aberto: volta à confirmação, com o aviso e sem aprovar", async () => {
    const submit = vi.fn().mockRejectedValueOnce(precisaAutorizacao());
    const p = props({ submit });
    const view = renderIt(p);

    aprovar();
    await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
    view.rerenderWith({ ...p, filled: "Esta vaga já foi preenchida." });

    const confirmacao = await screen.findByRole("alertdialog");
    expect(within(confirmacao).getByText("Esta vaga já foi preenchida.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
    expect(
      within(confirmacao).getByRole("button", { name: "Aprovar e lançar na fatura" }),
    ).toBeDisabled();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("gêmeo sem o 422 (chave desligada ou API de antes): o pedido sai como sempre e nenhum diálogo abre", async () => {
    const submit = vi.fn().mockResolvedValue(RESULTADO);
    const p = props({ submit });
    renderIt(p);

    aprovar();

    await waitFor(() => expect(p.onDone).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0]).toStrictEqual({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
    });
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
    expect(listReserveApprovals).not.toHaveBeenCalled();
  });

  it("outro 422 (não é o de autorização): o erro de sempre na confirmação, sem diálogo", async () => {
    const submit = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("422"), {
        isAxiosError: true,
        response: {
          status: 422,
          data: { error: { code: "RESERVES_TOO_MANY", message: "Escolha no máximo 2 suplentes." } },
        },
      }),
    );
    const p = props({ submit });
    renderIt(p);

    aprovar();

    const confirmacao = await screen.findByRole("alertdialog");
    await waitFor(() =>
      expect(within(confirmacao).getByRole("alert")).toHaveTextContent("Escolha no máximo 2 suplentes."),
    );
    expect(p.onFail).toHaveBeenCalledWith("Escolha no máximo 2 suplentes.");
    expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument();
  });
});
