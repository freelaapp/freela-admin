import type { AdminPermission } from "@/modules/auth/domain/permissions";

interface ReplacedScreen {
  path: string;
  label: string;
  permission: AdminPermission;
  /** Para onde a faixa leva. */
  href: string;
  /** O nome do assunto em Casos; nulo quando a tela virou mais de um. */
  subject: string | null;
}

/**
 * As telas que viraram a aba Casos. Saem do menu quando "Casos" aparece, mas as rotas continuam
 * vivas. A mais longa vem primeiro: Solicitações fica dentro do endereço da Fila.
 */
export const REPLACED_SCREENS: readonly ReplacedScreen[] = [
  {
    path: "/fila-do-suporte/solicitacoes",
    label: "Solicitações",
    permission: "JOBS",
    href: "/casos?assunto=conversas",
    subject: "Conversas",
  },
  {
    path: "/fila-do-suporte",
    label: "Fila do suporte",
    permission: "JOBS",
    href: "/casos",
    subject: null,
  },
  {
    path: "/ocorrencias",
    label: "Ocorrências",
    permission: "FREELANCERS",
    href: "/casos?assunto=punicao",
    subject: "Punição",
  },
  {
    path: "/suspensoes",
    label: "Suspensões",
    permission: "FREELANCERS",
    href: "/casos?assunto=punicao",
    subject: "Punição",
  },
  {
    path: "/contestacoes",
    label: "Contestações",
    permission: "JOBS",
    href: "/casos?assunto=presenca",
    subject: "Presença",
  },
];

/** A tela antiga deste endereço (ou de dentro dela), se for uma das cinco. */
export const replacedScreenOf = (pathname: string): ReplacedScreen | null =>
  REPLACED_SCREENS.find(({ path }) => pathname === path || pathname.startsWith(`${path}/`)) ?? null;
