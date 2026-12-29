import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import type { ContractorRow } from "@/modules/admin/infrastructure/admin-lists-api";

/** A linha que a API da lista manda para este item: sem documento, e-mail nem endereço. */
export function rowOfItem(c: ContractorItem): ContractorRow {
  return {
    id: c.id,
    userId: c.userId,
    companyName: c.companyName,
    contactName: c.contactName,
    contactPhone: c.contactPhone,
    accountPhone: c.accountPhone ?? null,
    city: c.city,
    uf: c.uf,
    segment: c.segment,
    isActive: c.isActive,
    createdAt: c.createdAt,
    jobs: c.jobs,
    ticketMedio: c.ticketMedio,
    avaliacao: c.avaliacao,
    referredByConsultant: c.referredByConsultant ?? null,
    referredByPartnership: c.referredByPartnership ?? null,
    signupOrigin: c.signupOrigin ?? null,
    billingMode: c.billingMode ?? "PREPAID",
    billingModeLabel: c.billingModeLabel ?? "Pré-pago",
    billingModeSince: c.billingModeSince ?? null,
    billingStanding: c.billingStanding ?? null,
    isGrandesRedes: c.isGrandesRedes ?? false,
  };
}
