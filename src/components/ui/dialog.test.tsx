import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Dialog, DialogClose, DialogContent, DialogFooter } from "./dialog";

describe("Dialog — fechar pelo overlay", () => {
  it("fecha quando o clique começa e termina no overlay", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>conteúdo</DialogContent>
      </Dialog>,
    );
    const overlay = screen.getByTestId("dialog-overlay");
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ignora o clique solto no overlay (escolha num <select> nativo dentro do diálogo)", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <select aria-label="plano" defaultValue="a">
            <option value="a">A</option>
            <option value="b">B</option>
          </select>
        </DialogContent>
      </Dialog>,
    );
    const select = screen.getByLabelText("plano");
    fireEvent.pointerDown(select);
    fireEvent.change(select, { target: { value: "b" } });
    // O popup nativo fecha e o browser entrega o click ao que está sob o ponteiro.
    fireEvent.click(screen.getByTestId("dialog-overlay"));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("não renderiza nada fechado", () => {
    render(
      <Dialog open={false} onOpenChange={() => {}}>
        <DialogContent>conteúdo</DialogContent>
      </Dialog>,
    );
    expect(screen.queryByTestId("dialog-overlay")).not.toBeInTheDocument();
  });
});

describe("Dialog — teclado e foco", () => {
  function Screen({ onClose = () => {}, children }: { onClose?: () => void; children?: React.ReactNode }) {
    const [open, setOpen] = React.useState(false);
    const close = () => {
      onClose();
      setOpen(false);
    };
    return (
      <>
        <button onClick={() => setOpen(true)}>Abrir</button>
        <button>Atrás do quadro</button>
        <Dialog open={open} onOpenChange={close}>
          <DialogContent role="dialog" aria-label="Quadro">
            <DialogClose onClick={close} />
            {children ?? <button>Confirmar</button>}
          </DialogContent>
        </Dialog>
      </>
    );
  }
  const openIt = () => {
    const opener = screen.getByRole("button", { name: "Abrir" });
    opener.focus();
    fireEvent.click(opener);
    return opener;
  };
  const press = (key: string, over = {}) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key, ...over });

  it("Esc fecha, e o foco volta para quem abriu", () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    const opener = openIt();
    expect(screen.getByRole("dialog", { name: "Quadro" })).toContainElement(
      document.activeElement as HTMLElement,
    );
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("Esc que o campo de dentro já usou não fecha o quadro", () => {
    const onClose = vi.fn();
    render(
      <Screen onClose={onClose}>
        <input aria-label="busca" onKeyDown={(e) => e.key === "Escape" && e.preventDefault()} />
      </Screen>,
    );
    openIt();
    screen.getByRole("textbox", { name: "busca" }).focus();
    press("Escape");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("o Tab dá a volta dentro do quadro, nos dois sentidos", () => {
    render(<Screen />);
    openIt();
    const close = screen.getByRole("button", { name: "Fechar janela" });
    const last = screen.getByRole("button", { name: "Confirmar" });
    last.focus();
    press("Tab");
    expect(close).toHaveFocus();
    press("Tab", { shiftKey: true });
    expect(last).toHaveFocus();
    // Quem já saiu do quadro volta para ele.
    screen.getByRole("button", { name: "Atrás do quadro" }).focus();
    press("Tab");
    expect(close).toHaveFocus();
  });

  it("quem já escolheu onde pôr o foco continua com ele", () => {
    render(
      <Screen>
        <input aria-label="nome" autoFocus />
      </Screen>,
    );
    openIt();
    expect(screen.getByRole("textbox", { name: "nome" })).toHaveFocus();
  });

  it("com dois quadros, Esc fecha só o de cima", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    const both = (innerOpen: boolean) => (
      <Dialog open onOpenChange={outer}>
        <DialogContent>
          fora
          <Dialog open={innerOpen} onOpenChange={inner}>
            <DialogContent>
              <button>dentro</button>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    );
    const { rerender } = render(both(false));
    rerender(both(true));
    press("Escape");
    expect(inner).toHaveBeenCalledWith(false);
    expect(outer).not.toHaveBeenCalled();
  });

  it("o X tem nome e 44 px no toque", () => {
    render(<Screen />);
    openIt();
    const close = screen.getByRole("button", { name: "Fechar janela" });
    expect(close).toHaveAttribute("type", "button");
    expect(close).toHaveClass("h-11", "w-11");
  });

  it("com o teclado do celular aberto, o quadro cabe no que sobra da tela", () => {
    const listeners: Record<string, () => void> = {};
    const view = {
      height: 640,
      offsetTop: 0,
      scale: 1,
      addEventListener: (type: string, fn: () => void) => (listeners[type] = fn),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("visualViewport", view);
    vi.stubGlobal("innerHeight", 640);
    render(<Screen />);
    openIt();
    const frame = screen.getByTestId("dialog-overlay").parentElement!;
    expect(frame.style.getPropertyValue("--dialog-h")).toBe("");
    view.height = 340;
    act(() => listeners.resize());
    expect(frame.style.getPropertyValue("--dialog-h")).toBe("340px");
    expect(frame.style.bottom).toBe("300px");
    // Com a tela ampliada pelos dedos, o tamanho muda sem teclado: nada se mexe.
    view.scale = 2;
    act(() => listeners.resize());
    expect(frame.style.bottom).toBe("");
    vi.unstubAllGlobals();
  });
});

describe("DialogFooter", () => {
  // O diálogo tem largura fixa (max-w-lg). Com 4 botões ("Finalizar e pagar",
  // "Cancelar Vaga", "Reiniciar (no-show)", "Fechar" no detalhe da vaga) a
  // linha não cabia; sem quebra, o `justify-end` empurrava o excesso para a
  // ESQUERDA e o primeiro botão sumia cortado (28/09/2026). jsdom não mede
  // layout, então o teste trava a regra: o rodapé quebra linha por padrão.
  it("quebra os botões em linhas quando não cabem", () => {
    render(
      <DialogFooter>
        <button>Um</button>
        <button>Dois</button>
      </DialogFooter>,
    );
    expect(screen.getByText("Um").parentElement).toHaveClass("flex-wrap");
  });

  it("mantém o className de quem chama", () => {
    render(
      <DialogFooter className="sm:justify-between">
        <button>Um</button>
      </DialogFooter>,
    );
    const footer = screen.getByText("Um").parentElement;
    expect(footer).toHaveClass("flex-wrap");
    expect(footer).toHaveClass("sm:justify-between");
  });
});

describe("DialogContent — papel no próprio painel", () => {
  it("repassa role e aria-* para o painel (sem um wrapper aninhado)", () => {
    render(
      <Dialog open onOpenChange={vi.fn()}>
        <DialogContent role="alertdialog" aria-modal="true" aria-label="Confirmar" className="p-2">
          <p>texto</p>
        </DialogContent>
      </Dialog>,
    );
    const panel = screen.getByRole("alertdialog", { name: "Confirmar" });
    expect(panel).toHaveAttribute("aria-modal", "true");
    expect(panel).toHaveClass("p-2");
    expect(panel.firstElementChild?.tagName).toBe("P");
  });
});
