"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminContractor } from "@/modules/admin/application/use-admin-contractors";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";

interface ContractorDetailProps {
  id: string;
  /** Cabeçalho do diálogo enquanto os dados não chegam. */
  title: string;
  companyName: string;
  onClose: () => void;
  /** Botão principal, desligado até os dados chegarem (ex.: "Salvar alterações"). */
  submitLabel?: string;
  children: (contractor: ContractorItem) => ReactNode;
}

/**
 * Lê a empresa INTEIRA só quando o diálogo abre: a linha da lista não traz documento, e-mail nem
 * endereço, e um formulário montado com ela apagaria esses campos ao salvar.
 */
export function ContractorDetail({ id, title, companyName, onClose, submitLabel, children }: ContractorDetailProps) {
  const detail = useAdminContractor(id);
  // Só sem dado: numa releitura (depois de salvar) o que está na tela continua.
  if (detail.data) return <>{children(detail.data)}</>;

  const gone = detail.isError && apiErrorOf(detail.error).code === "CONTRACTOR_NOT_FOUND";
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{companyName}</DialogDescription>
      </DialogHeader>
      {detail.isError && !detail.isFetching ? (
        <div role="alert" className="space-y-2 text-sm text-[#1d1d1b]">
          <p>{gone ? "Esta empresa não existe mais." : "Não conseguimos carregar os dados da empresa."}</p>
          {!gone && (
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => void detail.refetch()}>
              Tentar de novo
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3" aria-busy="true" aria-label="Carregando a empresa">
          <Skeleton className="h-9 w-full motion-reduce:animate-none" />
          <Skeleton className="h-9 w-full motion-reduce:animate-none" />
          <Skeleton className="h-9 w-full motion-reduce:animate-none" />
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Fechar
        </Button>
        {submitLabel && (
          <Button type="button" disabled>
            {submitLabel}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
