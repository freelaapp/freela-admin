"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Copy,
  Download,
  FileWarning,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  User,
  Users,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ChoicePills } from "@/components/ui/choice-pills";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import {
  useAdminFixedJobs,
  useFixedJobApplication,
  useFixedJobApplications,
  useFixedJobKanban,
  useMoveFixedJobApplication,
  useRunFixedJobMatchScore,
  useSetFixedJobApplicationStatus,
} from "@/modules/admin/application/use-admin-fixed-jobs";
import type {
  FixedJobAdminApplication,
  FixedJobApplicationRow,
  FixedJobApplicationStatus,
  FixedJobKanbanCard,
  FixedJobKanbanStage,
  FixedJobProfessionalCurriculum,
} from "@/modules/admin/infrastructure/fixed-jobs-api";
import { ScoreBreakdown, SelectionKanban } from "./_components/selection-kanban";
import { stageTitle } from "./_components/kanban-helpers";
import { formatInstantDate } from "@/lib/date.utils";
import { buildFixedJobLink } from "@/modules/admin/infrastructure/referral-link";
import { PainelAlcance } from "./_components/painel-alcance";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useDebounced } from "@/modules/shared/application/use-debounced";

/** O que a lista e o quadro têm em comum (a lista não traz currículo nem vídeo). */
type AnyApplication = FixedJobAdminApplication | FixedJobKanbanCard | FixedJobApplicationRow;

/** Um card do kanban tem os campos de score; uma candidatura da aba Lista não tem. */
function isKanbanCard(
  application: AnyApplication,
): application is FixedJobKanbanCard {
  return "matchScore" in application;
}

// ---------------------------------------------------------------------------
// Currículo profissional (readonly) — portado do web `FreelancerCurriculumReadonly`
// ---------------------------------------------------------------------------

function parseCurriculum(raw: unknown): FixedJobProfessionalCurriculum | null {
  if (raw == null || typeof raw !== "object") return null;
  return raw as FixedJobProfessionalCurriculum;
}

function CurriculumReadonly({ curriculum }: { curriculum: unknown }) {
  const c = parseCurriculum(curriculum);
  const experiences = (c?.experiences ?? []).filter(
    (e) =>
      String(e?.workplace ?? "").trim() ||
      String(e?.role ?? "").trim() ||
      String(e?.durationLabel ?? "").trim(),
  );
  const courses = (c?.courses ?? []).filter((row) => {
    const y = row?.completionYear;
    const yearStr = y != null && String(y).trim() !== "" ? String(y).trim() : "";
    return (
      String(row?.title ?? "").trim() ||
      String(row?.durationLabel ?? "").trim() ||
      yearStr.length > 0
    );
  });
  const skills = c?.skills?.trim() ?? "";
  const edge = c?.competitiveEdge?.trim() ?? "";

  const isEmpty = experiences.length === 0 && courses.length === 0 && !skills && !edge;

  if (isEmpty) {
    return (
      <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-4">
        <p className="text-[13px] font-bold text-[#1d1d1b]">Currículo profissional</p>
        <p className="mt-1 text-[12px] text-[#737373]">
          Este freelancer ainda não preencheu o currículo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-[13px] font-bold text-[#1d1d1b]">Currículo profissional</p>

      {experiences.length > 0 ? (
        <div className="space-y-3">
          <p className="text-[12px] font-semibold text-[#737373]">Experiência profissional</p>
          <ul className="space-y-3">
            {experiences.map((e, i) => (
              <li
                key={`${e.workplace}-${e.role}-${i}`}
                className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-3 py-2.5 text-[12px] text-[#4a4a48]"
              >
                <p className="font-semibold text-[#1d1d1b]">Experiência {i + 1}</p>
                <p className="mt-1">
                  <span className="text-[#a3a3a3]">Local: </span>
                  {e.workplace?.trim() || "—"}
                </p>
                <p>
                  <span className="text-[#a3a3a3]">Função: </span>
                  {e.role?.trim() || "—"}
                </p>
                <p>
                  <span className="text-[#a3a3a3]">Tempo de serviço: </span>
                  {e.durationLabel?.trim() || "—"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {courses.length > 0 ? (
        <div className="space-y-3">
          <p className="text-[12px] font-semibold text-[#737373]">Cursos</p>
          <ul className="space-y-3">
            {courses.map((row, i) => (
              <li
                key={`${row.title}-${i}`}
                className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-3 py-2.5 text-[12px] text-[#4a4a48]"
              >
                <p className="font-semibold text-[#1d1d1b]">Curso {i + 1}</p>
                <p className="mt-1">
                  <span className="text-[#a3a3a3]">Qual curso: </span>
                  {row.title?.trim() || "—"}
                </p>
                <p>
                  <span className="text-[#a3a3a3]">Tempo de curso: </span>
                  {row.durationLabel?.trim() || "—"}
                </p>
                <p>
                  <span className="text-[#a3a3a3]">Ano de conclusão: </span>
                  {row.completionYear != null && String(row.completionYear).trim() !== ""
                    ? String(row.completionYear)
                    : "—"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {skills ? (
        <div className="space-y-1.5">
          <p className="text-[12px] font-semibold text-[#737373]">Habilidades</p>
          <p className="whitespace-pre-wrap rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-3 py-2.5 text-[12px] leading-relaxed text-[#4a4a48]">
            {skills}
          </p>
        </div>
      ) : null}

      {edge ? (
        <div className="space-y-1.5">
          <p className="text-[12px] font-semibold text-[#737373]">Diferencial competitivo</p>
          <p className="whitespace-pre-wrap rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-3 py-2.5 text-[12px] leading-relaxed text-[#4a4a48]">
            {edge}
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vídeo de apresentação (readonly) — HTML5 <video controls>
// ---------------------------------------------------------------------------

function PresentationVideo({ videoUrl }: { videoUrl: string | null | undefined }) {
  const url = videoUrl?.trim() ?? "";
  return (
    <div className="rounded-2xl border border-[#e5e5e5] bg-white p-4">
      <div className="mb-3 flex items-center gap-2">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-[#c97b0e]">
          <Video size={16} aria-hidden />
        </div>
        <h3 className="text-[15px] font-bold text-[#1d1d1b]">Vídeo de apresentação</h3>
      </div>
      {url ? (
        <video
          src={url}
          controls
          playsInline
          className="aspect-video max-h-[280px] w-full rounded-xl bg-black object-contain ring-1 ring-[#e5e5e5]"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#e5e5e5] bg-[#f7f7f7] py-10 text-center">
          <Video size={28} className="text-[#d4d4d4]" aria-hidden />
          <p className="text-[13px] text-[#737373]">
            Este freelancer ainda não enviou um vídeo de apresentação.
          </p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

function Avatar({ name, url, size = 64 }: { name: string; url: string | null; size?: number }) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eca826] font-bold text-white"
      style={{ width: size, height: size, fontSize: size / 3 }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="size-full rounded-full object-cover" />
      ) : (
        initials || <User size={size / 2} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Perfil do candidato (dialog)
// ---------------------------------------------------------------------------

function ProfileDialog({
  application,
  open,
  onOpenChange,
  onChangeStatus,
  isPending,
}: {
  application: AnyApplication | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChangeStatus: (application: AnyApplication, status: FixedJobApplicationStatus) => void;
  isPending: boolean;
}) {
  // A linha da lista só diz SE há currículo e vídeo: o conteúdo vem agora, ao abrir.
  const fromList = !!application?.provider && "hasCurriculum" in application.provider;
  const detail = useFixedJobApplication(fromList ? application.id : null);
  if (!application) return null;
  const provider = fromList
    ? (detail.data?.provider ?? null)
    : (application.provider as FixedJobAdminApplication["provider"]);
  const waiting = fromList && detail.isLoading;
  // Prefere o currículo do perfil global; cai para o snapshot da candidatura
  // quando o provider não está anexado (providerGlobalId nulo).
  const curriculum = provider?.professionalCurriculum ?? application.curriculumSnapshot;
  const isRejected = application.status === "REJECTED";
  // Só um card aberto a partir do kanban tem score de compatibilidade — a aba
  // Lista usa `FixedJobAdminApplication`, que não passou pelo cálculo.
  const kanbanCard = isKanbanCard(application) ? application : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogClose onClick={() => onOpenChange(false)} />
        <DialogHeader>
          <DialogTitle>Perfil do candidato</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar name={application.applicantName} url={application.provider?.avatarUrl ?? null} />
            <div className="min-w-0">
              <p className="truncate text-[16px] font-bold text-[#1d1d1b]">
                {application.applicantName || "—"}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-[#737373]">
                <Mail size={13} className="shrink-0 text-[#a3a3a3]" />
                {application.applicantEmail || "Sem e-mail"}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-[#737373]">
                <Phone size={13} className="shrink-0 text-[#a3a3a3]" />
                {application.applicantPhone || "Sem telefone"}
              </p>
            </div>
          </div>

          {kanbanCard ? (
            <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] font-semibold text-[#737373]">
                  Compatibilidade{kanbanCard.matchScore != null ? `: ${kanbanCard.matchScore}%` : ""}
                </p>
                {kanbanCard.needsManualReview ? (
                  <Badge
                    variant="warning"
                    title="Currículo só em PDF — revisar à mão. É pontuado, mas nunca promovido automaticamente."
                    className="inline-flex items-center gap-1"
                  >
                    <FileWarning size={11} aria-hidden />
                    Revisar à mão
                  </Badge>
                ) : null}
              </div>
              <ScoreBreakdown card={kanbanCard} bordered={false} />
            </div>
          ) : null}

          {application.message ? (
            <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-3">
              <p className="text-[12px] font-semibold text-[#737373]">Mensagem</p>
              <p className="mt-1 whitespace-pre-wrap text-[13px] text-[#1d1d1b]">
                {application.message}
              </p>
            </div>
          ) : null}

          {waiting ? (
            <p role="status" className="text-sm text-[#737373]">
              Carregando currículo e vídeo…
            </p>
          ) : fromList && detail.isError ? (
            <div role="alert" className="text-sm text-red-700">
              <p>Não conseguimos trazer o currículo e o vídeo.</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => detail.refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : (
            <>
              <PresentationVideo videoUrl={provider?.presentationVideoUrl} />
              <CurriculumReadonly curriculum={curriculum} />
            </>
          )}

          <div className="flex flex-wrap gap-2 border-t border-[#e5e5e5] pt-4">
            {application.curriculumPdfUrl ? (
              <a
                href={application.curriculumPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-[#e5e5e5] bg-white px-3 text-sm font-medium text-[#1d1d1b] transition-colors hover:bg-[#f7f7f7]"
              >
                <Download size={15} />
                Baixar PDF
              </a>
            ) : null}
            {isRejected ? (
              <Button
                variant="outline"
                onClick={() => onChangeStatus(application, "ACTIVE")}
                disabled={isPending}
              >
                <RotateCcw size={15} />
                Reativar
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => onChangeStatus(application, "REJECTED")}
                disabled={isPending}
                className="text-red-700 hover:text-red-800"
              >
                <X size={15} />
                Recusar
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Card do candidato
// ---------------------------------------------------------------------------

function ApplicationCard({
  application,
  onOpenProfile,
  onChangeStatus,
  isPending,
}: {
  application: FixedJobApplicationRow;
  onOpenProfile: (application: AnyApplication) => void;
  onChangeStatus: (application: AnyApplication, status: FixedJobApplicationStatus) => void;
  isPending: boolean;
}) {
  const isRejected = application.status === "REJECTED";
  return (
    <div className="rounded-xl border border-[#e5e5e5] bg-white p-4">
      <div className="flex items-start gap-3">
        <Avatar name={application.applicantName} url={application.provider?.avatarUrl ?? null} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <strong className="text-sm text-[#1d1d1b]">{application.applicantName}</strong>
              <Badge variant={isRejected ? "destructive" : "success"}>
                {isRejected ? "Negado" : "Ativo"}
              </Badge>
            </div>
            <span className="text-xs text-[#a3a3a3]">{formatInstantDate(application.createdAt)}</span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#737373]">
            <span className="inline-flex items-center gap-1">
              <Mail size={13} className="text-[#a3a3a3]" />
              {application.applicantEmail || "Sem e-mail"}
            </span>
            <span className="text-[#d4d4d4]">•</span>
            <span className="inline-flex items-center gap-1">
              <Phone size={13} className="text-[#a3a3a3]" />
              {application.applicantPhone || "Sem telefone"}
            </span>
          </p>
          {application.message ? (
            <p className="mt-2 line-clamp-3 text-sm text-[#4a4a48]">{application.message}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenProfile(application)}>
              <User size={15} />
              Ver perfil
            </Button>
            {application.curriculumPdfUrl ? (
              <a
                href={application.curriculumPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-2 rounded-md border border-[#e5e5e5] bg-white px-3 text-xs font-medium text-[#1d1d1b] transition-colors hover:bg-[#f7f7f7]"
              >
                <Download size={14} />
                Baixar PDF
              </a>
            ) : null}
            {isRejected ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onChangeStatus(application, "ACTIVE")}
                disabled={isPending}
              >
                <RotateCcw size={15} />
                Reativar
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onChangeStatus(application, "REJECTED")}
                disabled={isPending}
                className="text-red-700 hover:text-red-800"
              >
                <X size={15} />
                Recusar
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

/** Filtro de status da aba Lista. */
type ListaFiltro = "todos" | "ativos" | "negados";

export default function VagaFixaCandidatosPage() {
  const params = useParams<{ id: string }>();
  const postId = params?.id ?? "";

  // Mesma guarda da listagem: esta página expõe currículo, telefone e e-mail dos
  // candidatos, então não pode ficar acessível por URL direta a quem não tem a
  // área liberada.
  const { isChecking, allowed } = useAreaGuard("FIXED_JOBS");

  // O cabeçalho (título/empresa/local) reaproveita a listagem admin já existente.
  const { data: posts } = useAdminFixedJobs();
  const post = useMemo(() => posts?.find((p) => p.id === postId) ?? null, [posts, postId]);

  const statusMutation = useSetFixedJobApplicationStatus(postId);

  // Kanban de seleção (visão default): board por etapa + score de compatibilidade determinístico.
  const [modo, setModo] = useState<"kanban" | "lista">("kanban");
  const kanbanQuery = useFixedJobKanban(postId);
  const moveMutation = useMoveFixedJobApplication(postId);
  const matchScoreMutation = useRunFixedJobMatchScore(postId);

  const [profileApplication, setProfileApplication] = useState<AnyApplication | null>(null);

  // Aba Lista: a situação e a busca (só pelo nome) vão para o banco, em páginas.
  const [listaFiltro, setListaFiltro] = useState<ListaFiltro>("ativos");
  const [listaBusca, setListaBusca] = useState("");
  const listaTermo = useDebounced(listaBusca.trim(), 400);
  const lista = useFixedJobApplications(
    postId,
    {
      status: listaFiltro === "todos" ? undefined : listaFiltro === "ativos" ? "ACTIVE" : "REJECTED",
      q: listaTermo || undefined,
    },
    modo === "lista",
  );

  function moveCard(card: FixedJobKanbanCard, stage: FixedJobKanbanStage) {
    const destino = stageTitle(kanbanQuery.data, stage);
    moveMutation.mutate(
      { applicationId: card.id, stage },
      {
        onSuccess: () => toast.success(`${card.applicantName} movido(a) para "${destino}".`),
        onError: () => toast.error("Não foi possível mover o candidato."),
      },
    );
  }

  function calculateMatchScore() {
    matchScoreMutation.mutate(
      { postId },
      {
        onSuccess: (report) => {
          if (report.evaluated === 0) {
            toast.info(
              report.skipped > 0
                ? "Todos os candidatos desta coluna já têm compatibilidade calculada."
                : "Não há candidatos para calcular.",
            );
            return;
          }
          toast.success(
            `Cálculo concluído: ${report.evaluated} currículo(s) avaliado(s), ` +
              `${report.promoted} movido(s) para "Pré-selecionados" (corte ${report.threshold}%).` +
              (report.needsManualReview > 0
                ? ` ${report.needsManualReview} precisam de revisão manual.`
                : ""),
          );
          const failures = report.results.filter((r) => r.error).length;
          if (failures > 0) {
            toast.warning(`${failures} candidato(s) não puderam ser avaliados — tente novamente.`);
          }
        },
        onError: () => toast.error("Não foi possível calcular a compatibilidade."),
      },
    );
  }

  const listaMostrada = lista.data?.pages.flatMap((page) => page.data) ?? [];
  const listaTotal = lista.data?.pages[0]?.total?.value ?? null;
  // Os totais por situação vêm do quadro, que conta todas as candidaturas da vaga.
  const contagem = kanbanQuery.data
    ? { ativos: kanbanQuery.data.totalApplications, negados: kanbanQuery.data.rejectedCount }
    : null;
  const comTotal = (label: string, total: number | undefined) => (total === undefined ? label : `${label} (${total})`);

  function changeStatus(application: AnyApplication, status: FixedJobApplicationStatus) {
    statusMutation.mutate(
      { applicationId: application.id, status },
      {
        onSuccess: () => {
          toast.success(status === "REJECTED" ? "Candidato recusado." : "Candidato reativado.");
          setProfileApplication((current) =>
            current && current.id === application.id ? { ...current, status } : current,
          );
        },
        onError: () => toast.error("Não foi possível atualizar o candidato."),
      },
    );
  }

  /**
   * Link público da vaga, para o admin divulgar à mão. Mesma rota do aviso
   * automático: a VAGA, não o mural — o mural filtra por proximidade e pode não
   * mostrar a vaga a quem abriu o link.
   */
  const linkPublico = buildFixedJobLink(String(params?.id ?? ""), {
    webAppUrl: process.env.NEXT_PUBLIC_WEB_APP_URL,
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
  });

  async function copiarLinkDaVaga() {
    try {
      await navigator.clipboard.writeText(linkPublico);
      toast.success("Link da vaga copiado!");
    } catch {
      toast.error(`Não foi possível copiar. Link: ${linkPublico}`);
    }
  }

  const headerTitle = post?.title ?? "Candidatos da vaga";
  const headerParts = post
    ? [post.companyName, post.role, post.location].filter(Boolean).join(" • ")
    : "Candidaturas recebidas nesta vaga fixa.";

  // Depois de todos os hooks: barra o acesso direto por URL de quem não tem a área.
  if (isChecking || !allowed) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4">
        <Link
          href="/vagas-fixas"
          className="inline-flex items-center gap-1.5 text-sm text-[#737373] transition-colors hover:text-[#1d1d1b]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para vagas fixas
        </Link>
      </div>

      <PageHeader title={headerTitle} description={headerParts} />

      {post ? (
        <div className="mb-6 flex flex-wrap gap-4 rounded-xl border border-[#e5e5e5] bg-white p-4 text-sm text-[#1d1d1b]">
          <span className="inline-flex items-center gap-1.5">
            <Building2 size={15} className="text-[#a3a3a3]" />
            {post.companyName}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={15} className="text-[#a3a3a3]" />
            {post.location}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users size={15} className="text-[#a3a3a3]" />
            {post.applicationCount} candidatura(s)
          </span>
        </div>
      ) : null}

      {post ? <PainelAlcance postId={String(params?.id ?? "")} /> : null}

      {post ? (
        <div className="mb-6 rounded-xl border border-[#e5e5e5] bg-white p-4">
          <p className="mb-2 text-sm font-medium text-[#1d1d1b]">Link para divulgar</p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={linkPublico}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 truncate rounded-lg bg-[#f5f5f5] px-3 py-2 font-mono text-xs text-[#525252] hover:text-[#1d1d1b]"
              title={linkPublico}
            >
              {linkPublico}
            </a>
            <Button variant="outline" size="sm" onClick={copiarLinkDaVaga}>
              <Copy className="h-4 w-4" />
              Copiar
            </Button>
          </div>
          <p className="mt-2 text-xs text-[#737373]">
            Abre a vaga direto, sem o filtro de proximidade do mural — serve para qualquer
            cidade.
          </p>
        </div>
      ) : null}

      <div className="mb-4 flex items-center gap-2">
        <Button
          variant={modo === "kanban" ? "default" : "outline"}
          size="sm"
          onClick={() => setModo("kanban")}
        >
          <LayoutGrid size={15} />
          Kanban
        </Button>
        <Button
          variant={modo === "lista" ? "default" : "outline"}
          size="sm"
          onClick={() => setModo("lista")}
        >
          <List size={15} />
          Lista
        </Button>
      </div>

      {modo === "kanban" ? (
        kanbanQuery.isLoading ? (
          <div className="flex items-center justify-center h-[40vh]">
            <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
          </div>
        ) : kanbanQuery.isError || !kanbanQuery.data ? (
          <div className="flex items-center justify-center h-[40vh]">
            <p className="text-red-500">Erro ao carregar o kanban de seleção.</p>
          </div>
        ) : (
          <SelectionKanban
            board={kanbanQuery.data}
            updatedAt={kanbanQuery.dataUpdatedAt}
            onStale={() => kanbanQuery.refetch()}
            isFetching={kanbanQuery.isFetching}
            isMoving={moveMutation.isPending}
            isCalculating={matchScoreMutation.isPending}
            onMove={moveCard}
            onOpenProfile={setProfileApplication}
            onCalculateMatchScore={calculateMatchScore}
          />
        )
      ) : contagem && contagem.ativos + contagem.negados === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[#e5e5e5] bg-white py-16 text-center">
          <Users className="h-10 w-10 text-[#d4d4d4]" />
          <p className="text-sm text-[#737373]">Nenhuma candidatura recebida nesta vaga.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="relative min-w-[220px] max-w-sm flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#a3a3a3]"
                aria-hidden
              />
              <Input
                value={listaBusca}
                onChange={(e) => setListaBusca(e.target.value)}
                placeholder="Buscar pelo nome…"
                className="pl-8"
                aria-label="Buscar candidato"
              />
            </div>
            <ChoicePills
              aria-label="Filtrar candidatos por situação"
              options={[
                { value: "ativos", label: comTotal("Ativos", contagem?.ativos) },
                { value: "negados", label: comTotal("Negados", contagem?.negados) },
                { value: "todos", label: comTotal("Todos", contagem ? contagem.ativos + contagem.negados : undefined) },
              ]}
              value={listaFiltro}
              onChange={setListaFiltro}
            />
          </div>

          {lista.isLoading ? (
            <div className="flex items-center justify-center h-[40vh]">
              <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
            </div>
          ) : lista.isError && !lista.data ? (
            <div className="py-10 text-center">
              <p className="mb-3 text-red-500">Erro ao carregar as candidaturas.</p>
              <Button variant="outline" size="sm" onClick={() => lista.refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : listaMostrada.length > 0 ? (
            <div className="space-y-3">
              {listaMostrada.map((application) => (
                <ApplicationCard
                  key={application.id}
                  application={application}
                  onOpenProfile={setProfileApplication}
                  onChangeStatus={changeStatus}
                  isPending={statusMutation.isPending}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-[#e5e5e5] bg-white py-10 text-center text-sm text-[#737373]">
              Nenhum candidato com o filtro atual.
            </p>
          )}

          {lista.hasNextPage ? (
            <div className="flex flex-col items-center gap-1">
              {lista.isFetchNextPageError && (
                <p role="alert" className="text-sm text-red-700">
                  Não carregou. Toque de novo.
                </p>
              )}
              <Button variant="outline" disabled={lista.isFetchingNextPage} onClick={() => lista.fetchNextPage()}>
                {lista.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
              </Button>
              {listaTotal !== null && (
                <p className="text-xs text-[#737373]">
                  {listaMostrada.length} de {listaTotal} carregados
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}

      <ProfileDialog
        application={profileApplication}
        open={Boolean(profileApplication)}
        onOpenChange={(next) => {
          if (!next) setProfileApplication(null);
        }}
        onChangeStatus={changeStatus}
        isPending={statusMutation.isPending}
      />
    </div>
  );
}
