"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  /**
   * Largura do diálogo (ex.: `max-w-4xl`). A largura mora AQUI, no invólucro
   * — passar `max-w-*` no `DialogContent` não tem efeito, porque o invólucro
   * já limita em `max-w-lg`.
   */
  className?: string;
}

/**
 * Esc fecha pelo mesmo caminho do clique fora (quem não deixa fechar ali também não deixa aqui), o
 * Tab dá a volta dentro do quadro e, ao sair, o foco volta para quem abriu.
 */
export function Dialog({ open, ...props }: DialogProps) {
  return open ? <DialogLayer {...props} /> : null;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** Os quadros abertos, o de cima por último: só ele ouve o teclado. */
const openLayers: object[] = [];

function useDialogKeyboard(layer: React.RefObject<HTMLDivElement | null>, onEscape: () => void) {
  // Lido na primeira renderização: o `autoFocus` de um campo vem antes dos efeitos.
  const [opener] = React.useState(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );
  const escape = React.useRef(onEscape);
  React.useEffect(() => {
    escape.current = onEscape;
  });
  React.useEffect(() => {
    const frame = layer.current;
    if (!frame) return;
    const me = {};
    openLayers.push(me);
    // No painel, e não no primeiro campo: o título é lido e o teclado do celular não sobe.
    if (!frame.contains(document.activeElement)) {
      const panel = frame.querySelector<HTMLElement>("[data-dialog-panel]") ?? frame;
      panel.focus({ preventScroll: true });
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (openLayers[openLayers.length - 1] !== me || event.defaultPrevented || event.isComposing) {
        return;
      }
      if (event.key === "Escape") {
        // Uma gaveta embaixo do quadro também ouve o Esc: fecha uma coisa por vez.
        event.stopPropagation();
        escape.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...frame.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.checkVisibility?.() ?? true,
      );
      if (items.length === 0) return;
      const active = document.activeElement;
      const outside = !frame.contains(active) || !(active instanceof HTMLElement);
      const at = items.indexOf(active as HTMLElement);
      const goesOut = event.shiftKey ? at <= 0 : at === items.length - 1;
      // Parado no painel (sem item), o Tab para a frente já cai no primeiro.
      if (!outside && !goesOut) return;
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0].focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openLayers.splice(openLayers.indexOf(me), 1);
      // Quem fechou pode já ter levado o foco para outro lugar: aí ele fica lá.
      const lost = document.activeElement === document.body || frame.contains(document.activeElement);
      if (lost && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [layer, opener]);
}

const KEYBOARD_PX = 120;

/**
 * O pedaço da tela que o teclado do celular deixa à vista: ele cobre a página sem encolhê-la, e o
 * botão de confirmar ficava embaixo dele. `--dialog-h` é a altura que o quadro pode usar.
 */
function useVisibleArea(): React.CSSProperties | undefined {
  const [area, setArea] = React.useState<React.CSSProperties>();
  React.useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const below = window.innerHeight - view.height - view.offsetTop;
      // Ampliada com os dedos, a tela também encolhe: isso não é teclado.
      const typing = view.scale === 1 && window.innerHeight - view.height > KEYBOARD_PX;
      setArea(
        typing
          ? ({
              top: `${view.offsetTop}px`,
              bottom: `${below}px`,
              "--dialog-h": `${view.height}px`,
            } as React.CSSProperties)
          : undefined,
      );
    };
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return area;
}

function DialogLayer({ onOpenChange, children, className }: Omit<DialogProps, "open">) {
  // Só fecha quando o clique COMEÇOU no overlay. Um `click` solto no overlay
  // também chega quando a pessoa escolhe uma opção num `<select>` nativo dentro
  // do diálogo: o popup fecha e o browser entrega o clique ao que está sob o
  // ponteiro — e o overlay cobre a tela inteira. Era o "card fecha ao trocar o
  // plano" das Assinaturas (09/09/2026).
  const pressStartedOnOverlay = React.useRef(false);
  const layer = React.useRef<HTMLDivElement>(null);
  useDialogKeyboard(layer, () => onOpenChange(false));
  const area = useVisibleArea();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={area}>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        data-testid="dialog-overlay"
        onPointerDown={(e) => {
          pressStartedOnOverlay.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          const startedHere = pressStartedOnOverlay.current;
          pressStartedOnOverlay.current = false;
          if (startedHere && e.target === e.currentTarget) onOpenChange(false);
        }}
      />
      <div
        ref={layer}
        tabIndex={-1}
        className={cn("relative z-50 w-full max-w-lg mx-4 outline-none", className)}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Quadro com texto a digitar no celular: o corpo rola e o rodapé fica à vista, com ou sem teclado.
 * `DIALOG_FIT` no `DialogContent` e `DIALOG_BODY` no corpo.
 */
export const DIALOG_FIT = "flex max-h-[calc(var(--dialog-h,100dvh)-1.5rem)] flex-col";
export const DIALOG_BODY = "min-h-0 flex-1 overflow-y-auto pr-1";

/**
 * O painel branco do diálogo. Aceita atributos HTML (`role`, `aria-*`) para o
 * papel de diálogo ficar no próprio painel, sem um wrapper aninhado.
 */
export function DialogContent({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      tabIndex={-1}
      data-dialog-panel=""
      {...props}
      className={cn(
        "bg-white rounded-xl border border-[#e5e5e5] shadow-lg p-6 outline-none",
        className
      )}
    >
      {children}
    </div>
  );
}

export function DialogHeader({
  children,
}: {
  children: React.ReactNode;
}) {
  // Folga para o X, que no toque tem 44 px.
  return <div className="mb-4 pr-6">{children}</div>;
}

export function DialogTitle({
  children,
  id,
}: {
  children: React.ReactNode;
  /** Para o painel apontar com `aria-labelledby`. */
  id?: string;
}) {
  return (
    <h2
      id={id}
      className="text-lg font-bold text-[#1d1d1b]"
      style={{ fontFamily: "var(--font-display)" }}
    >
      {children}
    </h2>
  );
}

export function DialogDescription({
  children,
}: {
  children: React.ReactNode;
}) {
  return <p className="text-sm text-[#737373] mt-1">{children}</p>;
}

export function DialogFooter({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  // `flex-wrap`: o diálogo tem largura fixa e, sem quebra, botão que não cabe
  // era empurrado para a esquerda pelo `justify-end` e sumia cortado.
  return <div className={cn("flex flex-wrap justify-end gap-2 mt-6", className)}>{children}</div>;
}

export function DialogClose({
  onClick,
}: {
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label="Fechar janela"
      onClick={onClick}
      className="absolute top-1.5 right-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-md text-[#525252] transition-colors hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-[#1d1d1b] lg:top-3 lg:right-3 lg:h-8 lg:w-8"
    >
      <X className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
