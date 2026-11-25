import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/** Risco trabalhista F4 (A4): o link "Ficha" em "Ações da vaga", só com RECORDS. */

const access = vi.hoisted(() => ({ records: false }));
vi.mock("@/modules/admin/application/use-records-access", () => ({ useRecordsAccess: () => access.records }));
vi.mock("@/modules/admin/application/use-support-cases", () => ({
  useSupportCase: () => ({ data: { people: [] }, isLoading: false }),
}));
vi.mock("@/components/admin/vacancy/compatible-invite-section", () => ({ CompatibleInviteSection: () => null }));
vi.mock("@/components/admin/vacancy/vacancy-reserves-section", () => ({ VacancyReservesSection: () => null }));

import { CaseToolsDialog } from "../_components/case-tools-dialog";

const item = {
  id: "case-1",
  vacancyId: "vac-1",
  vacancy: {
    title: "Garçom",
    companyName: "Bar do Zé",
    neighborhood: null,
    city: null,
    dayLabel: "dom 29/11",
    startLabel: "18h",
    endLabel: "23h",
  },
  contractor: { contactName: null, phone: null },
} as unknown as SupportCaseItem;

describe("Ações da vaga — link Ficha (A4)", () => {
  beforeEach(() => {
    access.records = false;
  });

  it("sem RECORDS: sem o link", () => {
    render(<CaseToolsDialog item={item} onClose={() => {}} />);
    expect(screen.queryByRole("link", { name: "Ficha" })).not.toBeInTheDocument();
  });

  it("com RECORDS: o link 'Ficha' leva à ficha da vaga", () => {
    access.records = true;
    render(<CaseToolsDialog item={item} onClose={() => {}} />);
    expect(screen.getByRole("link", { name: "Ficha" })).toHaveAttribute("href", "/ficha/vac-1");
  });
});
