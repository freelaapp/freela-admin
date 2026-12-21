"use client";

import Link from "next/link";
import { BadgeCheck, ExternalLink, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VacancyClockNote } from "@/lib/vacancy-clock-context";
import { formatPhoneBr } from "@/lib/utils";
import { useAuth } from "@/modules/auth/application/use-auth";
import type {
  PublishedCompany,
  SupportRequestCompany,
  SupportRequester,
} from "@/modules/admin/infrastructure/support-requests-api";
import { waLink } from "@/modules/admin/application/engagement-format";
import {
  useCompanyPublishedVacancies,
  useUserRecentVacancies,
} from "@/modules/admin/application/use-support-requests";
import {
  accountStatusLabel,
  companyBlockView,
  isPublishedVacanciesUnavailable,
  publishedByRequester,
  publishedVacancySituation,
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
 *
 * Pedido de empresa (fatia 3, com o bloco `company`): depois da pessoa vem o bloco "Empresa" e, no
 * lugar das vagas recentes (candidaturas), as "Vagas publicadas" pela empresa. Sem `company`
 * (freelancer ou API de antes), o painel fica como era.
 */
export function RequesterPanel({
  requester,
  requesterRole,
  company = null,
}: {
  requester: SupportRequester;
  requesterRole: string;
  company?: SupportRequestCompany | null;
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

      {company ? (
        <CompanyPanels company={company} requesterUserId={requester.userId} />
      ) : (
        <RecentVacancies userId={requester.userId} />
      )}
    </aside>
  );
}

/** O bloco "Empresa" e as "Vagas publicadas", de uma leitura só da rota das vagas publicadas. */
function CompanyPanels({
  company,
  requesterUserId,
}: {
  company: SupportRequestCompany;
  requesterUserId: string;
}) {
  const published = useCompanyPublishedVacancies(company.contractorUserId, true);
  return (
    <>
      <CompanyBlock company={company} published={published.data?.company ?? null} />
      <PublishedVacancies query={published} requesterUserId={requesterUserId} />
    </>
  );
}

function CompanyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[#737373]">{label}</dt>
      <dd className="break-words text-sm text-[#1d1d1b]">{children}</dd>
    </div>
  );
}

/**
 * Por quem a pessoa agia ao abrir o pedido. O que vem do pedido aparece na hora; razão social,
 * contato e cidade aparecem quando a rota das vagas publicadas responde (se ela falhar, o bloco
 * fica com o que veio do pedido).
 */
function CompanyBlock({
  company,
  published,
}: {
  company: SupportRequestCompany;
  published: PublishedCompany | null;
}) {
  const view = companyBlockView(company, published);
  const whatsapp = waLink(view.contactPhone);

  return (
    <section aria-label="Empresa" className={CARD}>
      <h2 className={CARD_TITLE}>Empresa</h2>
      <p className="mt-2 break-words text-sm font-semibold text-[#1d1d1b]">{view.name}</p>

      <dl className="mt-2 grid gap-1.5">
        {view.cnpj && <CompanyRow label="CNPJ">{view.cnpj}</CompanyRow>}
        {view.corporateReason && (
          <CompanyRow label="Razão social">{view.corporateReason}</CompanyRow>
        )}
        {view.network && <CompanyRow label="Rede">{view.network}</CompanyRow>}
        {view.situation && <CompanyRow label="Situação">{view.situation}</CompanyRow>}
        {view.capacity && <CompanyRow label="Abriu como">{view.capacity}</CompanyRow>}
        {view.place && <CompanyRow label="Cidade">{view.place}</CompanyRow>}
        {(view.contactName || view.contactPhone || view.contactEmail) && (
          <CompanyRow label="Contato da empresa">
            <span className="grid gap-0.5">
              {view.contactName && <span>{view.contactName}</span>}
              {view.contactPhone && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a
                    href={`tel:${view.contactPhone.replace(/[^\d+]/g, "")}`}
                    className="hover:underline"
                  >
                    {formatPhoneBr(view.contactPhone)}
                  </a>
                  {whatsapp && (
                    <a
                      href={whatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="WhatsApp da empresa"
                      className={`inline-flex items-center gap-1 ${LINK}`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      WhatsApp
                    </a>
                  )}
                </span>
              )}
              {view.contactEmail && (
                <a href={`mailto:${view.contactEmail}`} className="break-all hover:underline">
                  {view.contactEmail}
                </a>
              )}
            </span>
          </CompanyRow>
        )}
      </dl>
    </section>
  );
}

function PublishedVacancies({
  query,
  requesterUserId,
}: {
  query: ReturnType<typeof useCompanyPublishedVacancies>;
  requesterUserId: string;
}) {
  const items = query.data?.items;
  const unavailable = query.isError && isPublishedVacanciesUnavailable(query.error);

  return (
    <section aria-label="Vagas publicadas" className={CARD}>
      <h2 className={CARD_TITLE}>Vagas publicadas</h2>

      {query.isLoading && (
        <div className="mt-2 grid gap-2" aria-busy="true" aria-label="Carregando as vagas">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {query.isError && (
        <div role="alert" className="mt-2 text-sm text-[#737373]">
          {unavailable ? (
            <p>As vagas publicadas ainda não aparecem aqui. A conversa continua funcionando.</p>
          ) : (
            <>
              <p>Não foi possível carregar as vagas desta empresa. A conversa continua funcionando.</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => query.refetch()}
                disabled={query.isFetching}
              >
                Tentar de novo
              </Button>
            </>
          )}
        </div>
      )}

      {items && items.length === 0 && (
        <p className="mt-2 text-sm text-[#737373]">Esta empresa ainda não publicou vagas.</p>
      )}

      {items && items.length > 0 && (
        <ul className="mt-2 grid gap-2">
          {items.map((vacancy) => (
            <li key={vacancy.vacancyId} className="rounded-md bg-[#f7f7f7] p-2">
              <p className="break-words text-sm font-semibold text-[#1d1d1b]">
                {vacancy.title || "Vaga sem título"}
              </p>
              <p className="text-xs tabular-nums text-[#1d1d1b]">
                {recentVacancyWhen(vacancy)}{" "}
                <VacancyClockNote tzShiftMinutes={vacancy.tzShiftMinutes} />
              </p>
              <p className="text-xs text-[#737373]">{publishedVacancySituation(vacancy)}</p>
              {publishedByRequester(vacancy, requesterUserId) && (
                <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#1d1d1b]">
                  <BadgeCheck className="h-3 w-3 text-[#c97b0e]" aria-hidden="true" />
                  Publicada por esta pessoa
                </p>
              )}
              <div>
                <Link
                  href={recentVacancyHref(vacancy.vacancyId)}
                  aria-label={`Abrir a vaga ${vacancy.title}`.trim()}
                  className={`mt-1 inline-flex min-h-8 items-center gap-1 text-xs ${LINK}`}
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Abrir a vaga
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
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
