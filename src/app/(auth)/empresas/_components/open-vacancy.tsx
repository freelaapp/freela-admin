"use client";

import { useMemo } from "react";

import { AbrirVagaDialog } from "@/components/admin/vacancy/abrir-vaga-dialog";
import { Button } from "@/components/ui/button";
import { useCitiesCatalog } from "@/modules/admin/application/use-cities-catalog";

interface OpenVacancyProps {
  contractorUserId: string;
  companyName: string;
  city: string | null;
  uf: string | null;
  onClose: () => void;
}

/**
 * "Abrir vaga" com as cidades do catálogo, e não mais das empresas da lista (que agora vem em
 * páginas). A vaga guarda só o NOME da cidade, então vão as do estado da empresa; sem estado
 * reconhecido, todas.
 */
export function OpenVacancy({ contractorUserId, companyName, city, uf, onClose }: OpenVacancyProps) {
  const catalog = useCitiesCatalog();
  const cities = useMemo(() => {
    const all = catalog.data ?? [];
    const state = uf?.trim().toUpperCase();
    const local = all.filter((entry) => entry.uf === state);
    return (local.length ? local : all).map((entry) => entry.name);
  }, [catalog.data, uf]);

  return (
    <>
      {catalog.isError && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p role="alert" className="text-sm text-red-700">
            Não conseguimos carregar a lista de cidades. Dá para publicar na cidade do cadastro.
          </p>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => void catalog.refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      <AbrirVagaDialog
        module="bars-restaurants"
        contractorUserId={contractorUserId}
        companyName={companyName}
        contractorCity={city}
        cityOptions={cities}
        onClose={onClose}
      />
    </>
  );
}
