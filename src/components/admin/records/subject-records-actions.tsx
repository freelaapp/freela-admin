"use client";

import { useState } from "react";
import { FileDown, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvitationsDialog } from "@/components/admin/provider/invitations-dialog";
import { ExportRecordsDialog } from "@/components/admin/records/export-records-dialog";
import { LegalHoldsPanel } from "@/components/admin/records/legal-hold-dialog";
import { useRecordsAccess } from "@/modules/admin/application/use-records-access";
import { periodOfLastDays } from "@/modules/admin/application/invitations-presentation";
import type { RecordsSubject } from "@/modules/admin/infrastructure/hiring-record-api";

interface Props {
  subject: RecordsSubject;
  subjectName: string;
}

/**
 * Bloco "Registros" do detalhe do freelancer e da empresa (risco trabalhista F4; A1, A5 e A6):
 * - **Convites e respostas** (quem vê o detalhe vê a lista; a API pede `FREELANCERS`/`COMPANIES`);
 * - **Exportar registros** e as retenções por processo, só com `RECORDS` (com a chave dos registros).
 *
 * Com a chave desligada, o botão dos convites abre a linha "O registro de convites ainda não está
 * ligado." e o resto não aparece (sem `RECORDS`).
 */
export function SubjectRecordsActions({ subject, subjectName }: Props) {
  const canRecords = useRecordsAccess();
  const [invitationsOpen, setInvitationsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const period = periodOfLastDays(365);
  const holdType = subject.kind === "provider" ? "PROVIDER" : "CONTRACTOR";
  const holdId = subject.kind === "provider" ? subject.providerGlobalId : subject.contractorId;

  return (
    <div className="space-y-2 rounded-lg border border-[#e5e5e5] p-3" data-testid="subject-records-actions">
      <p className="text-sm font-semibold text-[#1d1d1b]">Registros</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" onClick={() => setInvitationsOpen(true)}>
          <ListChecks className="mr-2 h-4 w-4" aria-hidden />
          Convites e respostas
        </Button>
        {canRecords && (
          <Button variant="outline" className="min-h-11" onClick={() => setExportOpen(true)}>
            <FileDown className="mr-2 h-4 w-4" aria-hidden />
            Exportar registros
          </Button>
        )}
      </div>
      {canRecords && <LegalHoldsPanel subjectType={holdType} subjectId={holdId} />}

      {invitationsOpen && (
        <InvitationsDialog
          open={invitationsOpen}
          onOpenChange={setInvitationsOpen}
          subject={subject}
          subjectName={subjectName}
        />
      )}
      {exportOpen && (
        <ExportRecordsDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          subject={subject}
          subjectName={subjectName}
          target="records"
          initialFrom={period.from}
          initialTo={period.to}
        />
      )}
    </div>
  );
}
