import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ManageGroupStoresDialog } from "./manage-group-stores-dialog";

function setup(stores: Array<{ id: string; name: string; isPrimary: boolean }>) {
  const onAdd = vi.fn();
  const onRemove = vi.fn();
  render(
    <ManageGroupStoresDialog
      stores={stores}
      freeStores={[{ id: "s9", name: "Loja Livre" }]}
      isAdding={false}
      isRemoving={false}
      onAdd={onAdd}
      onRemove={onRemove}
      onClose={vi.fn()}
    />,
  );
  return { onAdd, onRemove };
}

describe("ManageGroupStoresDialog", () => {
  afterEach(() => vi.restoreAllMocks());

  it("com muitas lojas, a lista rola e o rodapé continua ao alcance", () => {
    setup(Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, name: `Loja ${i}`, isPrimary: i === 0 })));
    const lista = screen.getByRole("list", { name: "Lojas do grupo" });
    expect(lista.className).toContain("max-h-[55vh]");
    expect(lista.className).toContain("overflow-y-auto");
  });

  it("coloca uma loja livre no grupo", () => {
    const { onAdd } = setup([{ id: "s1", name: "Loja A", isPrimary: true }]);
    const colocar = screen.getByRole("button", { name: "Colocar" });
    expect(colocar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Colocar mais uma loja"), { target: { value: "s9" } });
    fireEvent.click(colocar);
    expect(onAdd).toHaveBeenCalledWith("s9");
  });

  it("o grupo de uma loja só não deixa tirar", () => {
    setup([{ id: "s1", name: "Loja A", isPrimary: true }]);
    expect(screen.getByRole("button", { name: "Tirar" })).toBeDisabled();
  });

  it("tira uma loja só depois de confirmar", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onRemove } = setup([
      { id: "s1", name: "Loja A", isPrimary: true },
      { id: "s2", name: "Loja B", isPrimary: false },
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: "Tirar" })[1]);
    expect(confirm).toHaveBeenCalled();
    expect(onRemove).toHaveBeenCalledWith("s2");
  });

  it("cancelar a confirmação não tira nada", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onRemove } = setup([
      { id: "s1", name: "Loja A", isPrimary: true },
      { id: "s2", name: "Loja B", isPrimary: false },
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: "Tirar" })[0]);
    expect(onRemove).not.toHaveBeenCalled();
  });
});
