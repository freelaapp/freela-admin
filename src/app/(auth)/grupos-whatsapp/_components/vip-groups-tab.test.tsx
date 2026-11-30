import "@testing-library/jest-dom";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { VipStoreSummary } from "@/modules/admin/infrastructure/vip-groups-api";
import { VipGroupsTab } from "./vip-groups-tab";

vi.mock("@/modules/admin/application/use-freela-vip", () => ({ useVipRole: () => ({ canView: true }) }));

const LOJAS = [
  { contractorUserId: "j", storeName: "Coco Bambu Jundiaí" },
  { contractorUserId: "c", storeName: "Coco Bambu Campinas" },
  { contractorUserId: "v", storeName: "Coco Bambu Valinhos" },
];
const row = (id: string, name: string, extra: Partial<VipStoreSummary> = {}) =>
  ({
    contractorUserId: id,
    storeName: name,
    groupId: "g1",
    groupStores: LOJAS,
    status: "ACTIVE",
    groupJid: "j@g.us",
    groupName: "VIP Coco Bambu",
    lastError: null,
    activeMembers: 30,
    pendingAdd: 0,
    pendingRemove: 0,
    botInGroup: true,
    ...extra,
  }) as VipStoreSummary;

describe("VipGroupsTab", () => {
  it("achado 6: grupo de 3 lojas conta 1 grupo e aparece uma vez (não 3 grupos e 90 VIPs)", () => {
    render(
      <VipGroupsTab
        stores={[row("j", "Coco Bambu Jundiaí"), row("c", "Coco Bambu Campinas"), row("v", "Coco Bambu Valinhos")]}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText("1 grupo")).toBeInTheDocument();
    const tabela = screen.getByRole("table");
    expect(within(tabela).getAllByRole("row")).toHaveLength(2); // cabeçalho + 1 grupo
    expect(within(tabela).getByText("Coco Bambu Jundiaí, Coco Bambu Campinas, Coco Bambu Valinhos")).toBeInTheDocument();
    expect(within(tabela).getByRole("link", { name: /Gerenciar/ })).toHaveAttribute("href", "/freela-vip/grupos/j");
  });
});
