import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DataTable, planMobileCard, type Column } from "./data-table";

type Row = { id: string; nome: string; codigo: string };
const ROWS: Row[] = [
  { id: "1", nome: "Bruno", codigo: "c-1" },
  { id: "2", nome: "Ana", codigo: "c-2" },
];
const COLUMNS: Column<Row>[] = [
  { header: "Nome", accessor: "nome", sortKey: "name", sortLabels: { asc: "A a Z", desc: "Z a A" } },
  { header: "Data", accessor: () => "29/12", sortKey: "createdAt" },
  { header: "Código", accessor: "codigo", mobile: "more" },
  { header: "Ações", accessor: (r) => <button type="button">Ver {r.nome}</button> },
];

const desktop = () => within(screen.getByTestId("data-table-desktop"));
const cards = () => within(screen.getByTestId("data-table-cards"));

afterEach(cleanup);

describe("DataTable — layout e moldura", () => {
  it("layout 'cards' desenha só os cartões e 'table' só a tabela", () => {
    const view = render(<DataTable columns={COLUMNS} data={ROWS} layout="cards" />);
    expect(screen.queryByTestId("data-table-desktop")).not.toBeInTheDocument();
    expect(cards().getAllByRole("listitem")).toHaveLength(2);

    view.rerender(<DataTable columns={COLUMNS} data={ROWS} layout="table" />);
    expect(screen.queryByTestId("data-table-cards")).not.toBeInTheDocument();
    expect(screen.getByTestId("data-table-desktop")).not.toHaveClass("hidden");
  });

  it("frame 'none' não desenha a barra de busca nem o rodapé", () => {
    render(<DataTable columns={COLUMNS} data={ROWS} frame="none" footer={<p>rodapé</p>} />);
    expect(screen.queryByPlaceholderText("Buscar...")).not.toBeInTheDocument();
    expect(screen.queryByText("rodapé")).not.toBeInTheDocument();
  });

  it("linhas ganham data-row-id e foco programático nos modos novos, não no 'both'", () => {
    const view = render(<DataTable columns={COLUMNS} data={ROWS} layout="table" />);
    const row = desktop().getByText("Bruno").closest("tr");
    expect(row).toHaveAttribute("data-row-id", "1");
    expect(row).toHaveAttribute("tabindex", "-1");

    view.rerender(<DataTable columns={COLUMNS} data={ROWS} />);
    expect(desktop().getByText("Bruno").closest("tr")).not.toHaveAttribute("data-row-id");
  });
});

describe("DataTable — ordem do servidor", () => {
  it("o cabeçalho é um botão (teclado), pede a ordem e não reordena no navegador", () => {
    const onChange = vi.fn();
    render(<DataTable columns={COLUMNS} data={ROWS} layout="table" serverSort={{ value: "-createdAt", onChange }} />);
    const header = desktop().getByRole("columnheader", { name: "Data" });
    expect(header).toHaveAttribute("aria-sort", "descending");

    fireEvent.click(within(header).getByRole("button", { name: "Data" }));
    expect(onChange).toHaveBeenLastCalledWith("createdAt");

    fireEvent.click(desktop().getByRole("button", { name: "Nome" }));
    expect(onChange).toHaveBeenLastCalledWith("name");
    expect(desktop().getAllByRole("row")[1]).toHaveTextContent("Bruno");
  });

  it("nos modos novos a seta da ordem e o giro têm contraste; no modo antigo seguem âmbar", () => {
    const serverSort = { value: "-createdAt", onChange: () => {} };
    const view = render(<DataTable columns={COLUMNS} data={ROWS} layout="table" serverSort={serverSort} isFetching />);
    const icon = () => desktop().getByRole("columnheader", { name: "Data" }).querySelector("svg");
    expect(icon()).toHaveClass("text-[#8a5300]");
    expect(view.container.querySelector(".animate-spin")).toHaveClass("text-[#8a5300]");

    view.rerender(<DataTable columns={COLUMNS} data={[]} layout="cards" serverSort={serverSort} isFetching />);
    expect(view.container.querySelector(".animate-spin")).toHaveClass("text-[#8a5300]");

    // Montagem nova: o `defaultSort` só vale na primeira.
    view.unmount();
    const old = render(
      <DataTable
        columns={[{ header: "Data", accessor: "nome", sortable: true, sortAccessor: (r: Row) => r.nome }]}
        data={ROWS}
        defaultSort={{ index: 0, direction: "asc" }}
        isFetching
      />,
    );
    expect(icon()).toHaveClass("text-[#eca826]");
    expect(old.container.querySelector(".animate-spin")).toHaveClass("text-[#eca826]");
  });

  it("no celular a ordem aparece escrita", () => {
    const onChange = vi.fn();
    render(<DataTable columns={COLUMNS} data={ROWS} layout="cards" serverSort={{ value: "name", onChange }} />);
    const select = cards().getByLabelText("Ordenar por");
    expect(select).toHaveValue("name");
    expect(select).toHaveClass("h-11", "md:h-10");
    expect(within(select).getByRole("option", { name: "Z a A" })).toHaveValue("-name");
    expect(within(select).getByRole("option", { name: "Data: maior primeiro" })).toHaveValue("-createdAt");
    fireEvent.change(select, { target: { value: "-createdAt" } });
    expect(onChange).toHaveBeenCalledWith("-createdAt");
    fireEvent.change(select, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });
});

describe("DataTable — 'Ver mais' no cartão", () => {
  it("coluna 'more' fica fechada até tocar", () => {
    render(<DataTable columns={COLUMNS} data={[ROWS[0]]} layout="cards" />);
    const button = cards().getByRole("button", { name: "Ver mais Bruno" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(cards().queryByText("c-1")).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(cards().getByText("c-1")).toBeInTheDocument();
    expect(cards().getByRole("button", { name: "Ver menos Bruno" })).toHaveAttribute("aria-expanded", "true");
  });

  it("cada botão diz de quem é", () => {
    render(<DataTable columns={COLUMNS} data={ROWS} layout="cards" />);
    expect(cards().getByRole("button", { name: "Ver mais Bruno" })).toBeInTheDocument();
    expect(cards().getByRole("button", { name: "Ver mais Ana" })).toBeInTheDocument();
  });

  it("planMobileCard separa 'more' sem mexer no resto", () => {
    expect(planMobileCard(COLUMNS)).toEqual({ title: 0, fields: [1], more: [2], actions: [3] });
  });
});
