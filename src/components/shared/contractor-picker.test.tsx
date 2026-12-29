import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContractorOption } from "@/modules/admin/infrastructure/admin-lists-api";

const api = vi.hoisted(() => ({ options: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({ getContractorOptions: api.options }));

import { ContractorMultiPicker, ContractorPicker, type ContractorPickerProps } from "./contractor-picker";

const option = (id: string, over: Partial<ContractorOption> = {}): ContractorOption => ({
  id,
  userId: `u-${id}`,
  name: `Bar ${id}`,
  contactName: "Ana",
  city: "Jundiaí",
  uf: "SP",
  ...over,
});
const forbidden = () =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status: 403,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

/** Responde como a API: por `ids` devolve só os pedidos; senão, a lista toda. */
const serve = (br: ContractorOption[], casa: ContractorOption[] | Error = [], hasMore = false) =>
  api.options.mockImplementation(async (product: string, { ids }: { ids?: string[] }) => {
    const rows = product === "br" ? br : casa;
    if (rows instanceof Error) throw rows;
    return ids
      ? { data: rows.filter((r) => ids.includes(r.id) || ids.includes(r.userId)), hasMore: false }
      : { data: rows, hasMore };
  });

const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>,
  );

function Controlled({ onPick, ...props }: Partial<ContractorPickerProps> & { onPick?: (...a: unknown[]) => void }) {
  const [value, setValue] = useState<string | null>(props.value ?? null);
  return (
    <ContractorPicker
      label="Empresa"
      valueKey="id"
      {...props}
      value={value}
      onChange={(v, o) => {
        setValue(v);
        onPick?.(v, o);
      }}
    />
  );
}

const field = () => screen.getByRole("combobox", { name: "Empresa" });

describe("ContractorPicker", () => {
  beforeEach(() => {
    api.options.mockReset();
  });
  afterEach(cleanup);

  it("só pontuação não vai à API (ela responderia 400): pede uma letra ou um número", async () => {
    serve([option("1")]);
    wrap(<Controlled />);
    fireEvent.focus(field());
    await screen.findByRole("option", { name: /Bar 1/ });

    fireEvent.change(field(), { target: { value: "--" } });
    expect(await screen.findByText("Digite uma letra ou um número.")).toBeInTheDocument();
    expect(api.options.mock.calls.map(([, params]) => params.q)).not.toContain("--");
    expect(screen.queryByRole("option", { name: /Bar 1/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma empresa/)).not.toBeInTheDocument();

    fireEvent.change(field(), { target: { value: "-1" } });
    await waitFor(() => expect(api.options.mock.calls.map(([, params]) => params.q)).toContain("-1"));
  });

  it("fechado não busca; ao abrir mostra as primeiras, e 1 letra já procura", async () => {
    serve([option("1"), option("2")], [], true);
    wrap(<Controlled />);
    expect(api.options).not.toHaveBeenCalled();

    fireEvent.focus(field());
    expect(await screen.findByRole("option", { name: /Bar 1 · Jundiaí\/SP/ })).toBeInTheDocument();
    expect(screen.getByText("Há mais empresas. Escreva mais letras.")).toBeInTheDocument();

    fireEvent.change(field(), { target: { value: "b" } });
    await waitFor(() =>
      expect(api.options).toHaveBeenLastCalledWith("br", { q: "b", limit: 20 }, expect.anything()),
    );
  });

  it("teclado: setas, Enter escolhe, Esc fecha e mantém; devolve a opção inteira", async () => {
    serve([option("1"), option("2")]);
    const onPick = vi.fn();
    wrap(<Controlled onPick={onPick} />);
    fireEvent.focus(field());
    await screen.findAllByRole("option");

    fireEvent.keyDown(field(), { key: "End" });
    fireEvent.keyDown(field(), { key: "Home" });
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith("2", { ...option("2"), products: ["br"] });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field()).toHaveValue("Bar 2 · Jundiaí/SP");

    fireEvent.click(field());
    await screen.findByRole("listbox");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field()).toHaveValue("Bar 2 · Jundiaí/SP");
  });

  it("a opção que limpa vem primeiro", async () => {
    serve([option("1")]);
    const onPick = vi.fn();
    wrap(<Controlled value="1" clearLabel="Todas as empresas" onPick={onPick} />);
    fireEvent.focus(field());
    fireEvent.click(await screen.findByRole("option", { name: "Todas as empresas" }));
    expect(onPick).toHaveBeenCalledWith(null, null);
  });

  it("valor inicial mostra o nome; excluída diz que não achou, sem o código", async () => {
    serve([option("1")]);
    wrap(<Controlled valueKey="userId" value="u-1" />);
    expect(field()).toHaveValue("Carregando empresa…");
    await waitFor(() => expect(field()).toHaveValue("Bar 1 · Jundiaí/SP"));
    cleanup();

    wrap(<Controlled value="sumiu" />);
    await waitFor(() => expect(field()).toHaveValue("Empresa não encontrada (pode ter sido excluída)"));
  });

  it("nos dois produtos: a mesma conta vira uma opção com as duas etiquetas", async () => {
    serve([option("1")], [option("9", { userId: "u-1" }), option("3", { name: "" })]);
    wrap(<Controlled source="both" valueKey="userId" />);
    fireEvent.focus(field());
    const both = await screen.findByRole("option", { name: /Bar 1/ });
    expect(within(both).getByText("Bares")).toBeInTheDocument();
    expect(within(both).getByText("Casa")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Empresa sem nome/ })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("só o Casa falhando: mostra o resto e avisa", async () => {
    serve([option("1")], new Error("fora"));
    wrap(<Controlled source="both" />);
    fireEvent.focus(field());
    expect(await screen.findByText("Não conseguimos buscar no Freela em Casa.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Bar 1/ })).toBeInTheDocument();
  });

  it("403 aparece escrito; outro erro oferece tentar de novo", async () => {
    api.options.mockRejectedValue(forbidden());
    wrap(<Controlled />);
    fireEvent.focus(field());
    expect(await screen.findByText("Seu acesso não inclui a lista de empresas.")).toBeInTheDocument();
    cleanup();

    api.options.mockRejectedValue(new Error("caiu"));
    wrap(<Controlled />);
    fireEvent.focus(field());
    expect(await screen.findByText("Não conseguimos buscar as empresas.")).toBeInTheDocument();
    serve([option("1")]);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("option", { name: /Bar 1/ })).toBeInTheDocument();
  });

  it("nada achado diz o que foi procurado", async () => {
    serve([]);
    wrap(<Controlled />);
    fireEvent.focus(field());
    fireEvent.change(field(), { target: { value: "xyz" } });
    expect(await screen.findByText("Nenhuma empresa com “xyz”. Confira os acentos.")).toBeInTheDocument();
  });

  it("várias lojas: a primeira é a principal, a travada não sai e o teto vale", async () => {
    serve([option("1"), option("2"), option("3")]);
    const onChange = vi.fn();
    wrap(
      <ContractorMultiPicker
        label="Lojas"
        valueKey="userId"
        value={["u-1", "u-2"]}
        lockedId="u-1"
        max={3}
        onChange={onChange}
      />,
    );
    const chosen = await screen.findByRole("list", { name: "Lojas escolhidas" });
    await waitFor(() => expect(within(chosen).getByText("Bar 1 · Jundiaí/SP")).toBeInTheDocument());
    expect(within(chosen).getByText("principal, não muda")).toBeInTheDocument();
    expect(within(chosen).queryByRole("button", { name: "Tirar Bar 1 · Jundiaí/SP" })).not.toBeInTheDocument();
    fireEvent.click(within(chosen).getByRole("button", { name: "Tirar Bar 2 · Jundiaí/SP" }));
    expect(onChange).toHaveBeenLastCalledWith(["u-1"], expect.any(Array));

    const search = screen.getByRole("combobox", { name: "Lojas" });
    fireEvent.focus(search);
    fireEvent.click(await screen.findByRole("option", { name: /Bar 3/ }));
    expect(onChange).toHaveBeenLastCalledWith(["u-1", "u-2", "u-3"], expect.any(Array));
  });
});
