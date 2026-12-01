import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/modules/admin/infrastructure/support-cases-api", () => ({
  decideNotArrivedReview: vi.fn(),
  listSupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  assumeSupportCase: vi.fn(),
  recordSupportContact: vi.fn(),
  closeSupportCase: vi.fn(),
}));

import { toast } from "sonner";
import { decideNotArrivedReview } from "@/modules/admin/infrastructure/support-cases-api";
import { NotArrivedDecisionDialog } from "../_components/not-arrived-decision-dialog";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
  supportCaseDetail,
} from "@/modules/admin/application/support-queue.test-fixtures";
import type { NotArrivedDecision, SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/**
 * Lote de 01/12, item 4: a confirmação antes de enviar "Falta confirmada" / "Não foi falta" — o
 * que acontece, a nota obrigatória, o corpo enviado, o resultado e os erros da API em português.
 */

function apiError(status: number, body: Record<string, unknown>) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: body },
  });
}

function renderDialog(decision: NotArrivedDecision, item: SupportCaseItem = notArrivedCaseItem()) {
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const { unmount } = render(
    <QueryClientProvider client={qc}>
      <NotArrivedDecisionDialog item={item} decision={decision} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, invalidate, unmount };
}

/** A decisão fica "enviando" até o teste responder (`reject`). */
function pendingDecision() {
  let reject!: (err: unknown) => void;
  vi.mocked(decideNotArrivedReview).mockImplementation(
    () =>
      new Promise((_resolve, rej) => {
        reject = rej;
      }),
  );
  return (err: unknown) => reject(err);
}

/** O X do canto (o `DialogClose` não tem nome acessível; é o primeiro botão do painel). */
function closeX(): HTMLButtonElement {
  return screen.getByRole("dialog").querySelector("button") as HTMLButtonElement;
}

const NOTE = "Liguei para a empresa e para a Ana às 19h.";

function type(text: string) {
  fireEvent.change(screen.getByLabelText("O que você conferiu (obrigatório)"), { target: { value: text } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-11-07T19:00:00") });
});

describe("confirmação da decisão do 'Não chegou'", () => {
  it("Falta confirmada: explica que tira 5 do score uma vez só e envia o corpo com a nota sem espaços nas pontas", async () => {
    vi.mocked(decideNotArrivedReview).mockResolvedValue({
      ...supportCaseDetail(),
      notArrivedReview: notArrivedReview({
        state: "CONFIRMED",
        canDecide: false,
        infraction: {
          id: "fi-1",
          type: "NO_SHOW",
          status: "PENDING",
          createdBy: "contractor_not_arrived",
          pointsLost: 5,
          fromThisReport: true,
        },
      }),
      decision: { outcome: "DECIDED", review: "CONFIRMED", infraction: "CREATED" },
    });
    const { onClose, invalidate } = renderDialog("NO_SHOW_CONFIRMED");
    expect(screen.getByRole("dialog", { name: "Confirmar a falta de Ana?" })).toBeInTheDocument();
    expect(screen.getByTestId("nao-chegou-dialogo")).toHaveClass("max-h-[55vh]", "overflow-y-auto");
    expect(
      screen.getByText(/tira 5 do score de reputação, uma vez só \(o valor de hoje para a falta sem aviso/),
    ).toBeInTheDocument();
    expect(screen.getByText("A suspensão, se houver, aparece em Ocorrências.")).toBeInTheDocument();
    expect(screen.getByText(/Garçom · Bar do Zé · sáb 07\/11 18h · “Não chegou” hoje às 18h20/)).toBeInTheDocument();

    type(`   ${NOTE}   `);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(decideNotArrivedReview).toHaveBeenCalledWith("case-na", {
      decision: "NO_SHOW_CONFIRMED",
      note: NOTE,
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Falta confirmada. A falta tirou 5 do score de reputação de Ana, uma vez só.",
    );
    expect(invalidate).toHaveBeenCalled();
  });

  it("Não foi falta: nada é registrado; envia NOT_A_NO_SHOW", async () => {
    vi.mocked(decideNotArrivedReview).mockResolvedValue({
      ...supportCaseDetail(),
      decision: { outcome: "DECIDED", review: "DISMISSED", infraction: null },
    });
    const { onClose } = renderDialog("NOT_A_NO_SHOW");
    expect(screen.getByRole("dialog", { name: "Registrar “Não foi falta” para Ana?" })).toBeInTheDocument();
    expect(screen.getByText("Nada é registrado contra Ana e o score de reputação não muda.")).toBeInTheDocument();
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar: não foi falta" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(decideNotArrivedReview).toHaveBeenCalledWith("case-na", { decision: "NOT_A_NO_SHOW", note: NOTE });
    expect(toast.success).toHaveBeenCalledWith("Registrado: não foi falta. Ana recebe o aviso “Não ficou falta”.");
  });

  it("nota curta: não envia e diz o mínimo", () => {
    renderDialog("NO_SHOW_CONFIRMED");
    type("   curta  ");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    expect(decideNotArrivedReview).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Conte o que você conferiu: de 10 a 500 caracteres.");
  });

  it("falta registrada pelo sistema depois (a tentativa caiu): diz que sai em até 3 min, sem dizer que saiu", async () => {
    vi.mocked(decideNotArrivedReview).mockResolvedValue({
      ...supportCaseDetail(),
      decision: { outcome: "DECIDED", review: "CONFIRMED", infraction: null },
    });
    const { onClose } = renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.info).toHaveBeenCalledWith(
      "Falta confirmada. O registro da falta sai em até 3 min (o sistema refaz sozinho).",
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("409 o sistema já fechou: o motivo em português, sem o botão de enviar, e a fila recarrega", async () => {
    vi.mocked(decideNotArrivedReview).mockRejectedValue(
      apiError(409, {
        code: "NOT_ARRIVED_REVIEW_CLOSED",
        message: "Não foi falta: a empresa manteve o freelancer na vaga. O caso já foi fechado.",
        source: "KEPT",
      }),
    );
    const { onClose, invalidate } = renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    expect(
      await screen.findByText(
        "O sistema já fechou este caso: a empresa manteve a pessoa na vaga. Não foi falta; nada a fazer.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar a falta" })).toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
  });

  it("409 outra pessoa já decidiu o contrário", async () => {
    vi.mocked(decideNotArrivedReview).mockRejectedValue(
      apiError(409, { code: "NOT_ARRIVED_REVIEW_DECIDED", message: "x", review: "DISMISSED" }),
    );
    renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    expect(
      await screen.findByText(
        "Outra pessoa do suporte já decidiu este caso: “Não foi falta”. A sua decisão não foi gravada.",
      ),
    ).toBeInTheDocument();
  });

  it("400 da validação (em inglês na API): o recado da nota em português, e dá para tentar de novo", async () => {
    vi.mocked(decideNotArrivedReview).mockRejectedValue(
      apiError(400, { code: "BAD_REQUEST", message: "note must be shorter than or equal to 500 characters" }),
    );
    renderDialog("NOT_A_NO_SHOW");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar: não foi falta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Conte o que você conferiu: de 10 a 500 caracteres.",
    );
    expect(screen.queryByText(/must be/)).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar: não foi falta" })).toBeEnabled();
  });

  it("erro de rede: a nota continua e dá para tentar de novo", async () => {
    vi.mocked(decideNotArrivedReview).mockRejectedValueOnce(new Error("Network Error"));
    renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    expect(
      await screen.findByText("Não foi possível registrar a decisão. A nota continua aqui. Tente de novo."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("O que você conferiu (obrigatório)")).toHaveValue(NOTE);
    expect(screen.getByRole("button", { name: "Confirmar a falta" })).toBeEnabled();
  });

  it("caso que já não pode ser decidido (a fila recarregou): o botão fica desligado", () => {
    renderDialog(
      "NO_SHOW_CONFIRMED",
      notArrivedCaseItem({ notArrivedReview: notArrivedReview({ state: "DISMISSED", canDecide: false }) }),
    );
    expect(screen.getByRole("button", { name: "Confirmar a falta" })).toBeDisabled();
  });

  it("revisão ADMIN-2: o X não fecha durante o envio, e o 409 que chega depois aparece no diálogo", async () => {
    const respond = pendingDecision();
    const { onClose } = renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar a falta" })).toBeDisabled());

    fireEvent.click(closeX());
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      respond(apiError(409, { code: "NOT_ARRIVED_REVIEW_DECIDED", message: "x", review: "CONFIRMED" }));
    });
    expect(
      await screen.findByText(
        "Outra pessoa do suporte já decidiu este caso: “Falta confirmada”. A sua decisão não foi gravada.",
      ),
    ).toBeInTheDocument();
    // O diálogo segue aberto e mostra o erro: nada de aviso repetido.
    expect(toast.error).not.toHaveBeenCalled();

    // Depois da resposta, o X fecha.
    fireEvent.click(closeX());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("revisão ADMIN-2: se o diálogo saiu da tela durante o envio, o erro vira aviso (409 e 400 da nota)", async () => {
    const respond = pendingDecision();
    const first = renderDialog("NO_SHOW_CONFIRMED");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar a falta" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar a falta" })).toBeDisabled());
    first.unmount();
    await act(async () => {
      respond(apiError(409, { code: "NOT_ARRIVED_REVIEW_DECIDED", message: "x", review: "DISMISSED" }));
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Outra pessoa do suporte já decidiu este caso: “Não foi falta”. A sua decisão não foi gravada.",
      ),
    );

    vi.mocked(toast.error).mockClear();
    const respondNote = pendingDecision();
    const second = renderDialog("NOT_A_NO_SHOW");
    type(NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar: não foi falta" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirmar: não foi falta" })).toBeDisabled(),
    );
    second.unmount();
    await act(async () => {
      respondNote(apiError(400, { code: "BAD_REQUEST", message: "note must be longer" }));
    });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Conte o que você conferiu: de 10 a 500 caracteres."),
    );
  });
});
