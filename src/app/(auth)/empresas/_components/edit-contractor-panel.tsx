"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAdminUpdateContractor } from "@/modules/admin/application/use-admin-contractors";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import type { ContractorItem } from "@/modules/admin/infrastructure/admin-api";
import type { ContractorSaveLocation } from "@/modules/admin/infrastructure/address-review-api";
import { formatPhoneMask } from "@/modules/consultant/application/phone-mask";
import { formatCents } from "@/lib/money";
import { resolveContactPhoneForSave } from "../_lib/contact-phone";
import { cepError as cepErrorOf, formatCepMask } from "../_lib/cep";
import { LocationSaveResult } from "./location-save-result";

function initialForm(c: ContractorItem) {
  return {
    companyName: c.companyName ?? "",
    segment: c.segment ?? "",
    contactName: c.contactName ?? "",
    contactPhone: formatPhoneMask(c.contactPhone ?? ""),
    contactEmail: c.contactEmail ?? "",
    // CNPJ e CPF são o MESMO campo no banco (`document`) — o back devolve
    // separado só para exibir. Mandar de volta num campo só evita gravar um
    // e apagar o outro.
    document: c.cnpj ?? c.cpf ?? "",
    city: c.city ?? "",
    uf: c.uf ?? "",
    // Endereço completo: o faturado exige (CEP, rua, número, bairro, cidade, UF).
    cep: formatCepMask(c.cep ?? ""),
    street: c.street ?? "",
    number: c.number ?? "",
    neighborhood: c.neighborhood ?? "",
    complement: c.complement ?? "",
  };
}

/**
 * O "Editar Empresa" (conteúdo do diálogo), usado na tela Empresas e em "Endereços a conferir"
 * (lote de 01/12, item 7). Recebe a empresa INTEIRA da lista de Empresas: o salvar manda o e-mail
 * de contato sempre (vazio apaga) e compara o telefone com o de antes.
 *
 * Depois de salvar: sem o `location` na resposta (chave `ADMIN_ADDRESS_FIX_ENABLED` desligada ou
 * API anterior), o aviso e o fechar de hoje. Com ele, o diálogo fica aberto mostrando o local no
 * mapa antes e depois (o resultado é guardado aqui, não lido da lista, que recarrega).
 */
export function EditContractorPanel({
  contractor,
  onClose,
  locationExtra,
}: {
  contractor: ContractorItem;
  onClose: () => void;
  /** Ação a mais no resultado quando o local não é exato (ex.: "Fixar no mapa"). */
  locationExtra?: (location: ContractorSaveLocation) => React.ReactNode;
}) {
  const updateContractor = useAdminUpdateContractor();
  const [editForm, setEditForm] = useState(() => initialForm(contractor));
  const [contactPhoneError, setContactPhoneError] = useState<string | null>(null);
  const [cepError, setCepError] = useState<string | null>(null);
  const [savedLocation, setSavedLocation] = useState<ContractorSaveLocation | null>(null);
  const ticket = contractor.ticketMedio ? formatCents(contractor.ticketMedio) : "N/A";

  const handleSaveEdit = async () => {
    // Contato só vai quando mudou — e aí precisa passar na régua BR (fixo aceito).
    const contactPhone = resolveContactPhoneForSave(editForm.contactPhone, contractor.contactPhone);
    if (!contactPhone.ok) {
      setContactPhoneError(contactPhone.error);
      toast.error(contactPhone.error);
      return;
    }
    // CEP incompleto não sai: iria para a fatura e a NFS-e.
    const cepProblem = cepErrorOf(editForm.cep);
    if (cepProblem) {
      setCepError(cepProblem);
      return;
    }
    try {
      const result = await updateContractor.mutateAsync({
        id: contractor.id,
        payload: {
          companyName: editForm.companyName.trim() || undefined,
          segment: editForm.segment.trim() || undefined,
          contactName: editForm.contactName.trim() || undefined,
          contactPhone: contactPhone.value,
          // String vazia é intencional aqui: apagar o e-mail de contato é um
          // estado válido. Nos outros, vazio significa "não mexer".
          contactEmail: editForm.contactEmail.trim(),
          document: editForm.document.trim() || undefined,
          city: editForm.city.trim() || undefined,
          uf: editForm.uf.trim().toUpperCase() || undefined,
          cep: formatCepMask(editForm.cep) || undefined,
          street: editForm.street.trim() || undefined,
          number: editForm.number.trim() || undefined,
          neighborhood: editForm.neighborhood.trim() || undefined,
          complement: editForm.complement.trim() || undefined,
        },
      });
      toast.success("Empresa atualizada com sucesso.");
      const location = result?.location ?? null;
      if (location) {
        setSavedLocation(location);
        return;
      }
      onClose();
    } catch (err) {
      toast.error(getAxiosErrorMessage(err, "Não foi possível atualizar a empresa."));
    }
  };

  if (savedLocation) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Empresa atualizada</DialogTitle>
          <DialogDescription>
            {contractor.companyName || contractor.contactName || "Empresa"}: o local no mapa depois de salvar.
          </DialogDescription>
        </DialogHeader>
        <LocationSaveResult location={savedLocation} extra={locationExtra?.(savedLocation)} />
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose} className="min-h-11 sm:min-h-0">
            Fechar
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Editar Empresa</DialogTitle>
        <DialogDescription>
          Corrige o cadastro da empresa. O e-mail de <strong>login</strong> não se muda
          aqui — use &quot;Alterar e-mail de acesso&quot;.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="nome-emp">Nome da empresa</Label>
          <Input id="nome-emp" value={editForm.companyName} onChange={(e) => setEditForm((f) => ({ ...f, companyName: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="responsavel">Responsável</Label>
          <Input id="responsavel" value={editForm.contactName} onChange={(e) => setEditForm((f) => ({ ...f, contactName: e.target.value }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="telefone-emp">Contato do responsável</Label>
            <Input
              id="telefone-emp"
              type="tel"
              inputMode="tel"
              placeholder="(11) 98765-4321"
              value={editForm.contactPhone}
              aria-invalid={!!contactPhoneError}
              onChange={(e) => {
                setContactPhoneError(null);
                setEditForm((f) => ({ ...f, contactPhone: formatPhoneMask(e.target.value) }));
              }}
            />
            {contactPhoneError && <p className="text-xs text-red-600">{contactPhoneError}</p>}
            <p className="text-xs text-[#737373]">Para mudar o telefone de login, use a tela Usuários.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email-contato">E-mail de contato</Label>
            <Input id="email-contato" value={editForm.contactEmail} onChange={(e) => setEditForm((f) => ({ ...f, contactEmail: e.target.value }))} placeholder="recibo e aviso de vaga" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5 col-span-2">
            <Label htmlFor="cidade-emp">Cidade</Label>
            <Input id="cidade-emp" value={editForm.city} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="uf-emp">UF</Label>
            <Input id="uf-emp" value={editForm.uf} maxLength={2} onChange={(e) => setEditForm((f) => ({ ...f, uf: e.target.value.toUpperCase() }))} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="cep-emp">CEP</Label>
            <Input
              id="cep-emp"
              inputMode="numeric"
              placeholder="36000-000"
              value={editForm.cep}
              aria-invalid={cepError ? true : undefined}
              aria-describedby={cepError ? "cep-emp-erro" : undefined}
              onChange={(e) => {
                setCepError(null);
                setEditForm((f) => ({ ...f, cep: formatCepMask(e.target.value) }));
              }}
            />
            {cepError && (
              <p id="cep-emp-erro" role="alert" className="text-xs text-red-600">
                {cepError}
              </p>
            )}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rua-emp">Rua</Label>
            <Input id="rua-emp" value={editForm.street} onChange={(e) => setEditForm((f) => ({ ...f, street: e.target.value }))} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="numero-emp">Número</Label>
            <Input id="numero-emp" value={editForm.number} onChange={(e) => setEditForm((f) => ({ ...f, number: e.target.value }))} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bairro-emp">Bairro</Label>
            <Input id="bairro-emp" value={editForm.neighborhood} onChange={(e) => setEditForm((f) => ({ ...f, neighborhood: e.target.value }))} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="complemento-emp">Complemento</Label>
          <Input id="complemento-emp" value={editForm.complement} onChange={(e) => setEditForm((f) => ({ ...f, complement: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doc-emp">CNPJ / CPF</Label>
          <Input id="doc-emp" value={editForm.document} onChange={(e) => setEditForm((f) => ({ ...f, document: e.target.value }))} />
          <p className="text-[11px] text-[#737373]">
            É o mesmo campo que os gates fiscais leem — corrigir aqui destrava a
            emissão de contrato e recibo.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="segmento">Segmento</Label>
            <Input id="segmento" value={editForm.segment} onChange={(e) => setEditForm((f) => ({ ...f, segment: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ticket">Ticket Médio</Label>
            <Input id="ticket" defaultValue={ticket} disabled />
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">Cancelar</Button>
        <Button onClick={handleSaveEdit} disabled={updateContractor.isPending} className="bg-[#eca826] text-white hover:bg-[#d4951e]">{updateContractor.isPending ? "Salvando..." : "Salvar alterações"}</Button>
      </DialogFooter>
    </>
  );
}
