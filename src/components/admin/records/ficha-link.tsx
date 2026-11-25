"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRecordsAccess } from "@/modules/admin/application/use-records-access";

interface Props {
  vacancyId: string | null | undefined;
  /** "button" = "Ficha da contratação" no cabeçalho do modal; "link" = "Ficha" nas listas. */
  variant?: "button" | "link";
  className?: string;
}

/**
 * Entrada da ficha da contratação (risco trabalhista F4, 6.3; A4; `ux-f3-f4.md` §5.2). Só aparece com
 * `RECORDS` (e, portanto, com a chave dos registros ligada). Abre numa aba nova, para não perder o
 * modal de onde veio; a sessão é a mesma (o token mora no `localStorage` da mesma origem).
 */
export function FichaLink({ vacancyId, variant = "link", className }: Props) {
  const canRecords = useRecordsAccess();
  if (!canRecords || !vacancyId) return null;
  const href = `/ficha/${encodeURIComponent(vacancyId)}`;
  if (variant === "button") {
    return (
      <Link
        href={href}
        target="_blank"
        rel="noopener"
        className={cn(
          "inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-3 text-sm font-medium text-[#1d1d1b] hover:bg-[#f7f7f7]",
          className,
        )}
      >
        <FileText className="h-4 w-4" aria-hidden />
        Ficha da contratação
      </Link>
    );
  }
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener"
      className={cn("text-xs font-semibold text-[#b9770e] underline", className)}
    >
      Ficha
    </Link>
  );
}
