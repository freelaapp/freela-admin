import { buildCsvBlob } from "@/lib/csv";
import { formatInstantDate } from "@/lib/date.utils";
import { formatSignupOrigin } from "@/modules/admin/application/signup-origin-presentation";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import { formatCompanyPhone } from "./phone-display";

const HEADER = [
  "Empresa",
  "Responsável",
  "E-mail (login)",
  "Contato do responsável",
  "Telefone da conta",
  "Cidade",
  "UF",
  "Segmento",
  "CNPJ",
  "CPF",
  "Origem do cadastro",
  "Jobs concluídos",
  "Ticket médio (R$)",
  "Avaliação",
  "Status",
  "Data de cadastro",
];

/** CSV para Excel pt-BR, com as 16 colunas de sempre. Números com vírgula decimal. */
export function contractorsCsv(contractors: ContractorItem[]): { blob: Blob; filename: string } {
  const rows = contractors.map((c) => [
    c.companyName || c.contactName || "Sem nome",
    c.contactName,
    c.registrationEmail ?? "",
    formatCompanyPhone(c.contactPhone, ""),
    formatCompanyPhone(c.accountPhone, ""),
    c.city ?? "",
    c.uf ?? "",
    c.segment ?? "",
    c.cnpj ?? "",
    c.cpf ?? "",
    formatSignupOrigin(c),
    c.jobs,
    c.ticketMedio != null ? (c.ticketMedio / 100).toFixed(2).replace(".", ",") : "",
    c.avaliacao != null ? c.avaliacao.toFixed(1).replace(".", ",") : "",
    c.isActive ? "Ativo" : "Inativo",
    c.createdAt ? formatInstantDate(c.createdAt) : "",
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return { blob: buildCsvBlob(HEADER, rows), filename: `empresas-${today}.csv` };
}
