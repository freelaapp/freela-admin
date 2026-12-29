"use client";

import { useState } from "react";
import { Star } from "lucide-react";

import { AuthorAvatar, AuthorProfileDialog, type AuthorProfile } from "@/components/shared/author-profile-dialog";
import { type Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInstantDate } from "@/lib/date.utils";
import {
  FEEDBACK_RATING_FILTER,
  useFeedbackCounters,
  useFeedbackDetail,
  useFeedbacksPage,
  useRefreshFeedbackCounters,
} from "@/modules/admin/application/use-admin-feedbacks";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { FeedbackRow } from "@/modules/admin/infrastructure/admin-lists-api";
import { formatCount, type ListNoun } from "@/modules/shared/domain/server-list-texts";
import { ReceivedRatingCards } from "./rating-averages";

const NOUN: ListNoun = { one: "avaliação", many: "avaliações", gender: "f", the: "as avaliações" };
const MODULE_LABEL = "Bares e Restaurantes";
/** Acima disto o comentário não cabe em duas linhas. */
const LONG_COMMENT = 80;

type Side = "author" | "target";
type Open = { row: FeedbackRow; side: Side };

const roleName = (role: string) => (role === "PROVIDER" ? "Freelancer" : role === "CONTRACTOR" ? "Empresa" : role);
/** O papel de quem recebeu é o oposto do de quem escreveu. */
const roleOf = (row: FeedbackRow, side: Side): AuthorProfile["role"] => {
  if (row.role !== "PROVIDER" && row.role !== "CONTRACTOR") return undefined;
  if (side === "author") return row.role;
  return row.role === "PROVIDER" ? "CONTRACTOR" : "PROVIDER";
};

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`Nota ${rating} de 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          aria-hidden
          className={`h-3.5 w-3.5 ${i <= rating ? "fill-[#eca826] text-[#eca826]" : "text-[#e5e5e5]"}`}
        />
      ))}
    </span>
  );
}

function Person({ row, side, onOpen }: { row: FeedbackRow; side: Side; onOpen: (open: Open) => void }) {
  const person = row[side];
  if (!person) return <span className="text-sm text-[#525252]">—</span>;
  const name = person.name || "Sem nome";
  return (
    <button
      type="button"
      onClick={() => onOpen({ row, side })}
      aria-label={`Ver perfil de ${name}`}
      className="-mx-1.5 flex min-h-11 max-w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[#eca826]/10 md:min-h-0"
    >
      <AuthorAvatar name={name} avatarUrl={person.avatarUrl} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-[#1d1d1b]">{name}</span>
        {person.companyName && <span className="block truncate text-xs font-normal text-[#525252]">{person.companyName}</span>}
        {side === "author" && <span className="block text-xs font-normal text-[#525252]">{roleName(row.role)}</span>}
      </span>
    </button>
  );
}

/**
 * Avaliações de Bares e Restaurantes: página, filtros e busca no banco. Os diálogos moram aqui, e
 * não na linha: virar o celular troca a tabela por cartões.
 */
export function BrFeedbacks() {
  const table = useFeedbacksPage();
  const all = useFeedbackCounters();
  const shown = useFeedbackCounters({ role: table.filters.role, q: table.search.applied?.term });
  const refreshCounters = useRefreshFeedbackCounters();

  const [open, setOpen] = useState<Open | null>(null);
  const [comment, setComment] = useState<FeedbackRow | null>(null);
  const detail = useFeedbackDetail(open?.row.id ?? null);

  const countOf = (rating: string) => shown.data?.byRating.find((r) => String(r.rating) === rating)?.count;
  const filters: ServerFilter[] = [
    {
      kind: "chips",
      key: "rating",
      label: "Nota",
      allLabel: shown.data ? `Todas (${formatCount(shown.data.total)})` : "Todas",
      options: FEEDBACK_RATING_FILTER.map((value) => ({
        value,
        label: value === "1" ? "1 estrela" : `${value} estrelas`,
        count: countOf(value),
      })),
    },
    {
      kind: "chips",
      key: "role",
      label: "Quem escreveu",
      allLabel: "Todos",
      options: [
        { value: "CONTRACTOR", label: "Empresas" },
        { value: "PROVIDER", label: "Freelancers" },
      ],
    },
  ];

  const columns: Column<FeedbackRow>[] = [
    { header: "Quem escreveu", mobile: "title", accessor: (row) => <Person row={row} side="author" onOpen={setOpen} /> },
    { header: "Quem recebeu", accessor: (row) => <Person row={row} side="target" onOpen={setOpen} /> },
    { header: "Vaga", accessor: (row) => row.vacancyTitle || "—" },
    { header: "Nota", accessor: (row) => <Stars rating={row.rating} /> },
    {
      header: "Comentário",
      accessor: (row) =>
        row.comment ? (
          <span className="block md:max-w-xs">
            <span className="block whitespace-pre-wrap break-words md:line-clamp-2">{row.comment}</span>
            {row.comment.length > LONG_COMMENT && (
              <button
                type="button"
                onClick={() => setComment(row)}
                className="hidden cursor-pointer text-xs text-[#8a5300] underline md:inline"
              >
                Ver tudo
              </button>
            )}
          </span>
        ) : (
          "—"
        ),
    },
    {
      header: "Data",
      sortKey: "createdAt",
      sortLabels: { asc: "Mais antigas primeiro", desc: "Mais novas primeiro" },
      accessor: (row) => formatInstantDate(row.createdAt),
    },
  ];

  const side = open && open.row[open.side];
  const loaded = open && detail.data?.[open.side];
  const author: AuthorProfile | null =
    open && side
      ? {
          name: side.name || "Sem nome",
          role: roleOf(open.row, open.side),
          avatarUrl: side.avatarUrl,
          companyName: side.companyName,
          city: side.city,
          uf: side.uf,
          jobTitle: side.jobTitle,
          email: loaded?.email,
          phone: loaded?.phone,
        }
      : null;
  const contact = detail.data
    ? undefined
    : detail.isError && !detail.isFetching
      ? apiErrorOf(detail.error).code === "FEEDBACK_NOT_FOUND"
        ? { state: "missing" as const }
        : { state: "error" as const, onRetry: () => void detail.refetch() }
      : { state: "loading" as const };

  const countersError = all.isError
    ? "Não conseguimos carregar as médias e as contagens."
    : shown.isError
      ? all.data
        ? "Não conseguimos carregar as contagens por nota. As médias estão certas."
        : "Não conseguimos carregar as contagens por nota."
      : null;

  return (
    <>
      {all.data ? (
        <ReceivedRatingCards
          resumo={all.data.received}
          moduleLabel={MODULE_LABEL}
          origem="a base inteira, somada no banco"
        />
      ) : (
        !all.isError && (
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-28 w-full motion-reduce:animate-none" />
            <Skeleton className="h-28 w-full motion-reduce:animate-none" />
          </div>
        )
      )}
      {countersError && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
          <p role="alert" className="text-sm text-red-700">
            {countersError}
          </p>
          <Button type="button" variant="outline" onClick={refreshCounters} className="h-11 md:h-9">
            Tentar de novo
          </Button>
        </div>
      )}

      <ServerDataTable
        table={{
          ...table,
          refresh: (mode) => {
            refreshCounters();
            return table.refresh(mode);
          },
        }}
        columns={columns}
        noun={NOUN}
        caption={`Avaliações de ${MODULE_LABEL}, ${table.sort === "createdAt" ? "da mais antiga para a mais nova" : "da mais nova para a mais antiga"}`}
        search={{ placeholder: "Quem escreveu, quem recebeu ou empresa" }}
        filters={filters}
        empty={{ title: "Nenhuma avaliação ainda.", text: "Elas aparecem quando o serviço termina." }}
      />

      <AuthorProfileDialog
        open={!!author}
        onOpenChange={(next) => !next && setOpen(null)}
        author={author}
        contact={contact}
      />

      <Dialog open={!!comment} onOpenChange={(next) => !next && setComment(null)}>
        <DialogContent className="relative">
          <DialogClose onClick={() => setComment(null)} />
          <DialogHeader>
            <DialogTitle>Comentário</DialogTitle>
            <DialogDescription>
              {comment && `${comment.author.name || "Sem nome"} · Nota ${comment.rating} de 5 · ${formatInstantDate(comment.createdAt)}`}
            </DialogDescription>
          </DialogHeader>
          <p className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap break-words text-sm text-[#1d1d1b]">
            {comment?.comment}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
