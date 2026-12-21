import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna Lima" },
    hasPermission: () => true,
  }),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "req-1" }) }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/shrink-image", () => ({ shrinkImageToJpeg: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
  getSupportRequest: vi.fn(),
  replySupportRequest: vi.fn(),
  closeSupportRequest: vi.fn(),
  getUserRecentVacancies: vi.fn(),
  getCompanyPublishedVacancies: vi.fn(),
  uploadSupportAttachment: vi.fn(),
  getSupportAttachmentUrl: vi.fn(),
}));

import { toast } from "sonner";
import { shrinkImageToJpeg } from "@/lib/shrink-image";
import {
  getSupportAttachmentUrl,
  getSupportRequest,
  getUserRecentVacancies,
  replySupportRequest,
  uploadSupportAttachment,
} from "@/modules/admin/infrastructure/support-requests-api";
import {
  brt,
  supportAttachment,
  supportAttachmentRules,
  supportRequestDetail,
  supportRequestMessage,
} from "@/modules/admin/application/support-requests.test-fixtures";
import SolicitacaoPage from "../page";

function apiError(status: number, code?: string, message?: string) {
  return new AxiosError(message ?? "x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, ...(message ? { message } : {}) } } : {},
  });
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <SolicitacaoPage />
    </QueryClientProvider>,
  );
}

/** Uma promessa que o teste resolve quando quiser (o envio "subindo"). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const photo = (name = "IMG_0001.jpg", type = "image/jpeg", size = 6_000_000) =>
  new File([new Uint8Array(size)], name, { type });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const replyBox = () => screen.getByLabelText("Sua resposta") as HTMLTextAreaElement;
const sendButton = () => screen.getByRole("button", { name: "Enviar resposta" });
const attachButton = () => screen.getByRole("button", { name: "Anexar foto" });
const fileInput = () => screen.getByTestId("support-attachment-input") as HTMLInputElement;
const pick = (...files: File[]) => fireEvent.change(fileInput(), { target: { files } });
const chips = () => within(screen.getByRole("list", { name: "Fotos da resposta" })).getAllByRole("listitem");

/** O pedido respondido, com os anexos ligados na API. */
function detailWithRules(rules = supportAttachmentRules()) {
  return supportRequestDetail({ attachmentRules: rules });
}

let shrunk: Blob[] = [];
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();
// O jsdom não tem as miniaturas locais (`blob:`): o teste põe as suas e devolve as de antes no fim,
// porque os arquivos de teste dividem o mesmo processo.
const urlStatics = URL as unknown as Record<string, unknown>;
const originalUrlStatics = {
  createObjectURL: urlStatics.createObjectURL,
  revokeObjectURL: urlStatics.revokeObjectURL,
};
let openSpy: { mockRestore: () => void } | null = null;
/** Troca o `window.open` (o jsdom não abre aba). */
function stubOpen(impl: () => unknown) {
  const spy = vi.spyOn(window, "open").mockImplementation(impl as never);
  openSpy = spy;
  return spy;
}

beforeEach(() => {
  vi.clearAllMocks();
  shrunk = [];
  vi.mocked(getUserRecentVacancies).mockResolvedValue([]);
  vi.mocked(shrinkImageToJpeg).mockImplementation(async () => {
    const blob = new Blob([new Uint8Array(245_760)], { type: "image/jpeg" });
    shrunk.push(blob);
    return blob;
  });
  let n = 0;
  vi.mocked(uploadSupportAttachment).mockImplementation(async () => {
    n += 1;
    return supportAttachment({ id: `att-${n}` });
  });
  let previews = 0;
  createObjectURL.mockImplementation(() => `blob:preview-${++previews}`);
  Object.assign(urlStatics, { createObjectURL, revokeObjectURL });
  // Seg 21/12/2026, 11h05 (Brasília). Só o relógio de datas é falso: os timers seguem reais.
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-12-21T11:05:00") });
});
afterEach(() => {
  vi.useRealTimers();
  openSpy?.mockRestore();
  openSpy = null;
  for (const [key, value] of Object.entries(originalUrlStatics)) {
    if (value === undefined) delete urlStatics[key];
    else urlStatics[key] = value;
  }
  cleanup();
});

describe("Solicitação (admin): anexos desligados", () => {
  it("sem attachmentRules (chave desligada ou API de antes): sem Anexar foto, e responder segue igual, sem attachmentIds", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(screen.queryByRole("button", { name: "Anexar foto" })).toBeNull();
    expect(screen.queryByTestId("support-attachment-picker")).toBeNull();
    expect(screen.queryByText(/fotos? por mensagem/)).toBeNull();

    fireEvent.change(replyBox(), { target: { value: "Já conferi." } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));
    const body = vi.mocked(replySupportRequest).mock.calls[0][1];
    expect("attachmentIds" in body).toBe(false);
  });
});

describe("Solicitação (admin): anexar foto na resposta", () => {
  it("botão com o teto da API; o campo aceita os tipos da API e várias fotos", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(
      detailWithRules(supportAttachmentRules({ maxPerMessage: 2, contentTypes: ["image/png", "image/webp"] })),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(attachButton()).toBeEnabled();
    expect(screen.getByText("Até 2 fotos por mensagem.")).toBeInTheDocument();
    expect(fileInput()).toHaveAttribute("accept", "image/png,image/webp");
    expect(fileInput()).toHaveAttribute("multiple");
  });

  it("com as regras e sem foto: a resposta não leva attachmentIds", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Já conferi." } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));
    expect(vi.mocked(replySupportRequest).mock.calls[0][1]).toStrictEqual({
      content: "Já conferi.",
      clientMessageId: expect.stringMatching(UUID),
    });
  });

  it("escolher foto: regrava, sobe o JPEG com id próprio; Enviar desligado enquanto sobe e religa ao terminar; a resposta leva o id", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    const upload = deferred<ReturnType<typeof supportAttachment>>();
    vi.mocked(uploadSupportAttachment).mockReturnValueOnce(upload.promise);
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Segue o print do pagamento." } });
    const original = photo();
    pick(original);

    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(1));
    expect(shrinkImageToJpeg).toHaveBeenCalledWith(original);
    const [sent, clientAttachmentId] = vi.mocked(uploadSupportAttachment).mock.calls[0];
    expect(sent).toBe(shrunk[0]);
    expect(sent).not.toBe(original);
    expect(clientAttachmentId).toMatch(UUID);
    expect(chips()).toHaveLength(1);
    expect(chips()[0]).toHaveTextContent("Foto 1");
    expect(chips()[0]).toHaveTextContent("Enviando…");
    expect(chips()[0].querySelector("img")).toHaveAttribute("src", "blob:preview-1");
    expect(sendButton()).toBeDisabled();

    upload.resolve(supportAttachment({ id: "att-9" }));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(chips()[0]).toHaveTextContent("240 KB");
    expect(chips()[0]).not.toHaveTextContent("Enviando…");

    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));
    expect(vi.mocked(replySupportRequest).mock.calls[0][1]).toStrictEqual({
      content: "Segue o print do pagamento.",
      clientMessageId: expect.stringMatching(UUID),
      attachmentIds: ["att-9"],
    });
    // Enviada: a caixa limpa e as fotos saem, com a miniatura local liberada.
    await waitFor(() => expect(replyBox().value).toBe(""));
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });

  it("foto escolhida e sem texto: pede uma frase e o Enviar fica desligado", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo());
    await waitFor(() => expect(chips()[0]).toHaveTextContent("240 KB"));
    expect(screen.getByText("Escreva uma frase explicando a foto.")).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
    fireEvent.change(replyBox(), { target: { value: "Veja a foto." } });
    expect(screen.queryByText("Escreva uma frase explicando a foto.")).toBeNull();
    expect(sendButton()).toBeEnabled();
  });

  it("tipo fora da lista da API: barrado antes de regravar e de subir", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo("comprovante.pdf", "application/pdf", 10), photo("desenho.svg", "image/svg+xml", 10));
    expect(
      await screen.findByText("Este tipo de arquivo não é aceito. Envie uma foto ou um print."),
    ).toBeInTheDocument();
    expect(shrinkImageToJpeg).not.toHaveBeenCalled();
    expect(uploadSupportAttachment).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
  });

  it("acima do teto da API depois de regravar: barrado antes de subir, com o teto no aviso", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(
      detailWithRules(supportAttachmentRules({ maxFileBytes: 204_800 })),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo());
    expect(
      await screen.findByText("Arquivo muito grande. O limite é 200 KB."),
    ).toBeInTheDocument();
    expect(shrinkImageToJpeg).toHaveBeenCalledTimes(1);
    expect(uploadSupportAttachment).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
  });

  it("foto grande que cabe depois de regravar: sobe (o teto vale para o JPEG regravado, não para o original)", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo("camera.jpg", "image/jpeg", 6_000_000));
    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Arquivo muito grande/)).toBeNull();
  });

  it("imagem que a tela não consegue ler: aviso e o original não é enviado", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(shrinkImageToJpeg).mockRejectedValueOnce(new Error("decode"));
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo("estranha.png", "image/png", 10));
    expect(
      await screen.findByText("Não foi possível usar esta imagem. Tire um print ou escolha outra."),
    ).toBeInTheDocument();
    expect(uploadSupportAttachment).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
  });

  it("quarta foto: recusada na tela; o botão desliga com 3 escolhidas", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo("1.jpg"), photo("2.jpg"), photo("3.jpg"), photo("4.jpg"));
    expect(
      await screen.findByText("Até 3 fotos por mensagem. As outras ficaram de fora."),
    ).toBeInTheDocument();
    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(3));
    expect(chips()).toHaveLength(3);
    expect(attachButton()).toBeDisabled();
  });

  it("solicitação perto do teto: só cabe o que falta; cheia, o botão desliga com o aviso", async () => {
    const used = Array.from({ length: 19 }, (_, i) => supportAttachment({ id: `old-${i}` }));
    const base = detailWithRules();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      messages: [supportRequestMessage({ attachments: used }), base.messages[1]],
    });
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo("1.jpg"), photo("2.jpg"));
    expect(
      await screen.findByText("Esta solicitação aceita até 20 arquivos. As outras ficaram de fora."),
    ).toBeInTheDocument();
    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(1));
    expect(chips()).toHaveLength(1);
    expect(attachButton()).toBeDisabled();
    cleanup();

    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      messages: [
        supportRequestMessage({
          attachments: [...used, supportAttachment({ id: "old-19" })],
        }),
        base.messages[1],
      ],
    });
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(attachButton()).toBeDisabled();
    expect(
      screen.getByText("Esta solicitação já tem 20 arquivos. Abra uma nova para enviar mais."),
    ).toBeInTheDocument();
  });

  it("falha ao subir: a frase da API e Tentar de novo, que reusa o mesmo id; o Enviar espera", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(uploadSupportAttachment).mockRejectedValueOnce(
      apiError(
        503,
        "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE",
        "Não foi possível guardar o arquivo agora. Tente de novo.",
      ),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Segue." } });
    pick(photo());
    expect(
      await screen.findByText("Não foi possível guardar o arquivo agora. Tente de novo."),
    ).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
    expect(screen.getByText("Tente de novo ou tire a foto que não subiu.")).toBeInTheDocument();

    fireEvent.click(within(chips()[0]).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    const [first, second] = vi.mocked(uploadSupportAttachment).mock.calls;
    expect(second[1]).toBe(first[1]);
    expect(second[0]).toBe(first[0]);
    expect(shrinkImageToJpeg).toHaveBeenCalledTimes(1);
  });

  it("envio descartado pela API (422 SUPPORT_ATTACHMENT_INVALID): Tentar de novo sobe com outro id", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(uploadSupportAttachment).mockRejectedValueOnce(
      apiError(422, "SUPPORT_ATTACHMENT_INVALID", "Não foi possível usar este arquivo. Envie de novo."),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    pick(photo());
    await screen.findByText("Não foi possível usar este arquivo. Envie de novo.");
    fireEvent.click(within(chips()[0]).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(uploadSupportAttachment).mock.calls;
    expect(second[1]).toMatch(UUID);
    expect(second[1]).not.toBe(first[1]);
  });

  it("× tira a foto (e a que termina de subir depois não volta); o id da resposta muda com a lista de anexos", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(replySupportRequest).mockRejectedValue(new Error("Network Error"));
    const late = deferred<ReturnType<typeof supportAttachment>>();
    vi.mocked(uploadSupportAttachment)
      .mockResolvedValueOnce(supportAttachment({ id: "att-1" }))
      .mockReturnValueOnce(late.promise);
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Segue." } });
    pick(photo("1.jpg"), photo("2.jpg"));
    await waitFor(() => expect(uploadSupportAttachment).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(chips()[0]).toHaveTextContent("240 KB"));

    // A segunda ainda sobe: tirar agora; quando o envio terminar, ela não volta.
    fireEvent.click(within(chips()[1]).getByRole("button", { name: "Tirar foto 2" }));
    expect(chips()).toHaveLength(1);
    late.resolve(supportAttachment({ id: "att-2" }));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(chips()).toHaveLength(1);

    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));
    expect(vi.mocked(replySupportRequest).mock.calls[0][1].attachmentIds).toEqual(["att-1"]);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());

    // Mesmo texto, sem a foto: outra mensagem, outro id.
    fireEvent.click(within(chips()[0]).getByRole("button", { name: "Tirar foto 1" }));
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(replySupportRequest).mock.calls;
    expect("attachmentIds" in second[1]).toBe(false);
    expect(second[1].clientMessageId).not.toBe(first[1].clientMessageId);
  });

  it("resposta recusada por causa das fotos (422 SUPPORT_ATTACHMENT_INVALID): as fotos saem, o texto fica e o aviso é o da API", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithRules());
    vi.mocked(replySupportRequest).mockRejectedValueOnce(
      apiError(422, "SUPPORT_ATTACHMENT_INVALID", "Não foi possível usar um dos arquivos. Envie o arquivo de novo."),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Segue." } });
    pick(photo());
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível usar um dos arquivos. Envie o arquivo de novo.",
      ),
    );
    expect(screen.queryByRole("list", { name: "Fotos da resposta" })).toBeNull();
    expect(replyBox().value).toBe("Segue.");
    // A recusa de anexo não vira "solicitações desligadas".
    expect(screen.queryByTestId("support-requests-disabled")).toBeNull();
  });
});

describe("Solicitação (admin): anexos na conversa", () => {
  function detailWithPhotos() {
    const base = supportRequestDetail();
    return {
      ...base,
      messages: [
        supportRequestMessage({
          attachments: [
            supportAttachment({ id: "att-1" }),
            supportAttachment({ id: "att-2", sizeBytes: 1_258_291 }),
          ],
        }),
        base.messages[1],
      ],
    };
  }

  const fakeTab = () => ({
    opener: {} as unknown,
    closed: false,
    location: { href: "" },
    close: vi.fn(),
  });

  it("embaixo do texto: Foto 1 · 240 KB e Foto 2 · 1,2 MB, como botões, sem endereço na tela", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithPhotos());
    const { container } = renderPage();
    const list = await screen.findByRole("list", { name: "Anexos" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Foto 1 · 240 KB (abre em outra aba)",
      "Foto 2 · 1,2 MB (abre em outra aba)",
    ]);
    expect(container.querySelector("a[href*='s3'], img")).toBeNull();
    expect(getSupportAttachmentUrl).not.toHaveBeenCalled();
  });

  it("tocar: abre a aba no clique, pede o link e manda a aba para ele, sem opener; o link não aparece", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithPhotos());
    const link = deferred<{ url: string }>();
    vi.mocked(getSupportAttachmentUrl).mockReturnValueOnce(link.promise);
    const tab = fakeTab();
    const open = stubOpen(() => tab);
    const { container } = renderPage();
    const list = await screen.findByRole("list", { name: "Anexos" });
    fireEvent.click(within(list).getByRole("button", { name: /Foto 2/ }));

    // A aba abriu no próprio clique, antes de o link chegar.
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(getSupportAttachmentUrl).toHaveBeenCalledWith("req-1", "att-2");
    expect(tab.location.href).toBe("");

    link.resolve({ url: "https://s3.exemplo/freela/assinado?X-Amz-Signature=abc" });
    await waitFor(() =>
      expect(tab.location.href).toBe("https://s3.exemplo/freela/assinado?X-Amz-Signature=abc"),
    );
    expect(tab.opener).toBeNull();
    expect(tab.close).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(container.innerHTML).not.toContain("X-Amz-Signature");
  });

  it("404 ao pedir o link: fecha a aba e avisa que o arquivo não está mais disponível; a conversa continua", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithPhotos());
    vi.mocked(getSupportAttachmentUrl).mockRejectedValueOnce(
      apiError(404, "SUPPORT_ATTACHMENT_NOT_FOUND", "Arquivo não encontrado."),
    );
    const tab = fakeTab();
    stubOpen(() => tab);
    renderPage();
    const list = await screen.findByRole("list", { name: "Anexos" });
    fireEvent.click(within(list).getByRole("button", { name: /Foto 1/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Este arquivo não está mais disponível."),
    );
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("support-requests-disabled")).toBeNull();
    expect(screen.getByLabelText("Sua resposta")).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: /Foto 1/ })).toBeEnabled();
  });

  it("navegador barrou a aba: avisa e nem pede o link", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(detailWithPhotos());
    stubOpen(() => null);
    renderPage();
    const list = await screen.findByRole("list", { name: "Anexos" });
    fireEvent.click(within(list).getByRole("button", { name: /Foto 1/ }));
    expect(toast.error).toHaveBeenCalledWith(
      "O navegador bloqueou a nova aba. Permita janelas deste site e tente de novo.",
    );
    expect(getSupportAttachmentUrl).not.toHaveBeenCalled();
  });

  it("pedido encerrado: os anexos continuam abrindo, sem caixa de resposta", async () => {
    const base = detailWithPhotos();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      request: {
        ...base.request,
        status: "CLOSED",
        closedAt: brt("2026-12-21T11:00:00").toISOString(),
      },
      attachmentRules: supportAttachmentRules(),
    });
    renderPage();
    const list = await screen.findByRole("list", { name: "Anexos" });
    expect(within(list).getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Anexar foto" })).toBeNull();
  });
});
