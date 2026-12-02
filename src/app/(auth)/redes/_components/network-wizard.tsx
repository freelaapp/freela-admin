"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  networkSetupCalls,
  useOwnerCandidates,
  useSetNetworkOwner,
} from "@/modules/admin/application/use-admin-networks";
import { PLAN_LABEL } from "@/modules/admin/domain/assignable-plans";
import {
  MAX_CNPJS,
  UNIT_FIELD_LABEL,
  buildBlocks,
  defaultUnitName,
  describeFailure,
  duplicateNameCnpjs,
  formatCnpj,
  humanizeIssueMessage,
  isNoResponse,
  missingUnitFields,
  ownerContactMissing,
  parseCnpjs,
  readApiFailure,
  suggestNetworkName,
  unitErrorHint,
  type UnitDraft,
} from "@/modules/admin/domain/network-setup";
import type {
  CnpjCheck,
  CreateUnitResult,
  OwnerCandidate,
  UnitInput,
} from "@/modules/admin/infrastructure/networks-api";
import type { PlanCode } from "@/modules/admin/infrastructure/subscriptions-api";

/**
 * `openWaiver`: abre o diálogo da semana sem taxa com o motivo "Teste da rede"; `storeIds` são as lojas
 * criadas agora (só elas vêm marcadas).
 */
export type OpenNetwork = (organizationId: string, options?: { openWaiver?: boolean; storeIds?: string[] }) => void;

export interface WizardNetwork {
  organizationId: string;
  name: string;
  /** Contato do dono, se já conhecido (passo 1). Sem ele, o passo 4 procura pelo CNPJ da matriz. */
  ownerContact?: { email: string | null; phone: string | null };
  ownerUserId?: string;
  ownerCnpj?: string | null;
}

const STEPS = ["Dono", "CNPJs", "Conferir", "Contato e criar"] as const;

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap gap-2 mb-6 text-sm" aria-label="Passos">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={step === i + 1 ? "step" : undefined}
          className={`flex items-center gap-2 rounded-full border px-3 py-1 ${
            step === i + 1
              ? "border-[#eca826] bg-amber-50 font-semibold"
              : step > i + 1
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-[#e5e5e5] text-neutral-500"
          }`}
        >
          {step > i + 1 ? <Check className="w-3.5 h-3.5" /> : <span>{i + 1}</span>}
          {label}
        </li>
      ))}
    </ol>
  );
}

/**
 * Assistente de rede em 4 passos: (1) dono, (2) CNPJs colados, (3) conferência na Receita,
 * (4) contato e criação em blocos de 5. Com `initialNetwork` (vindo do detalhe) começa no passo 2.
 */
export function NetworkWizard({
  initialNetwork,
  onOpenNetwork,
}: {
  initialNetwork?: WizardNetwork;
  onOpenNetwork: OpenNetwork;
}) {
  const [step, setStep] = useState(initialNetwork ? 2 : 1);
  const [network, setNetwork] = useState<WizardNetwork | null>(initialNetwork ?? null);
  const [cnpjText, setCnpjText] = useState("");
  const [cnpjs, setCnpjs] = useState<string[]>([]);

  return (
    <div>
      {!initialNetwork && <Stepper step={step} />}
      {step === 1 && (
        <OwnerStep
          onOpenNetwork={onOpenNetwork}
          onReady={(n) => {
            setNetwork(n);
            setStep(2);
          }}
        />
      )}
      {step === 2 && network && (
        <PasteStep
          network={network}
          text={cnpjText}
          onText={setCnpjText}
          onBack={initialNetwork ? undefined : () => setStep(1)}
          onNext={(list) => {
            setCnpjs(list);
            setStep(3);
          }}
        />
      )}
      {step >= 3 && network && (
        <ReviewAndCreate
          network={network}
          cnpjs={cnpjs}
          step={step}
          onStep={setStep}
          onOpenNetwork={onOpenNetwork}
        />
      )}
    </div>
  );
}

// ─── Passo 1: dono ──────────────────────────────────────────────────────────

function OwnerStep({
  onReady,
  onOpenNetwork,
}: {
  onReady: (network: WizardNetwork) => void;
  onOpenNetwork: OpenNetwork;
}) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const { data, isFetching, isError } = useOwnerCandidates(term);
  const setOwner = useSetNetworkOwner();
  // Matriz escolhida na busca: nada é gravado até "Criar a rede" no quadro da matriz.
  const [picked, setPicked] = useState<OwnerCandidate | null>(null);
  const [networkName, setNetworkName] = useState("");
  // Loja para a qual o 409 pediu confirmação (matriz sem Grandes Redes).
  const [confirming, setConfirming] = useState<OwnerCandidate | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tooShort = input.trim().length > 0 && input.trim().length < 2;

  const pick = (candidate: OwnerCandidate) => {
    setError(null);
    setConfirming(null);
    setNetworkName(suggestNetworkName(candidate.displayName || candidate.name));
    setPicked(candidate);
  };

  const makeMatriz = async (candidate: OwnerCandidate, confirmOwnerWithoutMultiStore = false) => {
    setError(null);
    try {
      const res = await setOwner.mutateAsync({
        ownerUserId: candidate.contractorUserId,
        name: networkName.trim(),
        ...(confirmOwnerWithoutMultiStore ? { confirmOwnerWithoutMultiStore: true } : {}),
      });
      onReady({
        organizationId: res.organizationId,
        name: res.name,
        ownerContact: candidate.contact,
        ownerUserId: candidate.contractorUserId,
        ownerCnpj: candidate.cnpj,
      });
    } catch (e) {
      const failure = readApiFailure(e, "Não foi possível montar a rede.");
      if (failure.status === 409 && failure.code === "OWNER_PLAN_WITHOUT_MULTI_STORE") {
        setConfirming(candidate);
        return;
      }
      setError(describeFailure(failure));
    }
  };

  if (picked) {
    const label = picked.displayName || picked.name;
    const nameOk = networkName.trim().length >= 2;
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-[#e5e5e5] bg-white p-4 space-y-3">
          <div className="space-y-1">
            <p className="font-semibold">
              Matriz: {label} · CNPJ {formatCnpj(picked.cnpj)} · Plano {PLAN_LABEL[picked.plan.code as PlanCode] ?? picked.plan.code}
            </p>
            <p className="text-sm text-neutral-600">O login desta empresa passa a entrar em todas as lojas da rede.</p>
          </div>
          <div className="max-w-md">
            <Label htmlFor="nome-rede">Nome da rede</Label>
            <Input id="nome-rede" value={networkName} onChange={(e) => setNetworkName(e.target.value)} />
            <p className="text-xs text-neutral-500 mt-1">
              Aparece para o dono em Minha rede e no começo do nome das lojas. Depois não dá para trocar pelo painel.
            </p>
          </div>
          {confirming?.storeId === picked.storeId && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">Esta matriz não está no Grandes Redes.</p>
              <p className="mt-1">
                O dono só vai ver as lojas quando a matriz estiver no Grandes Redes. Se montar assim mesmo, as lojas são criadas e
                funcionam, mas ele não as enxerga até o plano mudar.
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => makeMatriz(picked, true)} disabled={setOwner.isPending}>
                  {setOwner.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Montar assim mesmo
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirming(null)} disabled={setOwner.isPending}>
                  Cancelar
                </Button>
              </div>
            </div>
          )}
          {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPicked(null)} disabled={setOwner.isPending}>
              Voltar
            </Button>
            <Button onClick={() => makeMatriz(picked)} disabled={!nameOk || setOwner.isPending}>
              {setOwner.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Criar a rede {networkName.trim()}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (input.trim().length >= 2) setTerm(input.trim());
        }}
      >
        <div className="flex-1 min-w-[240px]">
          <Label htmlFor="dono-busca">Quem é o dono da rede?</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input
              id="dono-busca"
              className="pl-9"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nome, e-mail ou CNPJ da matriz (mín. 2 caracteres)"
            />
          </div>
        </div>
        <Button type="submit" variant="secondary" disabled={input.trim().length < 2}>
          Buscar
        </Button>
      </form>
      {tooShort && <p className="text-xs text-neutral-500">Digite pelo menos 2 caracteres.</p>}
      {isFetching && (
        <p className="text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
          Buscando…
        </p>
      )}
      {isError && <p className="text-sm text-red-700">Não foi possível buscar agora. Tente de novo.</p>}
      {data && data.length === 0 && !isFetching && (
        <p className="text-sm text-neutral-500">Ninguém encontrado para “{term}”.</p>
      )}

      <ul className="space-y-3">
        {data?.map((c) => (
          <li key={c.storeId} className="rounded-lg border border-[#e5e5e5] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-medium">{c.displayName || c.name}</p>
                <p className="text-sm text-neutral-600 tabular-nums">
                  {formatCnpj(c.cnpj)} · {c.city ? `${c.city}/${c.uf ?? "?"}` : "cidade não informada"}
                </p>
                <p className="text-sm text-neutral-600">
                  {c.contact.email ?? "sem e-mail"} · {c.contact.phone ?? "sem celular"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{PLAN_LABEL[c.plan.code as PlanCode] ?? c.plan.code}</Badge>
                  {!c.plan.hasMultiStore && <Badge variant="warning">Sem Grandes Redes</Badge>}
                  {c.eligibility === "ALREADY_OWNER" && <Badge variant="secondary">Já é dono de rede</Badge>}
                  {c.eligibility === "STORE_IN_OTHER_NETWORK" && (
                    <Badge variant="destructive">Loja da rede {c.organization.name}</Badge>
                  )}
                </div>
              </div>
              <div>
                {c.eligibility === "ALREADY_OWNER" && c.ownedOrganizationId && (
                  <Button variant="outline" onClick={() => onOpenNetwork(c.ownedOrganizationId!)}>
                    Abrir a rede ({c.organization.name})
                  </Button>
                )}
                {c.eligibility === "ELIGIBLE" && <Button onClick={() => pick(c)}>Escolher como matriz</Button>}
                {c.eligibility === "STORE_IN_OTHER_NETWORK" && (
                  <div className="space-y-2 max-w-[260px]">
                    <p className="text-xs text-neutral-500">
                      É loja da rede {c.organization.name}: não pode ser dona de outra rede.
                    </p>
                    <Button size="sm" variant="outline" onClick={() => onOpenNetwork(c.organization.id)}>
                      Abrir a rede {c.organization.name}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Passo 2: colar CNPJs ───────────────────────────────────────────────────

function PasteStep({
  network,
  text,
  onText,
  onBack,
  onNext,
}: {
  network: WizardNetwork;
  text: string;
  onText: (v: string) => void;
  onBack?: () => void;
  onNext: (cnpjs: string[]) => void;
}) {
  const parsed = parseCnpjs(text);
  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-600">
        Rede <strong>{network.name}</strong>. Cole os CNPJs das lojas, um por linha (com ou sem pontuação).
      </p>
      <textarea
        aria-label="CNPJs das lojas"
        className="w-full min-h-[200px] rounded-lg border border-[#e5e5e5] bg-white p-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#eca826]/30"
        value={text}
        onChange={(e) => onText(e.target.value)}
        placeholder={"11.222.333/0001-81\n44555666000100"}
      />
      <div className="text-sm space-y-1">
        <p>
          <strong>{parsed.cnpjs.length}</strong> CNPJ(s) para conferir (máximo {MAX_CNPJS}).
        </p>
        {parsed.duplicates.length > 0 && (
          <p className="text-amber-700">{parsed.duplicates.length} repetido(s) removido(s).</p>
        )}
        {parsed.invalid.length > 0 && (
          <p className="text-red-700">
            Fora do formato (não têm 14 dígitos): {parsed.invalid.join(" · ")}
          </p>
        )}
        {parsed.exceeded > 0 && (
          <p className="text-red-700">
            {parsed.exceeded} CNPJ(s) passaram do teto de {MAX_CNPJS} e ficaram de fora. Crie o resto numa segunda rodada.
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {onBack && (
          <Button variant="outline" onClick={onBack}>
            Voltar
          </Button>
        )}
        <Button disabled={parsed.cnpjs.length === 0} onClick={() => onNext(parsed.cnpjs)}>
          Conferir na Receita ({parsed.cnpjs.length})
        </Button>
      </div>
    </div>
  );
}

// ─── Passos 3 e 4 ───────────────────────────────────────────────────────────

interface CheckRow {
  cnpj: string;
  state: "queued" | "checking" | "done" | "failed";
  check?: CnpjCheck;
  error?: string;
  draft: UnitDraft;
  include: boolean;
}

type Outcome =
  | CreateUnitResult
  | { index: number; cnpj: string; status: "NOT_SENT" };

const EMPTY_DRAFT: UnitDraft = {
  name: "",
  zipCode: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  uf: "",
};

const ISSUE_LABEL: Record<string, string> = {
  CNPJ_INVALID: "CNPJ inválido",
  CNPJ_NOT_FOUND: "Não existe na Receita",
  CNPJ_INACTIVE: "Inativa na Receita",
  CNPJ_ALREADY_REGISTERED: "Já tem conta",
  CNPJ_IN_OTHER_NETWORK: "É de outra rede",
  CNPJ_ALREADY_IN_NETWORK: "Já é desta rede",
  LOOKUP_UNAVAILABLE: "Receita fora",
  ADDRESS_INCOMPLETE: "Endereço incompleto",
  CITY_NOT_FOUND: "Cidade fora da lista",
};

/** Sugestão da Receita. Com `previous` (consultar de novo), só preenche o que está vazio: edição da equipe não se perde. */
function draftFromCheck(check: CnpjCheck, networkName: string, previous?: UnitDraft): UnitDraft {
  const s = check.suggestion;
  if (!s) return previous ?? EMPTY_DRAFT;
  const fresh: UnitDraft = {
    name: defaultUnitName({ tradeName: check.receita?.tradeName, networkName, neighborhood: s.neighborhood }),
    zipCode: s.zipCode ?? "",
    street: s.street ?? "",
    number: s.number ?? "",
    complement: s.complement ?? "",
    neighborhood: s.neighborhood ?? "",
    city: s.city ?? "",
    uf: s.uf ?? "",
  };
  if (!previous) return fresh;
  const merged = { ...fresh };
  for (const key of Object.keys(fresh) as Array<keyof UnitDraft>) {
    if (previous[key].trim()) merged[key] = previous[key];
  }
  return merged;
}

const isBlocked = (row: CheckRow) => row.state === "done" && row.check?.verdict === "BLOCKED";
const isCreatable = (row: CheckRow) =>
  row.include && row.state === "done" && !isBlocked(row) && missingUnitFields(row.draft).length === 0;

function toUnitInput(row: CheckRow, contact: { email: string; phone: string } | null): UnitInput {
  const d = row.draft;
  return {
    cnpj: row.cnpj,
    name: d.name.trim(),
    zipCode: d.zipCode.replace(/\D/g, ""),
    street: d.street.trim(),
    number: d.number.trim(),
    ...(d.complement.trim() ? { complement: d.complement.trim() } : {}),
    neighborhood: d.neighborhood.trim(),
    city: d.city.trim(),
    uf: d.uf.trim().toUpperCase(),
    ...(contact ? { email: contact.email.trim(), phone: contact.phone.trim() } : {}),
  };
}

function ReviewAndCreate({
  network,
  cnpjs,
  step,
  onStep,
  onOpenNetwork,
}: {
  network: WizardNetwork;
  cnpjs: string[];
  step: number;
  onStep: (s: number) => void;
  onOpenNetwork: OpenNetwork;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<CheckRow[]>(() =>
    cnpjs.map((cnpj) => ({ cnpj, state: "queued", draft: EMPTY_DRAFT, include: false })),
  );
  const [copyOwner, setCopyOwner] = useState(true);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(false);
  const [sendTotal, setSendTotal] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const mounted = useRef(true);

  // Contato do dono: do passo 1; no "Adicionar lojas" a API não o devolve com a rede, então procura pelo CNPJ da matriz.
  const lookup = useOwnerCandidates(network.ownerContact || !network.ownerCnpj ? "" : network.ownerCnpj.replace(/\D/g, ""));
  const ownerContact =
    network.ownerContact ?? lookup.data?.find((c) => c.contractorUserId === network.ownerUserId)?.contact ?? null;
  const ownerMissing = ownerContact ? ownerContactMissing(ownerContact) : [];
  // Dono sem e-mail ou celular: a API recusaria cada loja (UNIT_CONTACT_REQUIRED), então a caixa vem desmarcada.
  const useOwnerContact = copyOwner && ownerMissing.length === 0;

  const patch = (cnpj: string, change: Partial<CheckRow>) =>
    setRows((prev) => prev.map((r) => (r.cnpj === cnpj ? { ...r, ...change } : r)));
  const patchDraft = (cnpj: string, change: Partial<UnitDraft>) =>
    setRows((prev) => prev.map((r) => (r.cnpj === cnpj ? { ...r, draft: { ...r.draft, ...change } } : r)));

  /** Um CNPJ por vez, em sequência: a Receita leva até ~8 s e a API limita 60 chamadas por minuto. */
  const checkOne = async (cnpj: string, keepEdits: boolean) => {
    patch(cnpj, { state: "checking", error: undefined });
    try {
      const check = await networkSetupCalls.checkCnpj({ cnpj, organizationId: network.organizationId });
      if (!mounted.current) return;
      setRows((prev) =>
        prev.map((r) => {
          if (r.cnpj !== cnpj) return r;
          const blocked = check.verdict === "BLOCKED";
          const inside = check.issues.some((i) => i.code === "CNPJ_ALREADY_IN_NETWORK");
          return {
            ...r,
            state: "done",
            check,
            draft: draftFromCheck(check, network.name, keepEdits ? r.draft : undefined),
            include: keepEdits ? r.include && !blocked : !blocked && !inside,
          };
        }),
      );
    } catch (e) {
      if (!mounted.current) return;
      patch(cnpj, { state: "failed", error: describeFailure(readApiFailure(e, "Não foi possível conferir este CNPJ.")) });
    }
  };

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    (async () => {
      for (const cnpj of cnpjs) {
        if (cancelled) return;
        await checkOne(cnpj, false);
      }
    })();
    return () => {
      cancelled = true;
      mounted.current = false;
    };
    // Roda uma vez por lista colada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fechar a aba no meio da criação interrompe os blocos que faltam.
  useEffect(() => {
    if (!creating) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [creating]);

  const checking = rows.some((r) => r.state === "queued" || r.state === "checking");
  const isDone = (cnpj: string) => {
    const o = outcomes[cnpj];
    return !!o && (o.status === "CREATED" || o.status === "ALREADY_IN_NETWORK");
  };
  // Nome igual ao de outra linha marcada trava até mudar (o dono escolhe a loja pelo nome).
  const duplicateNames = duplicateNameCnpjs(
    rows.filter((r) => r.include && r.state === "done" && !isBlocked(r)).map((r) => ({ cnpj: r.cnpj, name: r.draft.name })),
  );
  const creatable = rows.filter((r) => isCreatable(r) && !duplicateNames.has(r.cnpj) && !isDone(r.cnpj));
  const blockedCount = rows.filter(isBlocked).length;
  const incompleteCount = rows.filter(
    (r) =>
      r.include &&
      r.state === "done" &&
      !isBlocked(r) &&
      (missingUnitFields(r.draft).length > 0 || duplicateNames.has(r.cnpj)),
  ).length;
  const contactOk = useOwnerContact || (email.trim().length > 3 && phone.replace(/\D/g, "").length >= 10);

  const runCreate = async (toSend: CheckRow[]) => {
    setCreating(true);
    setSendTotal(toSend.length);
    setCreateError(null);
    const contact = useOwnerContact ? null : { email, phone };
    const blocks = buildBlocks(toSend);
    let doneCount = 0;
    for (let b = 0; b < blocks.length; b++) {
      const block = blocks[b];
      try {
        const res = await networkSetupCalls.createNetworkUnits(network.organizationId, {
          units: block.map((r) => toUnitInput(r, contact)),
          copyContactFromOwner: useOwnerContact,
        });
        setOutcomes((prev) => {
          const next = { ...prev };
          res.results.forEach((r, pos) => {
            // Por CNPJ primeiro (só os dígitos); a posição no bloco é o plano B.
            const digits = r.cnpj.replace(/\D/g, "");
            const row = block.find((x) => x.cnpj === digits) ?? block[r.index] ?? block[pos];
            if (row) next[row.cnpj] = r;
          });
          return next;
        });
        doneCount += res.results.filter((r) => r.status === "CREATED" || r.status === "ALREADY_IN_NETWORK").length;
        qc.invalidateQueries({ queryKey: ["admin", "networks", network.organizationId] });
      } catch (e) {
        // Erro do pedido inteiro: marca o bloco e as lojas que faltavam, e para.
        const failure = readApiFailure(e, "Não foi possível criar este bloco de lojas.");
        // Sem resposta (tempo esgotado ou conexão caiu): o servidor pode ter criado parte das lojas.
        const message = isNoResponse(failure)
          ? "Sem resposta do servidor: as últimas lojas podem ter sido criadas. Repita para conferir (não duplica)."
          : describeFailure(failure);
        setOutcomes((prev) => {
          const next = { ...prev };
          block.forEach((row, i) => {
            next[row.cnpj] = {
              index: i,
              cnpj: row.cnpj,
              status: "FAILED",
              error: { code: failure.code ?? "REQUEST_FAILED", message },
            };
          });
          blocks.slice(b + 1).forEach((rest) =>
            rest.forEach((row, i) => {
              next[row.cnpj] = { index: i, cnpj: row.cnpj, status: "NOT_SENT" };
            }),
          );
          return next;
        });
        setCreateError(
          `A criação parou na loja ${Math.min(doneCount + 1, toSend.length)} de ${toSend.length}. ${message} Clique em Tentar de novo: as que já foram criadas não se repetem.`,
        );
        break;
      }
    }
    setCreating(false);
  };

  const hasOutcomes = Object.keys(outcomes).length > 0;
  const summary = Object.values(outcomes).reduce(
    (acc, o) => {
      if (o.status === "CREATED") acc.created++;
      else if (o.status === "ALREADY_IN_NETWORK") acc.already++;
      else acc.failed++;
      return acc;
    },
    { created: 0, already: 0, failed: 0 },
  );

  return (
    <div className="space-y-4">
      {/* Passo 3: conferência editável */}
      {step === 3 && (
        <>
          <p className="text-sm text-neutral-600">
            Rede <strong>{network.name}</strong>. Confira os dados que a Receita devolveu; tudo é editável. O nome sugerido é “{network.name} – bairro”;
            o nome fantasia da Receita aparece como dica embaixo do campo.
          </p>
          <div className="rounded-lg border border-[#e5e5e5] bg-white overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Criar</TableHead>
                  <TableHead>CNPJ e situação</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>CEP</TableHead>
                  <TableHead>Rua</TableHead>
                  <TableHead>Nº</TableHead>
                  <TableHead>Compl.</TableHead>
                  <TableHead>Bairro</TableHead>
                  <TableHead>Cidade</TableHead>
                  <TableHead>UF</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <ReviewRow
                    key={row.cnpj}
                    row={row}
                    duplicateName={duplicateNames.has(row.cnpj)}
                    created={isDone(row.cnpj)}
                    onInclude={(v) => patch(row.cnpj, { include: v })}
                    onDraft={(c) => patchDraft(row.cnpj, c)}
                    onRecheck={() => checkOne(row.cnpj, true)}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-sm text-neutral-600" aria-live="polite">
            {checking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                Conferindo na Receita ({rows.filter((r) => r.state === "done" || r.state === "failed").length} de {rows.length})…
              </>
            ) : (
              <>
                {creatable.length} pronta(s) para criar · {blockedCount} bloqueada(s) · {incompleteCount} marcada(s) com dados faltando.
              </>
            )}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    "Voltar apaga os nomes e endereços que você mudou nesta tela e consulta a Receita de novo. Voltar mesmo assim?",
                  )
                )
                  onStep(2);
              }}
              disabled={checking}
            >
              Voltar
            </Button>
            <Button onClick={() => onStep(4)} disabled={checking || creatable.length === 0}>
              Continuar com {creatable.length} loja(s)
            </Button>
          </div>
        </>
      )}

      {/* Passo 4: contato e criação */}
      {step === 4 && (
        <>
          {hasOutcomes && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold" style={{ fontFamily: "var(--font-display)" }}>
                {creating ? "Criando as lojas…" : `Rede ${network.name}`}
              </h2>
              <p className="text-sm font-medium" aria-live="polite">
                {creating && (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                    Criando {Math.min(Object.keys(outcomes).length + 1, sendTotal)} de {sendTotal}… não feche a aba.{" "}
                  </>
                )}
                {summary.created} criada(s) · {summary.already} já estava(m) na rede · {summary.failed} não criada(s).
              </p>
              {createError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{createError}</p>}
              <ul className="divide-y rounded-lg border border-[#e5e5e5] bg-white text-sm">
                {rows
                  .filter((r) => outcomes[r.cnpj])
                  .map((r) => (
                    <OutcomeItem key={r.cnpj} row={r} outcome={outcomes[r.cnpj]} />
                  ))}
              </ul>
              {!creating && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() =>
                      onOpenNetwork(network.organizationId, {
                        openWaiver: true,
                        storeIds: Object.values(outcomes).flatMap((o) => (o.status === "CREATED" ? [o.storeId] : [])),
                      })
                    }
                  >
                    Semana sem taxa para as lojas novas
                  </Button>
                  <Button variant="outline" onClick={() => onOpenNetwork(network.organizationId)}>
                    Ver a rede
                  </Button>
                </div>
              )}
            </div>
          )}

          {!creating && (creatable.length > 0 || !hasOutcomes) && (
            <div className="rounded-lg border border-[#e5e5e5] bg-white p-4 space-y-3">
              <h2 className="font-semibold">Para onde vão os avisos das lojas</h2>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={useOwnerContact}
                  disabled={ownerMissing.length > 0}
                  onChange={(e) => setCopyOwner(e.target.checked)}
                />
                Usar o e-mail e o celular do dono em todas as lojas
              </label>
              {ownerContact && ownerMissing.length === 0 && (
                <p className="text-sm text-neutral-700">
                  {ownerContact.email} · {ownerContact.phone}. Confirmação de presença, candidatos e pagamentos das {creatable.length}{" "}
                  lojas chegam neste e-mail e neste WhatsApp.
                </p>
              )}
              {ownerMissing.length > 0 && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  O dono não tem {ownerMissing.join(" nem ")} no cadastro. Digite o contato das lojas abaixo ou cadastre o dele em
                  Empresas e volte aqui.
                </p>
              )}
              {!ownerContact && lookup.isFetching && (
                <p className="text-xs text-neutral-500">Conferindo o contato do dono…</p>
              )}
              {!ownerContact && !lookup.isFetching && copyOwner && (
                <p className="text-xs text-amber-700">
                  Não consegui ler o contato do dono aqui. Confira o e-mail e o celular dele em Empresas antes de criar.
                </p>
              )}
              {!useOwnerContact && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="contato-email">E-mail das lojas</Label>
                    <Input id="contato-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="contato-phone">Celular com DDD</Label>
                    <Input id="contato-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                </div>
              )}
              <ul className="list-disc pl-5 text-sm text-neutral-700 space-y-1">
                <li>
                  {creatable.length} lojas novas na rede {network.name}, com o CNPJ e o endereço de cada uma.
                </li>
                <li>Todas no plano Grátis, sem login próprio: o dono entra em cada uma pelo “Entrar na loja”.</li>
                <li>Nada é enviado ao dono nem às lojas. Avise o dono você mesmo.</li>
                <li>Loja criada não se apaga pelo painel.</li>
              </ul>
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Deixe esta aba aberta até terminar (cerca de {Math.max(1, Math.ceil(creatable.length / 15))} minuto(s)). Se fechar no meio,
                abra a rede e crie de novo: as lojas que já existem aparecem como “Já estava na rede”, sem duplicar.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => onStep(3)}>
                  {hasOutcomes ? "Voltar à conferência" : "Voltar"}
                </Button>
                <Button onClick={() => runCreate(creatable)} disabled={creatable.length === 0 || !contactOk}>
                  {hasOutcomes ? `Tentar de novo (${creatable.length})` : `Criar ${creatable.length} loja(s)`}
                </Button>
              </div>
              {!contactOk && <p className="text-xs text-red-600">Informe e-mail e celular com DDD.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ReviewRow({
  row,
  duplicateName,
  created,
  onInclude,
  onDraft,
  onRecheck,
}: {
  row: CheckRow;
  duplicateName: boolean;
  created: boolean;
  onInclude: (v: boolean) => void;
  onDraft: (c: Partial<UnitDraft>) => void;
  onRecheck: () => void;
}) {
  const busy = row.state === "queued" || row.state === "checking";
  const blocked = isBlocked(row);
  const missing = row.state === "done" && !blocked ? missingUnitFields(row.draft) : [];
  // Os avisos vêm congelados da consulta: "endereço incompleto" some quando a equipe completa os campos.
  const visibleIssues = (row.check?.issues ?? []).filter(
    (i) => !(i.code === "ADDRESS_INCOMPLETE" && row.state === "done" && missing.length === 0),
  );
  const ready = row.state === "done" && !blocked && missing.length === 0 && visibleIssues.length === 0;
  const tradeName = row.check?.receita?.tradeName?.trim();
  const cell = (field: keyof UnitDraft, width: string) => (
    <TableCell>
      <Input
        aria-label={`${UNIT_FIELD_LABEL[field] ?? field} ${formatCnpj(row.cnpj)}`}
        className={`h-8 ${width} ${missing.includes(field) && row.include ? "border-red-400" : ""}`}
        value={row.draft[field]}
        disabled={busy || blocked}
        maxLength={field === "uf" ? 2 : undefined}
        onChange={(e) => onDraft({ [field]: e.target.value } as Partial<UnitDraft>)}
      />
      {field === "name" && tradeName && <p className="text-xs text-neutral-500 mt-1">Na Receita: {tradeName}</p>}
    </TableCell>
  );

  return (
    <TableRow className={blocked ? "bg-red-50/50" : undefined}>
      <TableCell>
        <input
          type="checkbox"
          aria-label={`Criar ${formatCnpj(row.cnpj)}`}
          checked={row.include}
          disabled={busy || blocked || created}
          onChange={(e) => onInclude(e.target.checked)}
        />
      </TableCell>
      <TableCell className="min-w-[210px]">
        <p className="tabular-nums font-medium">{formatCnpj(row.cnpj)}</p>
        <div className="flex flex-wrap items-center gap-1 mt-1">
          {busy && (
            <Badge variant="muted">
              <Loader2 className="w-3 h-3 animate-spin mr-1" />
              {row.state === "queued" ? "Na fila" : "Consultando…"}
            </Badge>
          )}
          {row.state === "failed" && <Badge variant="destructive">Falhou</Badge>}
          {ready && <Badge variant="success">Pronta</Badge>}
          {visibleIssues.map((i) => (
            <Badge key={i.code} variant={i.severity === "BLOCK" ? "destructive" : "warning"} title={i.message}>
              {ISSUE_LABEL[i.code] ?? i.code}
            </Badge>
          ))}
          {created && <Badge variant="muted">Já criada</Badge>}
          {duplicateName && row.include && (
            <Badge variant="destructive" title="Dê nomes diferentes: o dono escolhe a loja pelo nome.">
              Nome repetido
            </Badge>
          )}
          {missing.length > 0 && (
            <Badge variant="destructive" title="Preencha os campos em vermelho">
              Faltam: {missing.map((m) => UNIT_FIELD_LABEL[m]).join(", ")}
            </Badge>
          )}
        </div>
        {visibleIssues.map((i) => (
          <p key={i.code} className="text-xs text-neutral-500 mt-1 max-w-[260px]">
            {humanizeIssueMessage(i.message)}
          </p>
        ))}
        {row.error && <p className="text-xs text-red-700 mt-1 max-w-[260px]">{row.error}</p>}
        {(row.state === "done" || row.state === "failed") && (
          <Button size="sm" variant="ghost" className="mt-1 px-2" onClick={onRecheck}>
            <RefreshCw className="w-3 h-3 mr-1" />
            Consultar de novo
          </Button>
        )}
      </TableCell>
      {cell("name", "w-[220px]")}
      {cell("zipCode", "w-[100px]")}
      {cell("street", "w-[200px]")}
      {cell("number", "w-[70px]")}
      {cell("complement", "w-[110px]")}
      {cell("neighborhood", "w-[150px]")}
      {cell("city", "w-[140px]")}
      {cell("uf", "w-[56px]")}
    </TableRow>
  );
}

function OutcomeItem({ row, outcome }: { row: CheckRow; outcome: Outcome }) {
  const label = row.draft.name || formatCnpj(row.cnpj);
  return (
    <li className="px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="flex-1">
          {label} <span className="text-neutral-500 tabular-nums">· {formatCnpj(row.cnpj)}</span>
        </span>
        {outcome.status === "CREATED" && <Badge variant="success">Criada</Badge>}
        {outcome.status === "ALREADY_IN_NETWORK" && <Badge variant="muted">Já estava na rede</Badge>}
        {outcome.status === "FAILED" && <Badge variant="destructive">Falhou</Badge>}
        {outcome.status === "NOT_SENT" && <Badge variant="warning">Não enviada</Badge>}
      </div>
      {outcome.status === "CREATED" && outcome.warnings.length > 0 && (
        <p className="text-xs text-amber-700 mt-1">
          Avisos: {outcome.warnings.map((w) => GEOCODING_WARNING[w] ?? w).join(" · ")}
        </p>
      )}
      {outcome.status === "FAILED" && (
        <p className="text-xs text-red-700 mt-1">
          {describeFailure({
            status: null,
            code: outcome.error.code,
            message: outcome.error.message,
            fields: outcome.error.fields ?? [],
            fieldMessages: {},
          })}{" "}
          {unitErrorHint(outcome.error.code)}
        </p>
      )}
      {outcome.status === "NOT_SENT" && (
        <p className="text-xs text-amber-700 mt-1">O envio parou antes desta loja. Repita: não duplica.</p>
      )}
    </li>
  );
}

const GEOCODING_WARNING: Record<string, string> = {
  LOOKUP_UNAVAILABLE: "Receita fora do ar na hora (dados vieram da tela)",
  GEOCODING_FAILED: "Não achamos o ponto no mapa; a loja usa a cidade",
  CITY_NOT_FOUND: "Cidade fora da lista da Freela",
  AUDIT_NOT_RECORDED: "A trilha de auditoria não foi gravada",
};
