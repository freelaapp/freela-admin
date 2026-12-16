import type { AdminMetrics, ContractorItem, ProviderItem } from "../infrastructure/admin-api";

export type GeneralReportKey = "overview" | "freelancers" | "empresas" | "cidades" | "cargos" | "cancelamentos";

/** Conteúdo de um relatório geral. A tela e o PDF leem daqui, para mostrarem sempre a mesma coisa. */
export interface GeneralReport {
  heading: string;
  cards?: { label: string; value: string; note?: string }[];
  /** `widths` em mm, para o PDF (soma = 182). `right` = coluna alinhada à direita. */
  table?: { head: string[]; rows: string[][]; widths: number[]; right: boolean[] };
}

interface Sources {
  metrics?: AdminMetrics;
  providers?: ProviderItem[];
  contractors?: ContractorItem[];
}

const NA = "N/A";
const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** `null` enquanto os dados do relatório não chegaram. */
export function buildGeneralReport(key: string | null, { metrics, providers, contractors }: Sources): GeneralReport | null {
  switch (key as GeneralReportKey) {
    case "overview":
      return metrics
        ? {
            heading: "Métricas Gerais",
            cards: [
              { label: "Total Freelancers (global)", value: String(metrics.totalFreelancers) },
              { label: "Total Empresas (global)", value: String(metrics.totalCompanies) },
              { label: "Vagas Abertas (só Bares & Restaurantes)", value: String(metrics.openVacancies) },
              { label: "Jobs Concluídos (só Bares & Restaurantes)", value: String(metrics.completedJobs) },
              { label: "Total Usuários (global)", value: String(metrics.totalUsers) },
              { label: "Faturamento bruto (global, acumulado)", value: brl(metrics.totalRevenue) },
            ],
          }
        : null;
    case "freelancers":
      return providers
        ? {
            heading: "Freelancers mais ativos (top 50 por jobs concluídos)",
            table: {
              head: ["Freelancer", "Cargo", "Cidade", "Trabalhos", "Score"],
              widths: [60, 44, 40, 20, 18],
              right: [false, false, false, true, true],
              rows: [...providers]
                .sort((a, b) => b.trabalhos - a.trabalhos)
                .slice(0, 50)
                .map((p) => [p.name || "Sem nome", p.jobTitle || NA, p.city || NA, String(p.trabalhos), String(p.score)]),
            },
          }
        : null;
    case "empresas":
      return contractors
        ? {
            heading: "Empresas que mais contratam (por jobs concluídos)",
            table: {
              head: ["Empresa", "Cidade", "Jobs", "Ticket Médio"],
              widths: [88, 48, 18, 28],
              right: [false, false, true, true],
              rows: [...contractors]
                .sort((a, b) => b.jobs - a.jobs)
                .map((c) => [
                  c.companyName || c.contactName || NA,
                  c.city || NA,
                  String(c.jobs),
                  c.ticketMedio ? brl(c.ticketMedio) : NA,
                ]),
            },
          }
        : null;
    case "cidades": {
      if (!providers || !contractors) return null;
      const freelancers = countBy(providers, (p) => p.city || NA);
      const companies = countBy(contractors, (c) => c.city || NA);
      return {
        heading: "Distribuição por Cidade",
        table: {
          head: ["Cidade", "Freelancers", "Empresas"],
          widths: [122, 30, 30],
          right: [false, true, true],
          rows: [...new Set([...freelancers.keys(), ...companies.keys()])].map((city) => [
            city,
            String(freelancers.get(city) ?? 0),
            String(companies.get(city) ?? 0),
          ]),
        },
      };
    }
    case "cargos":
      return providers
        ? {
            heading: "Freelancers por cargo (oferta, só Bares & Restaurantes)",
            table: {
              head: ["Cargo", "Quantidade"],
              widths: [152, 30],
              right: [false, true],
              rows: [...countBy(providers, (p) => p.jobTitle || NA)].map(([cargo, count]) => [cargo, String(count)]),
            },
          }
        : null;
    case "cancelamentos": {
      if (!metrics) return null;
      const total = metrics.openVacancies + metrics.closedVacancies + metrics.cancelledVacancies;
      return {
        heading: "Cancelamentos",
        cards: [
          { label: "Vagas Canceladas", value: String(metrics.cancelledVacancies) },
          { label: "Jobs Cancelados", value: String(metrics.cancelledJobs) },
          {
            label: "Taxa de cancelamento de vagas",
            value: total > 0 ? `${((metrics.cancelledVacancies / total) * 100).toFixed(1)}%` : NA,
            note: "canceladas ÷ (abertas + fechadas + canceladas)",
          },
        ],
      };
    }
    default:
      return null;
  }
}
