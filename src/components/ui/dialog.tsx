"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

// Dívida: não prende o Tab, não devolve o foco ao gatilho e não fecha com Esc. Quem precisa trata
// no próprio diálogo (ex.: `ExportButton`).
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

export function Dialog({ open, onOpenChange, children, className }: DialogProps) {
  // Só fecha quando o clique COMEÇOU no overlay. Um `click` solto no overlay
  // também chega quando a pessoa escolhe uma opção num `<select>` nativo dentro
  // do diálogo: o popup fecha e o browser entrega o clique ao que está sob o
  // ponteiro — e o overlay cobre a tela inteira. Era o "card fecha ao trocar o
  // plano" das Assinaturas (09/09/2026).
  const pressStartedOnOverlay = React.useRef(false);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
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
      <div className={cn("relative z-50 w-full max-w-lg mx-4", className)}>{children}</div>
    </div>
  );
}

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
      {...props}
      className={cn(
        "bg-white rounded-xl border border-[#e5e5e5] shadow-lg p-6",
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
  return <div className="mb-4">{children}</div>;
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
      onClick={onClick}
      className="absolute top-4 right-4 p-1 rounded-md hover:bg-[#f7f7f7] text-[#737373] transition-colors"
    >
      <X className="w-4 h-4" />
    </button>
  );
}
