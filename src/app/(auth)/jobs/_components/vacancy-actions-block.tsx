"use client";

import Link from "next/link";
import { ExternalLink, MapPin, MessageCircle, Phone } from "lucide-react";

import { useSupportChecklist } from "@/modules/admin/application/use-support-checklist";
import type { VacancyItem } from "@/modules/admin/infrastructure/admin-api";

import { CHECKLIST_FAILED, ReadFailure } from "./read-failure";
import { calcularJanela, type SupportAction } from "./support-actions";
import { resolverPendenciasRevistas, vagaRevistaDe } from "./support-actions-revistas";
import { montarMensagem, whatsappLink } from "./support-messages";
import type { VacancyBucket } from "./vacancy-bucket";

/**
 * Bloco "O que fazer agora" do detalhe da vaga (lote da reunião de 30/11; telas.md a.2 bloco 6 e
 * b.0 regra 6, P10): as MESMAS ações do painel (Urgente e Atenção; as sem nível ficam só na gaveta),
 * com o botão de cada uma. Só com o bloco operacional da API (`ops`); sem ele, não aparece.
 */

const BTN =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[#e5e5e5] bg-white px-3 text-xs font-semibold text-[#1d1d1b] transition-colors hover:bg-[#f7f7f7] sm:min-h-8";

function Botao({
  acao,
  freelancerTelefone,
  contratanteTelefone,
  contexto,
}: {
  acao: SupportAction;
  freelancerTelefone: string | null;
  contratanteTelefone: string | null;
  contexto: { cargo: string; empresa: string; data: string; turno: string; freelancer: string; contato: string };
}) {
  const a = acao.atalho;
  if (a === "whatsappFreelancer" || a === "whatsappContratante") {
    const paraFreela = a === "whatsappFreelancer";
    // O bloco só existe com as ações revistas: usa o texto revisto quando há.
    const link = whatsappLink(
      paraFreela ? freelancerTelefone : contratanteTelefone,
      montarMensagem(acao.id, contexto, { revista: true }),
    );
    if (!link) return null;
    return (
      <a href={link} target="_blank" rel="noopener noreferrer" className={BTN}>
        <MessageCircle className="h-3.5 w-3.5" aria-hidden />
        {paraFreela ? "WhatsApp do freelancer" : "WhatsApp do contratante"}
      </a>
    );
  }
  if (a === "ligarFreelancer" || a === "ligarContratante") {
    const tel = a === "ligarFreelancer" ? freelancerTelefone : contratanteTelefone;
    if (!tel) return null;
    return (
      <a href={`tel:${tel}`} className={BTN}>
        <Phone className="h-3.5 w-3.5" aria-hidden />
        {a === "ligarFreelancer" ? "Ligar para o freelancer" : "Ligar para o contratante"}
      </a>
    );
  }
  if ((a === "acharNoMapa" || a === "decidirPresenca") && acao.href) {
    return (
      <Link href={acao.href} className={BTN}>
        {a === "acharNoMapa" ? <MapPin className="h-3.5 w-3.5" aria-hidden /> : <ExternalLink className="h-3.5 w-3.5" aria-hidden />}
        {acao.rotuloAtalho ?? (a === "acharNoMapa" ? "Achar freelancers no mapa" : "Decidir a presença")}
      </Link>
    );
  }
  // Reenviar no grupo e as cobranças ficam no painel (gaveta) e nas seções do próprio modal.
  return null;
}

export function VacancyActionsBlock({
  vacancy,
  bucket,
  financeiro,
  quemTicou,
  dia,
  freelancerTelefone,
  contratanteTelefone,
  contexto,
}: {
  vacancy: VacancyItem;
  bucket: VacancyBucket;
  financeiro: boolean;
  quemTicou: string | null;
  /** Dia da vaga ("AAAA-MM-DD"), para o link do mapa. */
  dia: string | null;
  freelancerTelefone: string | null;
  contratanteTelefone: string | null;
  contexto: { cargo: string; empresa: string; data: string; turno: string; freelancer: string; contato: string };
}) {
  const checklist = useSupportChecklist(quemTicou, undefined, [vacancy.id]);
  const revista = vagaRevistaDe(vacancy);
  if (!revista) return null;
  const agora = Date.now();
  const p = resolverPendenciasRevistas(
    revista,
    bucket,
    calcularJanela(vacancy, agora),
    (actionId) => checklist.tique(vacancy.id, actionId),
    agora,
    { financeiro, dia },
  );
  const linhas = [...p.criticasPendentes, ...p.atencaoPendentes];

  return (
    <section
      data-testid="o-que-fazer-agora"
      aria-labelledby="o-que-fazer-agora-titulo"
      className="rounded-lg border border-[#e5e5e5] bg-white p-3"
    >
      <h3 id="o-que-fazer-agora-titulo" className="text-xs font-semibold uppercase tracking-wide text-[#737373]">
        O que fazer agora
      </h3>
      {checklist.falhou && <ReadFailure text={CHECKLIST_FAILED} onRetry={checklist.tentarDeNovo} />}
      {linhas.length === 0 ? (
        <p className="mt-1 text-sm text-[#525252]">Nada pendente agora.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {linhas.map((acao) => {
            const urgente = acao.nivel === "urgente";
            return (
              <li key={acao.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`rounded-full px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white ${
                    urgente ? "bg-[#DC2626]" : "bg-[#B45309]"
                  }`}
                >
                  {urgente ? "urgente" : "atenção"}
                </span>
                {/* No celular o rótulo ocupa a linha inteira e o botão desce: lado a lado, o texto quebrava palavra por palavra. */}
                <span className="min-w-0 basis-full font-medium text-[#1d1d1b] sm:basis-0 sm:flex-1">{acao.label}</span>
                <Botao
                  acao={acao}
                  freelancerTelefone={freelancerTelefone}
                  contratanteTelefone={contratanteTelefone}
                  contexto={contexto}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
