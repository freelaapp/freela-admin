"use client";

import { useId, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportRecordsDialog } from "@/components/admin/records/export-records-dialog";
import { useInvitations } from "@/modules/admin/application/use-invitations";
import { useRecordsAccess } from "@/modules/admin/application/use-records-access";
import { ContractorPicker } from "@/components/shared/contractor-picker";
import {
  INVITATIONS_DISABLED_TEXT,
  INVITATIONS_EMPTY_TEXT,
  INVITATIONS_ERROR_TEXT,
  INVITATION_PERIODS,
  filterOptionsOf,
  invitationHeadLine,
  invitationResultLine,
  invitationShiftLine,
  invitationTypeLine,
  periodOfLastDays,
  type InvitationPeriodDays,
} from "@/modules/admin/application/invitations-presentation";
import type { InvitationsSubject } from "@/modules/admin/infrastructure/invitations-api";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject: InvitationsSubject;
  /** "Maria Souza" ou "Bar do Zé", para o título. */
  subjectName: string;
}

const PAGE_SIZE = 50;

/**
 * Convites e respostas (risco trabalhista F4, ajuste 4; A1; `ux-f3-f4.md` §4.5). A mesma lista no
 * detalhe do freelancer e no da empresa. O resumo do topo é a conta e a fonte (regra do dono): é a
 * prova de que "recusar não muda a nota". **Baixar CSV** só com `RECORDS` (pede o motivo).
 */
export function InvitationsDialog({ open, onOpenChange, subject, subjectName }: Props) {
  const periodId = useId();
  const filterId = useId();
  const [days, setDays] = useState<InvitationPeriodDays>(90);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const canExport = useRecordsAccess();

  const period = useMemo(() => periodOfLastDays(days), [days]);
  const query = {
    from: period.from,
    to: period.to,
    ...(subject.kind === "provider" ? { contractorId: filter || null } : { providerGlobalId: filter || null }),
    page,
    pageSize: PAGE_SIZE,
  };
  const invitations = useInvitations(open ? subject : null, query);
  const result = invitations.data;
  const list = result && !result.disabled ? result.list : null;
  // No freelancer, a empresa é procurada no banco (as opções não podem sair só da página já
  // filtrada, senão viram uma só). Na empresa, os freelancers que aparecem nas linhas.
  const options = useMemo(() => filterOptionsOf(list?.items ?? [], "provider"), [list?.items]);
  const totalPages = list ? Math.max(1, Math.ceil(list.total / (list.pageSize || PAGE_SIZE))) : 1;
  const title = `Convites e respostas · ${subjectName}`;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} className="max-w-2xl">
        <DialogContent role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] overflow-y-auto">
          <DialogClose onClick={() => onOpenChange(false)} />
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>

          {result?.disabled ? (
            <p className="text-sm text-[#737373]">{INVITATIONS_DISABLED_TEXT}</p>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <div className="space-y-1 sm:w-44">
                  <Label htmlFor={periodId}>Período</Label>
                  <NativeSelect
                    id={periodId}
                    value={String(days)}
                    onChange={(e) => {
                      setDays(Number(e.target.value) as InvitationPeriodDays);
                      setPage(1);
                    }}
                  >
                    {INVITATION_PERIODS.map((p) => (
                      <option key={p.days} value={p.days}>
                        {p.label}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1 sm:flex-1">
                  {subject.kind === "provider" ? (
                    <ContractorPicker
                      id={filterId}
                      label="Empresa"
                      valueKey="id"
                      value={filter || null}
                      onChange={(value) => {
                        setFilter(value ?? "");
                        setPage(1);
                      }}
                      clearLabel="Todas as empresas"
                    />
                  ) : (
                    <>
                      <Label htmlFor={filterId}>Freelancer</Label>
                      <NativeSelect
                        id={filterId}
                        value={filter}
                        onChange={(e) => {
                          setFilter(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Todos</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </NativeSelect>
                    </>
                  )}
                </div>
                {canExport && (
                  <Button variant="outline" className="min-h-11 sm:mt-6" onClick={() => setExportOpen(true)}>
                    <Download className="mr-2 h-4 w-4" aria-hidden />
                    Baixar CSV
                  </Button>
                )}
              </div>

              <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
                {invitations.isLoading ? (
                  <div className="space-y-2" aria-busy="true" aria-label="Carregando os convites">
                    <Skeleton className="h-16 w-full" data-testid="invitation-skeleton" />
                    <Skeleton className="h-16 w-full" data-testid="invitation-skeleton" />
                    <Skeleton className="h-16 w-full" data-testid="invitation-skeleton" />
                  </div>
                ) : invitations.isError ? (
                  <div className="space-y-2" role="alert">
                    <p className="text-red-700">{INVITATIONS_ERROR_TEXT}</p>
                    <Button variant="outline" className="min-h-11" onClick={() => void invitations.refetch()}>
                      Tentar de novo
                    </Button>
                  </div>
                ) : list ? (
                  <>
                    <div className="rounded-lg bg-[#f7f7f7] p-3" data-testid="invitations-summary">
                      <p className="text-[#1d1d1b]">{list.summary.text}</p>
                      <p className="text-xs text-[#737373]">{list.summary.source}</p>
                    </div>
                    {list.items.length === 0 ? (
                      <p className="text-[#737373]">{INVITATIONS_EMPTY_TEXT}</p>
                    ) : (
                      <ul className="space-y-2">
                        {list.items.map((item) => {
                          const shift = invitationShiftLine(item);
                          return (
                            <li key={item.key} className="rounded-lg border border-[#e5e5e5] p-3">
                              <p className="font-medium text-[#1d1d1b]">{invitationHeadLine(item)}</p>
                              {subject.kind === "contractor" && (
                                <p className="text-xs text-[#737373]">{item.provider.name}</p>
                              )}
                              {shift && <p className="text-xs text-[#737373]">{shift}</p>}
                              <p className="text-xs text-[#525252]">{invitationTypeLine(item)}</p>
                              <p className="mt-1 text-[#1d1d1b]">{invitationResultLine(item)}</p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={page <= 1 || invitations.isFetching}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          Anterior
                        </Button>
                        <span className="text-xs text-[#737373]">
                          Página {page} de {totalPages}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={page >= totalPages || invitations.isFetching}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          Próxima
                        </Button>
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {exportOpen && (
        <ExportRecordsDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          subject={subject}
          subjectName={subjectName}
          target="invitations"
          initialFrom={period.from}
          initialTo={period.to}
          filterOptions={subject.kind === "provider" ? undefined : options}
          initialFilterId={filter || null}
        />
      )}
    </>
  );
}
