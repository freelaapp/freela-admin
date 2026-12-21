"use client";

import Link from "next/link";
import { ExternalLink, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VacancyClockNote } from "@/lib/vacancy-clock-context";
import { formatPhoneBr } from "@/lib/utils";
import { useAuth } from "@/modules/auth/application/use-auth";
import type { SupportRequester } from "@/modules/admin/infrastructure/support-requests-api";
import { waLink } from "@/modules/admin/application/engagement-format";
import { useUserRecentVacancies } from "@/modules/admin/application/use-support-requests";
import {
  accountStatusLabel,
  recentVacancyHref,
  recentVacancySituation,
  recentVacancyWhen,
  registeredLabel,
  requesterNameLabel,
  requesterPlaceLabel,
  requesterProfileHref,
  requesterRoleLabel,
} from "@/modules/admin/application/support-requests-presentation";

const CARD = "rounded-lg border border-[#e5e5e5] bg-white p-3";
const CARD_TITLE = "text-xs font-semibold uppercase tracking-wide text-[#737373]";
const ROW = "flex items-start gap-2 text-sm text-[#1d1d1b]";
const ROW_ICON = "mt-0.5 h-4 w-4 shrink-0 text-[#737373]";
const LINK = "font-semibold text-[#c97b0e] hover:underline";

/**
 * Ao lado da conversa (abaixo dela no celular): quem é a pessoa, com os dados do cadastro de agora,
 * e as vagas mais recentes dela. As vagas são uma leitura à parte: se falharem, o aviso fica só
 * neste bloco e a conversa segue funcionando.
 */
export function RequesterPanel({
  requester,
  requesterRole,
}: {
  requester: SupportRequester;
  requesterRole: string;
}) {
  const { hasPermission } = useAuth();
  const whatsapp = waLink(requester.phone);
  const place = requesterPlaceLabel(requester);
  const account = accountStatusLabel(requester);
  const registered = registeredLabel(requester.registeredAt);
  // O cadastro abre em Usuários, que tem permissão própria: sem ela o link só levaria de volta ao início.
  const profileHref = hasPermission("USERS") ? requesterProfileHref(requester) : null;

  return (
    <aside aria-label="Dados da pessoa" className="grid min-w-0 gap-3">
      <section aria-label="Quem é" className={CARD}>
        <h2 className={CARD_TITLE}>Quem é</h2>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-[#1d1d1b]">
          <span className="break-words">{requesterNameLabel(requester.name)}</span>
          <span className="rounded bg-[#f7f7f7] px-2 py-0.5 text-xs font-semibold text-[#525252]">
            {requesterRoleLabel(requesterRole)}
          </span>
        </p>

        <ul className="mt-2 grid gap-1.5">
          <li className={ROW}>
            <Phone className={ROW_ICON} aria-hidden="true" />
            {requester.phone ? (
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <a href={`tel:${requester.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
                  {formatPhoneBr(requester.phone)}
                </a>
                {whatsapp && (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 ${LINK}`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    WhatsApp
                  </a>
                )}
              </span>
            ) : (
              <span className="text-[#737373]">Sem telefone no cadastro</span>
            )}
          </li>
          <li className={ROW}>
            <Mail className={ROW_ICON} aria-hidden="true" />
            {requester.email ? (
              <a href={`mailto:${requester.email}`} className="min-w-0 break-all hover:underline">
                {requester.email}
              </a>
            ) : (
              <span className="text-[#737373]">Sem e-mail no cadastro</span>
            )}
          </li>
          <li className={ROW}>
            <MapPin className={ROW_ICON} aria-hidden="true" />
            {place ? (
              <span className="min-w-0 break-words">{place}</span>
            ) : (
              <span className="text-[#737373]">Sem cidade no cadastro</span>
            )}
          </li>
        </ul>

        {(account || registered) && (
          <p className="mt-2 text-xs text-[#737373]">
            {[account, registered].filter(Boolean).join(" · ")}
          </p>
        )}

        {profileHref && (
          <Link href={profileHref} className={`mt-2 inline-flex min-h-9 items-center gap-1 text-sm ${LINK}`}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir o cadastro
          </Link>
        )}
      </section>

      <RecentVacancies userId={requester.userId} />
    </aside>
  );
}

function RecentVacancies({ userId }: { userId: string }) {
  const vacancies = useUserRecentVacancies(userId, true);

  return (
    <section aria-label="Vagas recentes" className={CARD}>
      <h2 className={CARD_TITLE}>Vagas recentes</h2>

      {vacancies.isLoading && (
        <div className="mt-2 grid gap-2" aria-busy="true" aria-label="Carregando as vagas">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {vacancies.isError && (
        <div role="alert" className="mt-2 text-sm text-[#737373]">
          <p>Não foi possível carregar as vagas desta pessoa. A conversa continua funcionando.</p>
          <Button
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={() => vacancies.refetch()}
            disabled={vacancies.isFetching}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      {vacancies.data && vacancies.data.length === 0 && (
        <p className="mt-2 text-sm text-[#737373]">Esta pessoa ainda não se candidatou a vagas.</p>
      )}

      {vacancies.data && vacancies.data.length > 0 && (
        <ul className="mt-2 grid gap-2">
          {vacancies.data.map((vacancy) => (
            <li key={vacancy.candidacyId} className="rounded-md bg-[#f7f7f7] p-2">
              <p className="break-words text-sm font-semibold text-[#1d1d1b]">
                {[vacancy.title, vacancy.companyName].filter(Boolean).join(" · ")}
              </p>
              <p className="text-xs tabular-nums text-[#1d1d1b]">
                {recentVacancyWhen(vacancy)}{" "}
                <VacancyClockNote tzShiftMinutes={vacancy.tzShiftMinutes} />
              </p>
              <p className="text-xs text-[#737373]">{recentVacancySituation(vacancy)}</p>
              <Link
                href={recentVacancyHref(vacancy.vacancyId)}
                aria-label={`Abrir a vaga ${vacancy.title}`.trim()}
                className={`mt-1 inline-flex min-h-8 items-center gap-1 text-xs ${LINK}`}
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                Abrir a vaga
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
