"use client";

import { useMemo } from "react";

import { AbrirVagaDialog } from "@/components/admin/vacancy/abrir-vaga-dialog";
import { Button } from "@/components/ui/button";
import { useCitiesCatalog } from "@/modules/admin/application/use-cities-catalog";

interface OpenVacancyProps {
  contractorUserId: string;
  companyName: string;
  city: string | null;
  onClose: () => void;
}

/**
 * "Abrir vaga" com as cidades do catálogo inteiro, e não mais das empresas da lista (que agora vem
 * em páginas). Sem recorte por estado: dá para publicar em cidade de outro estado, como antes.
 */
export function OpenVacancy({ contractorUserId, companyName, city, onClose }: OpenVacancyProps) {
  const catalog = useCitiesCatalog();
  const cities = useMemo(() => (catalog.data ?? []).map((entry) => entry.name), [catalog.data]);

  const notice = catalog.isError ? (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
      <p role="alert" className="text-sm text-red-700">
        Não conseguimos carregar a lista de cidades. Dá para publicar na cidade do cadastro.
      </p>
      <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => void catalog.refetch()}>
        Tentar de novo
      </Button>
    </div>
  ) : catalog.isLoading ? (
    <p role="status" className="text-xs text-[#525252]">
      Carregando a lista de cidades…
    </p>
  ) : null;

  return (
    <AbrirVagaDialog
      module="bars-restaurants"
      contractorUserId={contractorUserId}
      companyName={companyName}
      contractorCity={city}
      cityOptions={cities}
      citiesNotice={notice}
      onClose={onClose}
    />
  );
}
