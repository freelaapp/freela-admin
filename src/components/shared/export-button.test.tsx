import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExportButton, type ExportButtonProps } from "./export-button";

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/download-blob", async (original) => ({
  ...(await original<typeof import("@/lib/download-blob")>()),
  downloadBlob,
}));

const NOUN = { one: "freelancer", many: "freelancers", gender: "m" as const, the: "os freelancers" };
const file = (text: string) => ({ blob: new Blob([text], { type: "text/csv" }), filename: "freelancers.csv" });

function mount(extra: Partial<ExportButtonProps> = {}) {
  const download = vi.fn<ExportButtonProps["download"]>(async () => file("nome\nAna\n"));
  render(
    <ExportButton
      download={download}
      noun={NOUN}
      total={{ value: 232394, approx: true }}
      activeFilters={[{ label: "Estado", value: "SP" }]}
      personalData="nome, telefone, e-mail e cidade"
      recorded
      {...extra}
    />,
  );
  return { download: (extra.download as typeof download | undefined) ?? download };
}

const openDialog = () => fireEvent.click(screen.getByRole("button", { name: "Baixar planilha" }));
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Baixar" }));

afterEach(() => {
  cleanup();
  downloadBlob.mockClear();
});

describe("ExportButton", () => {
  it("o diálogo diz quantas linhas, filtros, dados pessoais e registro, com foco no título", () => {
    mount({ warning: "O arquivo traz todas as empresas." });
    openDialog();
    const dialog = screen.getByRole("dialog", { name: "Baixar planilha" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveTextContent("Vão sair cerca de 232.394 freelancers.");
    expect(dialog).toHaveTextContent("Filtros: Estado SP");
    expect(dialog).toHaveTextContent("O arquivo leva dados pessoais: nome, telefone, e-mail e cidade.");
    expect(dialog).toHaveTextContent("Fica registrado quem baixou, quando e com quais filtros.");
    expect(dialog).toHaveTextContent("O arquivo traz todas as empresas.");
    expect(screen.getByRole("heading", { name: "Baixar planilha" })).toHaveFocus();
  });

  it("sem filtro avisa que vai a base inteira; sem registro não promete registro", () => {
    mount({ activeFilters: [], recorded: false });
    openDialog();
    expect(screen.getByRole("dialog")).toHaveTextContent("Sem filtros: vai a base inteira.");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("Fica registrado");
  });

  it("Esc fecha e devolve o foco ao botão", async () => {
    mount();
    openDialog();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Baixar planilha" })).toHaveFocus());
  });

  it("baixa o arquivo inteiro e diz que baixou", async () => {
    const { download } = mount();
    openDialog();
    confirm();
    expect(await screen.findByText("Planilha baixada.")).toBeInTheDocument();
    expect(download).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "freelancers.csv");
  });

  it("arquivo que termina com ERRO: não é salvo", async () => {
    mount({ download: vi.fn(async () => file(`${"linha;".repeat(200)}\nERRO: exportação incompleta\n`)) });
    openDialog();
    confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent("O arquivo saiu incompleto e não foi salvo.");
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("409 com o corpo em Blob mostra que já há uma exportação", async () => {
    const download = vi.fn(async () => {
      throw Object.assign(new Error("409"), {
        isAxiosError: true,
        response: { status: 409, data: new Blob([JSON.stringify({ error: { code: "EXPORT_RUNNING" } })]) },
      });
    });
    mount({ download });
    openDialog();
    confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent("Já há uma exportação em andamento.");
  });

  it("falha de rede", async () => {
    mount({ download: vi.fn(async () => Promise.reject(new Error("caiu"))) });
    openDialog();
    confirm();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não conseguimos gerar a planilha. Confira a conexão e tente de novo.");
  });

  const httpFailure = (status: number, body: string) =>
    vi.fn(async () => {
      throw Object.assign(new Error(String(status)), {
        isAxiosError: true,
        response: { status, data: new Blob([body]) },
      });
    });

  it.each([
    [403, JSON.stringify({ error: { code: "FORBIDDEN" } }), "Seu acesso não inclui esta lista. Peça a liberação a quem cuida dos usuários do painel."],
    [500, JSON.stringify({ error: { code: "INTERNAL" } }), "O servidor não conseguiu gerar a planilha. Tente de novo em alguns minutos."],
    [502, "<html>Bad Gateway</html>", "O servidor não conseguiu gerar a planilha. Tente de novo em alguns minutos."],
    [429, JSON.stringify({ error: { code: "TOO_MANY_REQUESTS" } }), "Não conseguimos gerar a planilha. Tente de novo em alguns minutos."],
  ])("falha %i não manda conferir a conexão", async (status, body, text) => {
    mount({ download: httpFailure(status, body) });
    openDialog();
    confirm();
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("Cancelar interrompe e não salva o que chegar depois", async () => {
    let signal: AbortSignal | undefined;
    let finish = (_: ReturnType<typeof file>) => {};
    mount({
      download: vi.fn((s: AbortSignal) => {
        signal = s;
        return new Promise<ReturnType<typeof file>>((resolve) => (finish = resolve));
      }),
    });
    openDialog();
    confirm();
    expect(screen.getByRole("dialog")).toHaveTextContent("Gerando o arquivo…");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(signal?.aborted).toBe(true);
    await act(async () => finish(file("nome\n")));
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("Esc durante a geração não cancela nem fecha", async () => {
    let signal: AbortSignal | undefined;
    mount({
      download: vi.fn((s: AbortSignal) => {
        signal = s;
        return new Promise<ReturnType<typeof file>>(() => {});
      }),
    });
    openDialog();
    confirm();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toHaveTextContent("Gerando o arquivo…");
    expect(signal?.aborted).toBe(false);
  });

  it("com a lista atualizando não mostra o total antigo nem deixa baixar", () => {
    const props: ExportButtonProps = {
      download: vi.fn(async () => file("nome\n")),
      noun: NOUN,
      total: { value: 120, approx: false },
      activeFilters: [],
      personalData: "nome",
      recorded: false,
    };
    const view = render(<ExportButton {...props} updating />);
    expect(screen.getByRole("button", { name: "Baixar planilha" })).toBeDisabled();

    // O filtro pode trocar com o diálogo já aberto.
    view.rerender(<ExportButton {...props} />);
    openDialog();
    view.rerender(<ExportButton {...props} updating />);
    expect(screen.getByRole("dialog")).not.toHaveTextContent("120");
    expect(screen.getByRole("dialog")).toHaveTextContent("Atualizando a lista…");
    expect(screen.getByRole("button", { name: "Baixar" })).toBeDisabled();
  });

  it("atualizando, um zero antigo não diz que não há linhas", () => {
    mount({ total: { value: 0, approx: false }, updating: true });
    expect(screen.queryByText("Não há linhas para baixar com esses filtros.")).not.toBeInTheDocument();
  });

  it("zero linhas desliga o botão e diz por quê", () => {
    mount({ total: { value: 0, approx: false } });
    expect(screen.getByRole("button", { name: "Baixar planilha" })).toBeDisabled();
    expect(screen.getByText("Não há linhas para baixar com esses filtros.")).toBeInTheDocument();
  });
});
