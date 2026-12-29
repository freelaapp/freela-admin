"use client";

import { Suspense, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/page-header";
import type { Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Pencil, Loader2, UserX, Clock, AlertTriangle, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { useUsersPage } from "@/modules/admin/application/use-admin-users";
import { useAdminDeletionStats } from "@/modules/admin/application/use-admin-deletion-stats";
import type { UpdateUserBasicDataPayload } from "@/modules/admin/infrastructure/admin-api";
import type { UserRow } from "@/modules/admin/infrastructure/admin-lists-api";
import { updateUserBasicData } from "@/modules/admin/infrastructure/admin-api";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { formatPhoneMask } from "@/modules/consultant/application/phone-mask";
import { ExcluirUsuarioDialog } from "@/components/admin/excluir-usuario-dialog";
import {
  buildUserUpdatePayload,
  userToEditForm,
  type UserEditFormValues,
} from "./_lib/user-edit-form";
import { SignupOriginBadges } from "@/components/admin/signup-origin-badges";
import { formatInstantDate } from "@/lib/date.utils";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";

function mapUserStatus(status: string) {
  switch (status) {
    case "ACTIVE": return "active" as const;
    case "PENDING_DELETION": return "pending-deletion" as const;
    case "DELETION_SUSPENDED": return "deletion-suspended" as const;
    case "DELETED": return "deleted" as const;
    default: return "active" as const;
  }
}

function formatStatusLabel(status: string) {
  switch (status) {
    case "ACTIVE": return "Ativo";
    case "PENDING_DELETION": return "Exclusão pendente";
    case "DELETION_SUSPENDED": return "Exclusão suspensa";
    case "DELETED": return "Excluído";
    default: return status;
  }
}

function mapUserToRow(u: UserRow) {
  // Ban/desativação vive em isActive (status continua ACTIVE) — sem esta
  // checagem a conta banida aparecia com badge verde "Ativo".
  const blocked = u.status === "ACTIVE" && u.isActive === false;
  return {
    id: u.id,
    email: u.email ?? "",
    nome: u.name ?? null,
    telefone: u.phone ?? null,
    status: blocked ? ("blocked" as const) : mapUserStatus(u.status),
    statusLabel: blocked ? "Bloqueado" : formatStatusLabel(u.status),
    emailConfirmado: u.emailConfirmed,
    feedback: u.deletionFeedback,
    deletionRequestedAt: u.deletionRequestedAt,
    deletionScheduledAt: u.deletionScheduledAt,
    deletedAt: u.deletedAt,
    raw: u,
  };
}

type Row = ReturnType<typeof mapUserToRow>;

const NOUN = { one: "usuário", many: "usuários", gender: "m" as const, the: "os usuários" };

const spinner = (
  <div className="flex items-center justify-center h-[60vh]">
    <Loader2 className="h-10 w-10 animate-spin text-[#eca826]" />
  </div>
);

export default function UsuariosPage() {
  // `useServerTable` lê os filtros e a `?busca=` do endereço (useSearchParams).
  return (
    <Suspense fallback={spinner}>
      <UsuariosContent />
    </Suspense>
  );
}

function UsuariosContent() {
  // Área controlada por permissão (USERS); sem ela, volta para o dashboard.
  const { isChecking: isAreaChecking, allowed: isAreaAllowed } = useAreaGuard("USERS");
  const table = useUsersPage(isAreaAllowed);
  const { data: deletionStats } = useAdminDeletionStats();
  const [modalEditar, setModalEditar] = useState<Row | null>(null);
  /** Formulário "Editar dados" aberto (null = só visualização). */
  const [editForm, setEditForm] = useState<UserEditFormValues | null>(null);
  const [excluir, setExcluir] = useState<{ userId: string; nome: string } | null>(null);
  const queryClient = useQueryClient();

  const updateUser = useMutation({
    mutationFn: (vars: { userId: string; payload: UpdateUserBasicDataPayload }) =>
      updateUserBasicData(vars.userId, vars.payload),
    onSuccess: (data, vars) => {
      toast.success("Dados atualizados.");
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      setModalEditar((prev) =>
        prev
          ? {
              ...prev,
              email: data.email ?? prev.email,
              nome: data.name,
              telefone: data.phone,
              emailConfirmado: vars.payload.email ? true : prev.emailConfirmado,
            }
          : prev,
      );
      setEditForm(null);
    },
    onError: (err: unknown) => {
      toast.error(getAxiosErrorMessage(err, "Não foi possível salvar os dados."));
    },
  });

  const closeModal = () => {
    setModalEditar(null);
    setEditForm(null);
  };

  const saveEdit = () => {
    if (!modalEditar || !editForm) return;
    const built = buildUserUpdatePayload(editForm, {
      name: modalEditar.nome,
      email: modalEditar.email,
      phone: modalEditar.telefone,
    });
    if (built.ok === false) {
      toast.error(built.error);
      return;
    }
    updateUser.mutate({ userId: modalEditar.raw.id, payload: built.payload });
  };

  const rows: Row[] = table.rows.map(mapUserToRow);

  const statusCount = (count: number | undefined) => (count ? count : undefined);
  const filters: ServerFilter[] = [
    {
      kind: "chips",
      key: "status",
      label: "Contas",
      allLabel: "Todos",
      hint: "Todos: contas que existem hoje. As excluídas ficam na aba ao lado.",
      options: [
        { value: "DELETED", label: "Excluídos", count: statusCount(deletionStats?.totalDeleted) },
        {
          value: "PENDING",
          label: "Exclusão pedida",
          count: statusCount(deletionStats && deletionStats.pendingDeletion + deletionStats.suspendedDeletion),
        },
      ],
    },
  ];

  const columns: Column<Row>[] = [
    {
      header: "Nome",
      mobile: "title",
      accessor: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-[#1d1d1b] break-words">{row.nome ?? "—"}</p>
          <p className="text-xs font-normal text-[#525252] break-all md:hidden">{row.email}</p>
        </div>
      ),
    },
    // No celular o e-mail já vai embaixo do nome.
    { header: "Email", mobile: "hide", accessor: (row) => row.email || "—", className: "break-all" },
    {
      header: "Telefone",
      accessor: (row) => (
        <span className="text-xs text-[#525252] whitespace-nowrap">
          {row.telefone ? formatPhoneMask(row.telefone) : "—"}
        </span>
      ),
    },
    { header: "Origem", mobile: "more", accessor: (row) => <SignupOriginBadges source={row.raw} /> },
    {
      header: "Email Confirmado",
      mobile: "more",
      accessor: (row) => (
        <span className={`text-xs font-medium ${row.emailConfirmado ? "text-green-700" : "text-red-700"}`}>
          {row.emailConfirmado ? "Sim" : "Não"}
        </span>
      ),
    },
    { header: "Situação", accessor: (row) => <StatusBadge status={row.status} /> },
    {
      header: "Motivo Exclusão",
      mobile: "more",
      accessor: (row) =>
        row.feedback ? (
          <span className="text-xs text-[#525252] max-w-[200px] truncate block" title={row.feedback}>{row.feedback}</span>
        ) : (
          <span className="text-xs text-[#737373]">—</span>
        ),
    },
    {
      header: "Ações",
      accessor: (row) => (
        <button
          type="button"
          onClick={() => setModalEditar(row)}
          aria-label="Ver detalhes"
          title="Ver detalhes"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#e5e5e5] px-2 text-xs text-[#1d1d1b] cursor-pointer transition-colors hover:bg-[#eca826]/10 focus-visible:outline-2 focus-visible:outline-[#1d1d1b] md:h-8 md:w-8 md:border-0 md:px-0"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
          <span className="md:sr-only">Ver detalhes</span>
        </button>
      ),
    },
  ];

  if (isAreaChecking || !isAreaAllowed) return spinner;

  return (
    <div>
      <PageHeader
        title="Usuários"
        description="Gerencie os usuários da plataforma"
      />

      {deletionStats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
                <UserX className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <p className="text-[11px] text-[#737373]">Total excluídos</p>
                <p className="text-xl font-bold text-[#1d1d1b]">{deletionStats.totalDeleted}</p>
              </div>
            </div>
          </div>
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-500" />
              </div>
              <div>
                <p className="text-[11px] text-[#737373]">Exclusão pendente</p>
                <p className="text-xl font-bold text-[#1d1d1b]">{deletionStats.pendingDeletion}</p>
              </div>
            </div>
          </div>
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-orange-500" />
              </div>
              <div>
                <p className="text-[11px] text-[#737373]">Suspensos</p>
                <p className="text-xl font-bold text-[#1d1d1b]">{deletionStats.suspendedDeletion}</p>
              </div>
            </div>
          </div>
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <p className="text-[11px] text-[#737373]">Excluídos este mês</p>
                <p className="text-xl font-bold text-[#1d1d1b]">{deletionStats.deletedThisMonth}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {deletionStats && deletionStats.feedbackBreakdown.length > 0 && (
        <div className="bg-white border border-[#e5e5e5] rounded-xl p-5 mb-6">
          <h3 className="text-sm font-bold text-[#1d1d1b] mb-3">Motivos de exclusão</h3>
          <div className="space-y-2">
            {deletionStats.feedbackBreakdown.map((item, i) => {
              const maxCount = Math.max(...deletionStats.feedbackBreakdown.map((b) => b.count), 1);
              const pct = Math.round((item.count / maxCount) * 100);
              return (
                <div key={i} className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-[#1d1d1b] font-medium">{item.reason}</span>
                      <span className="text-xs text-[#737373]">{item.count}</span>
                    </div>
                    <div className="w-full h-2 bg-[#f7f7f7] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#eca826] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ServerDataTable
        table={{ ...table, rows }}
        columns={columns}
        noun={NOUN}
        caption="Usuários, do cadastro mais novo para o mais antigo"
        search={{ placeholder: "Nome, e-mail ou telefone", phone: true }}
        filters={filters}
        empty={{ title: "Nenhum usuário ainda." }}
      />

      <Dialog open={!!modalEditar} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogClose onClick={closeModal} />
          <DialogHeader>
            <DialogTitle>Detalhes do Usuário</DialogTitle>
            <DialogDescription>Informações completas do usuário selecionado.</DialogDescription>
          </DialogHeader>
          {modalEditar && (
            <div className="space-y-3 text-sm">
              {editForm === null ? (
                <div className="bg-[#f7f7f7] rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[#737373]">Dados da conta</p>
                    {modalEditar.raw.status !== "DELETED" && (
                      <button
                        onClick={() =>
                          setEditForm(
                            userToEditForm({
                              name: modalEditar.nome,
                              email: modalEditar.email,
                              phone: modalEditar.telefone,
                            }),
                          )
                        }
                        className="text-xs font-medium text-[#eca826] hover:underline cursor-pointer"
                      >
                        Editar dados
                      </button>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] text-[#737373]">Nome</p>
                    <p className="font-semibold text-[#1d1d1b]">{modalEditar.nome ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#737373]">E-mail de login</p>
                    <p className="font-semibold text-[#1d1d1b] break-all">{modalEditar.email || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#737373]">Telefone</p>
                    <p className="font-semibold text-[#1d1d1b]">
                      {modalEditar.telefone ? formatPhoneMask(modalEditar.telefone) : "—"}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-[#f7f7f7] rounded-lg p-3 space-y-3">
                  <p className="text-[#737373]">Editar dados da conta</p>
                  <div className="space-y-1">
                    <Label htmlFor="usr-nome">Nome</Label>
                    <Input
                      id="usr-nome"
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="usr-email">E-mail de login</Label>
                    <Input
                      id="usr-email"
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      placeholder="novo@email.com"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="usr-telefone">Celular (login e WhatsApp)</Label>
                    <Input
                      id="usr-telefone"
                      inputMode="tel"
                      value={editForm.phone}
                      onChange={(e) =>
                        setEditForm({ ...editForm, phone: formatPhoneMask(e.target.value) })
                      }
                      placeholder="(11) 98765-4321"
                      className="bg-white"
                    />
                  </div>
                  <p className="text-[11px] text-[#737373]">
                    O titular passa a entrar com o novo e-mail ou celular e a senha atual.
                  </p>
                  <div className="flex flex-col-reverse sm:flex-row gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setEditForm(null)}
                      disabled={updateUser.isPending}
                      className="border-[#e5e5e5] text-[#737373] h-9 text-xs hover:bg-[#eee]"
                    >
                      Cancelar
                    </Button>
                    <Button
                      onClick={saveEdit}
                      disabled={updateUser.isPending}
                      className="bg-[#eca826] text-white hover:bg-[#d4951e] h-9 text-xs"
                    >
                      {updateUser.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        "Salvar alterações"
                      )}
                    </Button>
                  </div>
                </div>
              )}
              <div className="bg-[#f7f7f7] rounded-lg p-3">
                <p className="text-[#737373]">Email Confirmado</p>
                <p className={`font-semibold ${modalEditar.emailConfirmado ? "text-green-600" : "text-red-500"}`}>
                  {modalEditar.emailConfirmado ? "Sim" : "Não"}
                </p>
              </div>
              <div className="bg-[#f7f7f7] rounded-lg p-3">
                <p className="text-[#737373]">Situação</p>
                <div className="mt-1"><StatusBadge status={modalEditar.status} /></div>
              </div>
              <div className="bg-[#f7f7f7] rounded-lg p-3">
                <p className="text-[#737373]">Origem do cadastro</p>
                <div className="mt-1"><SignupOriginBadges source={modalEditar.raw} /></div>
              </div>

              {(modalEditar.raw.status !== "ACTIVE") && (
                <div className="space-y-3">
                  {modalEditar.feedback && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                      <p className="text-xs text-red-700 mb-1">Motivo da exclusão</p>
                      <p className="font-semibold text-red-900">{modalEditar.feedback}</p>
                    </div>
                  )}
                  {modalEditar.deletionRequestedAt && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-[#f7f7f7] rounded-lg p-3">
                        <p className="text-[#737373]">Solicitado em</p>
                        <p className="font-semibold text-[#1d1d1b]">
                          {formatInstantDate(modalEditar.deletionRequestedAt)}
                        </p>
                      </div>
                      <div className="bg-[#f7f7f7] rounded-lg p-3">
                        <p className="text-[#737373]">Agendado para</p>
                        <p className="font-semibold text-[#1d1d1b]">
                          {modalEditar.deletionScheduledAt
                            ? formatInstantDate(modalEditar.deletionScheduledAt)
                            : "—"}
                        </p>
                      </div>
                    </div>
                  )}
                  {modalEditar.deletedAt && (
                    <div className="bg-[#f7f7f7] rounded-lg p-3">
                      <p className="text-[#737373]">Excluído em</p>
                      <p className="font-semibold text-[#1d1d1b]">
                        {formatInstantDate(modalEditar.deletedAt)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter className="flex-col-reverse sm:flex-row">
            <Button variant="outline" onClick={closeModal} className="border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7]">
              Fechar
            </Button>
            {modalEditar && modalEditar.raw.status !== "DELETED" && (
              <Button
                variant="outline"
                onClick={() => {
                  setExcluir({
                    userId: modalEditar.raw.id,
                    nome: modalEditar.nome || modalEditar.email || "esta conta",
                  });
                  closeModal();
                }}
                className="border-red-200 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Excluir conta
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ExcluirUsuarioDialog
        userId={excluir?.userId ?? null}
        displayName={excluir?.nome ?? ""}
        onClose={() => setExcluir(null)}
      />
    </div>
  );
}
