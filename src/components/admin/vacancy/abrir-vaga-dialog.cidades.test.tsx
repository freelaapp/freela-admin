import "@testing-library/jest-dom";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { AbrirVagaDialog } from "./abrir-vaga-dialog";

vi.mock("@/modules/admin/application/use-admin-catalog", () => ({
  useCatalogCategories: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock("@/modules/admin/application/use-admin-create-vacancy", () => ({
  useAdminCreateVacancy: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAdminCreateCasaVacancy: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

afterEach(cleanup);

describe("Abrir vaga: aviso da lista de cidades", () => {
  it("aparece dentro do diálogo, junto do campo Cidade", () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent>
          <AbrirVagaDialog
            module="bars-restaurants"
            contractorUserId="u1"
            companyName="Bar Exemplo"
            contractorCity="Jundiaí"
            cityOptions={[]}
            citiesNotice={<p role="status">Carregando a lista de cidades…</p>}
            onClose={() => {}}
          />
        </DialogContent>
      </Dialog>,
    );
    const field = screen.getByLabelText("Cidade").closest("div.space-y-1\\.5") as HTMLElement;
    expect(field).toContainElement(screen.getByRole("status"));
  });
});
