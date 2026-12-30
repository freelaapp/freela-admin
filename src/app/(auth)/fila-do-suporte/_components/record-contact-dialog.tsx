"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChoicePills } from "@/components/ui/choice-pills";
import { Input } from "@/components/ui/input";
import {
  DIALOG_BODY,
  DIALOG_FIT,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import {
  useRecordSupportContact,
  useSupportCase,
} from "@/modules/admin/application/use-support-cases";
import {
  COMPANY_RESULT_OPTIONS,
  CONTACT_CHANNEL_OPTIONS,
  CONTACT_RESULT_OPTIONS,
} from "@/modules/admin/application/support-queue-presentation";
import type {
  SupportContactChannel,
  SupportContactResult,
} from "@/modules/admin/infrastructure/support-cases-api";

const COMPANY = "company";
const OTHER = "other";
/** 44 px no toque. As pílulas são de outras telas também: o tamanho muda só aqui. */
const PILLS = "[&_button]:min-h-11 lg:[&_button]:min-h-0";

/**
 * "Registrar contato" (designer §5.3): com quem (a empresa, alguém da lista da vaga ou outra
 * pessoa), como, o resultado e uma observação. A API grava quem registrou e quando.
 */
export function RecordContactDialog({
  caseId,
  person,
  onRecorded,
  onClose,
}: {
  caseId: string;
  /**
   * O freelancer que já vem marcado, pelo nome (aba Casos). Se não está na lista da vaga, se dois
   * têm o mesmo nome ou se vier nulo, ninguém vem marcado. Sem o campo, a empresa, como sempre.
   */
  person?: string | null;
  /** Só quando a Fila gravou. O `onClose` vem também de Cancelar. */
  onRecorded?: () => void;
  onClose: () => void;
}) {
  const detail = useSupportCase(caseId);
  const record = useRecordSupportContact();
  const [picked, setTarget] = useState<string | null>(null);
  const [otherName, setOtherName] = useState("");
  // Nada vem marcado: com "Não atendeu" já escolhido, um toque a mais gravava um contato errado.
  const [channel, setChannel] = useState<SupportContactChannel | null>(null);
  const [marked, setResult] = useState<SupportContactResult | null>(null);
  const [note, setNote] = useState("");

  const people = detail.data?.people ?? [];
  const named = person?.trim() ? people.filter((p) => p.name?.trim() === person.trim()) : [];
  const preset =
    person === undefined ? COMPANY : named.length === 1 ? named[0].candidacyId : "";
  const target = picked ?? preset;
  const targets = [
    { value: COMPANY, label: "Empresa" },
    ...people.map((p) => ({
      value: p.candidacyId,
      label: `${p.name?.trim() || "Sem nome"}${p.role === "PRINCIPAL" ? " (escolhido)" : ` (suplente ${p.position ?? ""})`}`,
    })),
    { value: OTHER, label: "Outra pessoa" },
  ];
  const isPerson = people.some((p) => p.candidacyId === target);
  const results = isPerson || !target ? CONTACT_RESULT_OPTIONS : COMPANY_RESULT_OPTIONS;
  // O que valia para o freelancer pode não valer para a empresa: aí se marca de novo.
  const result = results.some((o) => o.value === marked) ? marked : null;
  const missing = [
    !target && "com quem",
    target === OTHER && !otherName.trim() && "o nome",
    !channel && "como",
    !result && "o resultado",
  ].filter((name): name is string => !!name);

  async function submit() {
    if (missing.length > 0 || !channel || !result) return;
    try {
      await record.mutateAsync({
        id: caseId,
        body: {
          kind:
            target === COMPANY
              ? "CONTRACTOR"
              : target === OTHER
                ? "OTHER"
                : "PROVIDER",
          ...(target !== COMPANY && target !== OTHER
            ? { candidacyId: target }
            : {}),
          ...(target === OTHER ? { name: otherName.trim() } : {}),
          channel,
          result,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      toast.success("Contato registrado.");
      onRecorded?.();
      onClose();
    } catch (err) {
      toast.error(
        apiErrorOf(err).message ?? "Não foi possível registrar o contato.",
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent role="dialog" aria-label="Registrar contato" className={DIALOG_FIT}>
        <DialogClose onClick={onClose} />
        <DialogHeader>
          <DialogTitle>Registrar contato</DialogTitle>
        </DialogHeader>
        <div className={`space-y-4 ${DIALOG_BODY}`}>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">
              Com quem?
            </p>
            <ChoicePills
              aria-label="Com quem?"
              className={PILLS}
              options={targets}
              value={target}
              onChange={setTarget}
            />
            {target === OTHER && (
              <Input
                className="mt-2"
                aria-label="Nome de quem atendeu"
                placeholder="Nome de quem atendeu"
                maxLength={120}
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
              />
            )}
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">Como?</p>
            <ChoicePills
              aria-label="Como?"
              className={PILLS}
              options={CONTACT_CHANNEL_OPTIONS}
              value={channel}
              onChange={setChannel}
            />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#1d1d1b]">
              Resultado
            </p>
            <ChoicePills
              aria-label="Resultado"
              className={PILLS}
              options={results}
              value={result}
              onChange={setResult}
            />
          </div>
          <div>
            <label
              htmlFor="contact-note"
              className="mb-1.5 block text-xs font-semibold text-[#1d1d1b]"
            >
              Observação (opcional)
            </label>
            <textarea
              id="contact-note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base focus:outline-none lg:text-sm focus:ring-2 focus:ring-[#eca826]/30"
            />
          </div>
        </div>
        {missing.length > 0 && (
          <p id="contact-missing" className="mt-3 text-sm text-[#1d1d1b]">
            {`Falta marcar: ${missing.join(", ")}.`}
          </p>
        )}
        <DialogFooter className="mt-4">
          <Button variant="outline" className="min-h-11 lg:min-h-0" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 lg:min-h-0"
            onClick={submit}
            disabled={record.isPending || missing.length > 0}
            aria-describedby={missing.length > 0 ? "contact-missing" : undefined}
          >
            {record.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            Registrar contato
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
