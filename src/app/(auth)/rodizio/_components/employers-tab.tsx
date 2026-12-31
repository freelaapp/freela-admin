"use client";

import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/modules/auth/application/use-auth";
import {
  useCreateRotationSplit,
  useRevokeRotationSplit,
  useRotationEmployers,
  useRotationReleases,
} from "@/modules/admin/application/use-rotation";
import { employerKindLine, employerSumsLine } from "@/modules/admin/application/rotation-presentation";
import { ReasonDialog } from "./reason-dialog";

type Marking =
  | { kind: "mark"; contractorId: string; name: string; networkKey: string }
  | { kind: "unmark"; splitId: string; name: string };

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-[#e5e5e5] bg-white p-3">
      <h3 className="text-sm font-semibold text-[#1d1d1b]">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-[#737373]">{hint}</p>}
      <div className="mt-2 space-y-1.5 text-xs text-[#1d1d1b]">{children}</div>
    </section>
  );
}

/**
 * Aba "Empregadores" (T23): como as lojas somam em empresas e o que a pessoa do suporte precisa
 * conferir antes de ligar (divergências de CNPJ, redes com mais de uma raiz, mesma raiz em mais de
 * uma empresa, marcas sem efeito, pares de CPF). Marcar a loja como "conta separada" é só do
 * super-admin, com motivo.
 */
export function EmployersTab() {
  const { isSuperAdmin } = useAuth();
  const query = useRotationEmployers();
  const releases = useRotationReleases();
  const create = useCreateRotationSplit();
  const revoke = useRevokeRotationSplit();
  const [marking, setMarking] = useState<Marking | null>(null);

  if (query.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-neutral-400" aria-label="Carregando" />;
  if (query.isError || !query.data) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-red-600">Não foi possível carregar os empregadores.</span>
        <Button variant="outline" size="sm" onClick={() => query.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  const d = query.data;
  const splitOf = (contractorId: string) => d.splits.find((s) => s.contractorId === contractorId);
  const activeInNetwork = (networkKey: string) =>
    (releases.data ?? []).filter((r) => r.employerGroup.key === networkKey).length;

  const nothing =
    d.groups.length +
      d.divergences.length +
      d.networksWithoutCnpj.length +
      d.networksWithManyRoots.length +
      d.rootInManyEmployers.length +
      d.ineffectiveSplits.length +
      d.sameCpfPairs.length ===
    0;

  return (
    <div className="space-y-3">
      <p className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#737373]">
        Como a empresa soma: lojas da mesma rede somam, salvo a conta marcada como separada. Lojas soltas com o
        mesmo CNPJ raiz também somam. Sem CNPJ nem rede, conta o cadastro.
      </p>
      {nothing && <p className="text-sm text-[#737373]">Nada a conferir agora.</p>}

      {d.groups.length > 0 && (
        <Section title="Lojas que somam" hint="Grupos com mais de uma loja no mesmo limite.">
          {d.groups.map((g) => (
            <div key={g.employerGroup.key}>
              <p className="font-medium">{employerKindLine(g.employerGroup)}</p>
              <p className="text-[#737373]">{employerSumsLine(g.employerGroup)}</p>
            </div>
          ))}
        </Section>
      )}

      {d.networksWithManyRoots.length > 0 && (
        <Section
          title="Redes com mais de uma raiz de CNPJ"
          hint="Franquias dentro da rede. Marcar como conta separada tira a loja da soma da rede."
        >
          {d.networksWithManyRoots.map((n) => (
            <div key={n.organizationId} className="rounded-md border border-[#f0f0f0] p-2">
              <p className="font-medium">{n.name}</p>
              <ul className="mt-1 space-y-1">
                {n.stores.map((s) => {
                  const split = splitOf(s.contractorId);
                  return (
                    <li key={s.contractorId} className="flex flex-wrap items-center gap-2">
                      <span>
                        {s.name} · raiz {s.cnpjRoot ?? "sem CNPJ"}
                      </span>
                      {s.separated && <span className="rounded-full bg-[#f7f7f7] px-2 py-0.5 text-[11px]">Conta separada</span>}
                      {isSuperAdmin && s.separated && split && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 sm:min-h-0"
                          onClick={() => setMarking({ kind: "unmark", splitId: split.id, name: s.name })}
                        >
                          Desfazer marca
                        </Button>
                      )}
                      {isSuperAdmin && !s.separated && s.canSeparate && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11 sm:min-h-0"
                          onClick={() =>
                            setMarking({ kind: "mark", contractorId: s.contractorId, name: s.name, networkKey: n.networkKey })
                          }
                        >
                          Marcar como conta separada
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Section>
      )}

      {d.divergences.length > 0 && (
        <Section title="Divergências de CNPJ" hint="Cadastros em que as fontes de CNPJ têm raízes diferentes.">
          {d.divergences.map((x) => (
            <p key={x.contractorId}>
              <span className="font-medium">{x.name}</span> · cadastro da empresa {x.contractorCnpj ?? "—"} · documento{" "}
              {x.contractorDocument ?? "—"} · loja {x.storeCnpj ?? "—"}
            </p>
          ))}
        </Section>
      )}

      {d.rootInManyEmployers.length > 0 && (
        <Section title="Mesma raiz em mais de uma empresa" hint="Pode ser legítimo. Confira antes de ligar.">
          {d.rootInManyEmployers.map((r) => (
            <div key={r.cnpjRoot}>
              <p className="font-medium">Raiz {r.cnpjRoot}</p>
              <ul className="list-disc pl-5 text-[#737373]">
                {r.keys.map((k) => (
                  <li key={k.key}>{k.stores.map((s) => s.name).join(", ")}</li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      )}

      {d.networksWithoutCnpj.length > 0 && (
        <Section title="Redes sem CNPJ da matriz" hint="Somam pela rede, não pelo CNPJ.">
          {d.networksWithoutCnpj.map((n) => (
            <p key={n.organizationId}>
              <span className="font-medium">{n.name}</span> · {n.stores} {n.stores === 1 ? "loja" : "lojas"}
            </p>
          ))}
        </Section>
      )}

      {d.ineffectiveSplits.length > 0 && (
        <Section title="Marcas sem efeito" hint="A loja já não se qualifica como conta separada.">
          {d.ineffectiveSplits.map((s) => (
            <p key={s.splitId}>
              <span className="font-medium">{s.name}</span> · {s.reason}
            </p>
          ))}
        </Section>
      )}

      {d.sameCpfPairs.length > 0 && (
        <Section title="Mesmo CPF em contas soltas" hint="Não somam nesta fase. O CPF não é mostrado.">
          {d.sameCpfPairs.map((p, i) => (
            <p key={i}>{p.stores.map((s) => s.name).join(" · ")}</p>
          ))}
        </Section>
      )}

      {marking?.kind === "mark" && (
        <ReasonDialog
          title={`Marcar ${marking.name} como conta separada?`}
          description="A loja deixa de somar com a rede e passa a ter limite próprio."
          notice={(() => {
            const n = activeInNetwork(marking.networkKey);
            return n > 0
              ? `Há ${n} ${n === 1 ? "liberação ativa" : "liberações ativas"} desta rede que deixam de cobrir esta loja.`
              : null;
          })()}
          confirmLabel="Marcar como conta separada"
          isSuperAdmin={isSuperAdmin}
          submit={async (reason) => {
            const out = await create.mutateAsync({ contractorId: marking.contractorId, reason });
            toast.success(
              out.activeReleasesInNetwork
                ? `${marking.name} marcada como conta separada. ${out.activeReleasesInNetwork} liberação(ões) da rede deixam de cobrir esta loja.`
                : `${marking.name} marcada como conta separada.`,
            );
          }}
          onClose={() => setMarking(null)}
        />
      )}
      {marking?.kind === "unmark" && (
        <ReasonDialog
          title={`Desfazer a marca de ${marking.name}?`}
          description="A loja volta a somar com a rede."
          confirmLabel="Desfazer marca"
          isSuperAdmin={isSuperAdmin}
          submit={async (reason) => {
            await revoke.mutateAsync({ id: marking.splitId, reason });
            toast.success("Marca desfeita. A loja volta a somar com a rede.");
          }}
          onClose={() => setMarking(null)}
        />
      )}
    </div>
  );
}
