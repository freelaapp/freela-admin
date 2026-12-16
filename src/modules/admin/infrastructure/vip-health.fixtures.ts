import type { GroupSummary, VipOverview } from "./vip-health-api";

/** Exemplo do contrato (04-vip-api-contrato.md), usado nos testes. */
export const sampleGroup = (over: Partial<GroupSummary> = {}): GroupSummary => ({
  groupId: "g1",
  contractorUserId: "u1",
  groupName: "VIP Spoleto",
  status: "ACTIVE",
  lastError: null,
  stores: [
    { contractorUserId: "u1", name: "Spoleto A", city: "Campinas" },
    { contractorUserId: "u2", name: "Spoleto B", city: "Campinas" },
  ],
  members: { inGroup: 0, invited: 0, left: 0, removePending: 0, removed: 0 },
  target: 30,
  belowTarget: 30,
  candidatesNow: 37,
  wave: { size: 20, dailyCap: 20, sentToday: 0 },
  vacancies30d: { value: 18, how: "Vagas publicadas pelas lojas do grupo nos últimos 30 dias, sem as canceladas.", source: "vagas das lojas" },
  vipFill30d: {
    value: 0,
    numerator: 0,
    denominator: 18,
    how: "vagas com um membro VIP que iniciou o serviço ÷ vagas das lojas nos últimos 30 dias",
    source: "vagas e presenças das lojas do grupo",
  },
  wa: { groupExists: true, botInGroup: true, botIsAdmin: true, defaultPhonesMissing: 0, lastSyncAt: "2026-12-07T17:10:00.000Z", inviteLink: null },
  roles: ["Garçom", "Cumim"],
  rolesSource: "VACANCIES_90D",
  nextAction: { code: "CALL_NEAREST", label: "Chamar os mais próximos (20)", also: [] },
  ...over,
});

export const sampleOverview = (over: Partial<VipOverview> = {}): VipOverview => ({
  whatsapp: { connected: true, checkedAt: "2026-12-07T19:02:00.000Z", panelUrl: "https://painel.z-api.io", error: null },
  autoCallEnabled: false,
  syncEnabled: true,
  vipWindow: { minutes: 0, description: "A vaga sai ao mesmo tempo no grupo VIP e nos grupos da cidade." },
  premiumStoresWithoutGroup: [],
  groups: [sampleGroup()],
  ...over,
});

export const sampleDetailBody = () => ({
  ...sampleGroup(),
  members: [
    {
      providerGlobalId: "p1", name: "Ana Souza", phoneMasked: "(11) 9****-1234", state: "IN_GROUP", source: "CALL_NEAREST",
      distanceKm: 1.2, nearestStoreName: "Spoleto B", rating: 4.9, completedServices: 23,
      lastServiceAt: "2026-12-04T15:00:00.000Z", invitedAt: "2026-12-01T12:00:00.000Z", joinedAt: "2026-12-01T13:00:00.000Z", lastError: null,
    },
  ],
  config: { radiusKm: 10, roles: ["Garçom", "Cumim"], minRating: 4.5, minCompletedServices: 1, target: 30, dailyCap: 20 },
  history: [{ at: "2026-12-07T17:10:00.000Z", action: "CALL_NEAREST", adminEmailMasked: "r***@freela.app", note: "18 pelo app e WhatsApp, 2 só pelo app" }],
});
