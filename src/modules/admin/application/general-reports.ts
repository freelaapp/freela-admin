import type { AdminMetrics, ContractorItem } from "../infrastructure/admin-api";
import type { FreelancersReport } from "../infrastructure/admin-lists-api";

export type GeneralReportKey = "overview" | "freelancers" | "empresas" | "cidades" | "cargos" | "cancelamentos";

/** Conteúdo de um relatório geral. A tela e o PDF leem daqui, para mostrarem sempre a mesma coisa. */
export interface GeneralReport {
  heading: string;
  cards?: { label: string; value: string; note?: string }[];
  /** `widths` em mm, para o PDF (soma = 182). `right` = coluna alinhada à direita. */
  table?: { head: string[]; rows: string[][]; widths: number[]; right: boolean[] };
  /** De onde vêm os números e o que entra neles; aparece embaixo, na tela e no PDF. */
  notes?: string[];
}

interface Sources {
  metrics?: AdminMetrics;
  /** Relatório contado no banco, sobre a base inteira. */
  freelancers?: FreelancersReport;
  contractors?: ContractorItem[];
  /** Nome do cargo no catálogo, a partir do código. */
  serviceName?: (slug: string) => string;
}

const NA = "N/A";
const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;

const WHOLE_BASE = "Estes números agora contam a base inteira. Antes contavam só os 500 cadastros mais novos.";
const count = (n: number) => n.toLocaleString("pt-BR");

/** "14h32", no horário de Brasília. */
const hourOf = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })
    .format(new Date(iso))
    .replace(":", "h");

/** A API manda a cidade padronizada e a empresa tem o texto como foi escrito: junta sem acento nem caixa. */
const cityKey = (city: string) =>
  city.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const activeSource = (computedAt: string, total: number) =>
  `Conta quem está ativo na conta e no perfil. Fonte: cadastro de freelancers, contado às ${hourOf(computedAt)}. Ao todo: ${count(total)} freelancers.`;

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/** `null` enquanto os dados do relatório não chegaram. */
export function buildGeneralReport(
  key: string | null,
  { metrics, freelancers, contractors, serviceName = (slug) => slug }: Sources,
): GeneralReport | null {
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
      return freelancers?.by === "top"
        ? {
            heading: "Freelancers mais ativos (top 50 por serviços concluídos)",
            table: {
              head: ["Freelancer", "Cidade", "Trabalhos", "Nota"],
              widths: [82, 60, 20, 20],
              right: [false, false, true, true],
              rows: freelancers.rows.map((r) => [
                r.name || "Sem nome",
                r.city || NA,
                count(r.completedJobs),
                r.averageRating == null ? NA : r.averageRating.toFixed(1).replace(".", ","),
              ]),
            },
            notes: [
              WHOLE_BASE,
              `Conta serviços feitos na base inteira, não só os cadastros novos. Fonte: candidaturas aceitas com serviço feito (só Bares & Restaurantes), contado às ${hourOf(freelancers.computedAt)}.`,
            ],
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
      if (freelancers?.by !== "city" || !contractors) return null;
      const cities = new Map<string, { name: string; freelancers: number; companies: number }>();
      const at = (city: string | null) => {
        const name = city?.trim() || NA;
        const found = cities.get(cityKey(name));
        if (found) return found;
        const created = { name, freelancers: 0, companies: 0 };
        cities.set(cityKey(name), created);
        return created;
      };
      // Primeiro a API: o nome padronizado é o que fica na linha.
      for (const row of freelancers.rows) at(row.city).freelancers += row.count;
      for (const company of contractors) at(company.city).companies += 1;
      return {
        heading: "Distribuição por Cidade",
        table: {
          head: ["Cidade", "Freelancers", "Empresas"],
          widths: [122, 30, 30],
          right: [false, true, true],
          rows: [...cities.values()].map((c) => [c.name, count(c.freelancers), count(c.companies)]),
        },
        notes: [
          WHOLE_BASE,
          activeSource(freelancers.computedAt, freelancers.total),
          "Empresas: todas as da lista de Empresas (só Bares & Restaurantes).",
        ],
      };
    }
    case "cargos":
      return freelancers?.by === "service"
        ? {
            heading: "Freelancers por cargo (oferta, só Bares & Restaurantes)",
            table: {
              head: ["Cargo", "Freelancers"],
              widths: [152, 30],
              right: [false, true],
              rows: freelancers.rows.map((r) => [serviceName(r.service), count(r.count)]),
            },
            notes: [
              WHOLE_BASE,
              activeSource(freelancers.computedAt, freelancers.total),
              "Quem tem dois cargos conta nas duas linhas: a soma das linhas passa do total de freelancers.",
            ],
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
