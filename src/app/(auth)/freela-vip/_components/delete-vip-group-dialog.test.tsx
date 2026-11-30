import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DeleteVipGroupDialog } from "./delete-vip-group-dialog";

function setup(isPending = false, stores: string[] = ['Coco Bambu Jundiaí']) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(<DeleteVipGroupDialog groupName="VIP Coco Bambu" storeNames={stores} isPending={isPending} onConfirm={onConfirm} onClose={onClose} />);
  return { onConfirm, onClose };
}

describe("DeleteVipGroupDialog", () => {
  it("explica o que acontece e só libera o botão com o nome do grupo digitado", () => {
    const { onConfirm } = setup();
    expect(screen.getByText(/vagas abertas que eram só para os VIPs voltam a ser públicas/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Excluir grupo VIP" });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Para confirmar, digite o nome do grupo/), { target: { value: "vip coco" } });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Para confirmar, digite o nome do grupo/), {
      target: { value: "vip  coco bambu" },
    });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledWith("vip  coco bambu");
  });

  it("achado 4: diz que o grupo continua no WhatsApp e que a exclusão vale para todas as lojas do grupo", () => {
    setup(false, ["Coco Bambu Jundiaí", "Coco Bambu Campinas"]);
    expect(screen.getByText(/O grupo continua no WhatsApp com quem está nele/)).toBeInTheDocument();
    expect(screen.getByText(/grupo inteiro, com todas as lojas dele \(Coco Bambu Jundiaí, Coco Bambu Campinas\)/)).toBeInTheDocument();
    expect(screen.queryByText("Todos saem da lista VIP desta loja.")).not.toBeInTheDocument();
  });

  it("enquanto exclui, o botão trava", () => {
    setup(true);
    expect(screen.getByRole("button", { name: /Excluindo/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });
});
