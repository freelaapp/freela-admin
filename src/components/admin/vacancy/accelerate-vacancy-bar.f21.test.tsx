import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";
import { useChooseFlow } from "@/modules/admin/application/use-choose-flow";
import type { VacancyCandidacyItem, VacancyReservesView } from "@/modules/admin/infrastructure/admin-api";
import type { AdminSelectionRoundView } from "@/modules/admin/infrastructure/selection-round-api";
import { listReserveApprovals } from "@/modules/admin/infrastructure/reserve-approvals-api";
import { AccelerateVacancyBar } from "./accelerate-vacancy-bar";
import { VacancyCandidacyList } from "./vacancy-candidacy-list";

/**
 * F2.1, ruling de completude de 25/11, no fluxo inteiro do modal: o 422
 * SUPPORT_AUTHORIZATION_REQUIRED do "Escolher titular e suplentes" dispara o `onSettled` da mutação
 * (as listas são relidas). O diálogo de quem autorizou continua aberto, com o que foi digitado, e o
 * reenvio leva o pedido que voltou com o 422. Harness copiado de `accelerate-vacancy-bar.test.tsx`
 * (que não é editado).
 */
const api = vi.hoisted(() => ({
  getVacancySelectionRound: vi.fn(),
  hurryVacancySelection: vi.fn(),
  chooseVacancyTeam: vi.fn(),
  releaseVacancyCandidateList: vi.fn(),
  getVacancyReserves: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/selection-round-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancySelectionRound: api.getVacancySelectionRound,
  hurryVacancySelection: api.hurryVacancySelection,
  chooseVacancyTeam: api.chooseVacancyTeam,
  releaseVacancyCandidateList: api.releaseVacancyCandidateList,
}));
vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVacancyReserves: api.getVacancyReserves,
}));
vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));

const roundView: AdminSelectionRoundView = {
  round: null,
  people: [],
  companyView: {
    mode: "HIDDEN",
    curated: true,
    stage: "RECEIVING",
    optionsBy: "2026-11-07T00:36:00.000Z",
    reason: null,
    releasedAt: null,
    applicants: 4,
    asked: null,
    options: 0,
    listReleasedByKind: null,
    listReleaseNote: null,
    openTrigger: null,
  },
};

const cand = (id: string, name: string): VacancyCandidacyItem => ({
  id,
  providerId: `p-${id}`,
  providerName: name,
  providerPhone: null,
  providerEmail: null,
  status: "PENDING",
  createdAt: "2026-11-05T19:00:00.000Z",
});
const CANDS = [
  cand("c1", "Ana Souza"),
  cand("c2", "João Lima"),
  cand("c3", "Maria Alves"),
  cand("c4", "Carlos Mendes"),
];

const reservesView = (candidates = [
  { candidacyId: "c2", name: "João Lima" },
  { candidacyId: "c3", name: "Maria Alves" },
  { candidacyId: "c4", name: "Carlos Mendes" },
]): VacancyReservesView =>
  ({
    enabled: true,
    max: 2,
    holdUntil: "2099-01-01T00:00:00.000Z",
    principal: null,
    chosen: [],
    candidates,
    canChoose: true,
    autoFill: false,
    reserves: [],
    eligible: [],
    openCall: null,
    history: { calls: [], principalChanges: [] },
  }) as VacancyReservesView;

function precisaAutorizacao() {
  const headers = new AxiosHeaders();
  return new AxiosError("x", "ERR_BAD_REQUEST", { headers }, null, {
    status: 422,
    statusText: "x",
    data: {
      error: {
        code: "SUPPORT_AUTHORIZATION_REQUIRED",
        message: "Registre quem da empresa autorizou.",
        details: { action: "RESERVES_CHOICE" },
      },
    },
    headers,
    config: { headers },
  });
}

const AUTORIZACAO = {
  authorizedByUserId: "u1",
  authorizedByName: null,
  channel: "CALL",
  authorizedAt: null,
  note: "Carla pediu por telefone",
};

let client: QueryClient;

function Harness() {
  const choose = useChooseFlow("vac-1");
  return (
    <VacancyCandidacyList
      candidacies={CANDS}
      loading={false}
      scrollable={false}
      onConfirm={vi.fn()}
      confirming={false}
      onAccept={vi.fn()}
      onUnlink={vi.fn()}
      actions={
        <AccelerateVacancyBar
          vacancyId="vac-1"
          vacancyOpen
          startTime="2099-01-01T20:00:00.000Z"
          candidacies={CANDS}
          loadingCandidacies={false}
          company="Empresa Teste"
          billingMode="INVOICED_7"
          valueLabel="R$ 160,00"
          subtitle="Atendente · sex 06/11, 17:00 - 22:00"
          choose={choose}
        />
      }
      chooseMode={
        choose.active
          ? {
              selection: choose.selection,
              onToggle: choose.toggle,
              reserveEligibleIds: choose.reserveEligibleIds,
              maxReserves: choose.maxReserves,
              onReview: choose.openReview,
            }
          : undefined
      }
    />
  );
}

const marca = (nome: string) => screen.getByRole("checkbox", { name: new RegExp(nome) });

/** Ana titular, João e Maria suplentes; abre a confirmação e aprova. */
async function aprovarAte422() {
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Escolher titular e suplentes/ }));
  fireEvent.click(marca("Ana"));
  fireEvent.click(marca("João"));
  fireEvent.click(marca("Maria"));
  fireEvent.click(screen.getByRole("button", { name: "Revisar e aprovar" }));
  const confirmacao = await screen.findByRole("alertdialog");
  const leiturasAntes = api.getVacancyReserves.mock.calls.length;
  fireEvent.click(within(confirmacao).getByRole("button", { name: "Aprovar e lançar na fatura" }));
  return leiturasAntes;
}

async function preencher() {
  const dialog = await screen.findByRole("dialog", { name: "Quem da empresa autorizou" });
  const d = within(dialog);
  fireEvent.click(await d.findByRole("radio", { name: "Carla Mendes" }));
  fireEvent.click(d.getByRole("radio", { name: "Ligação" }));
  fireEvent.change(d.getByLabelText(/O que a pessoa disse/), {
    target: { value: "Carla pediu por telefone" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  api.getVacancySelectionRound.mockResolvedValue(roundView);
  api.getVacancyReserves.mockResolvedValue(reservesView());
  vi.mocked(listReserveApprovals).mockResolvedValue({
    requests: [],
    policy: null,
    authorizers: [{ userId: "u1", name: "Carla Mendes", role: "OWNER" }],
  });
});

describe("Escolher titular e suplentes no modal: F2.1, quem da empresa autorizou", () => {
  it("422 → as listas são relidas → o diálogo continua com o que foi digitado → reenvio com a autorização fecha o modo", async () => {
    api.chooseVacancyTeam.mockRejectedValueOnce(precisaAutorizacao()).mockResolvedValueOnce({
      candidacy: { candidacyId: "c1", vacancyId: "vac-1", providerId: "p-c1", status: "ACCEPTED" },
      reserves: null,
      billing: "INVOICE",
    });
    const leiturasAntes = await aprovarAte422();

    await waitFor(() => expect(api.chooseVacancyTeam).toHaveBeenCalledTimes(1));
    expect(api.chooseVacancyTeam.mock.calls[0][1]).toStrictEqual({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
    });
    await preencher();
    // O `onSettled` da mutação relê os suplentes (e o resto) com o diálogo aberto.
    await waitFor(() =>
      expect(api.getVacancyReserves.mock.calls.length).toBeGreaterThan(leiturasAntes),
    );
    const dialog = screen.getByRole("dialog", { name: "Quem da empresa autorizou" });
    expect(within(dialog).getByLabelText(/O que a pessoa disse/)).toHaveValue("Carla pediu por telefone");
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Aprovar e lançar na fatura" }));

    await waitFor(() => expect(api.chooseVacancyTeam).toHaveBeenCalledTimes(2));
    expect(api.chooseVacancyTeam).toHaveBeenLastCalledWith("vac-1", {
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
      authorization: AUTORIZACAO,
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Ana Souza vai trabalhar. Suplentes: 1 João Lima, 2 Maria Alves. Valor lançado na fatura.",
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quem da empresa autorizou" })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("escolher-faixa")).not.toBeInTheDocument();
  });

  it("a releitura tira a Maria dos suplentes por trás do diálogo: o diálogo fica e o reenvio é o pedido do 422", async () => {
    api.chooseVacancyTeam.mockRejectedValueOnce(precisaAutorizacao()).mockResolvedValueOnce({
      candidacy: { candidacyId: "c1", vacancyId: "vac-1", providerId: "p-c1", status: "ACCEPTED" },
      reserves: null,
      billing: "INVOICE",
    });
    const leiturasAntes = await aprovarAte422();
    // Depois do 422, a lista de suplentes do servidor já não tem a Maria.
    api.getVacancyReserves.mockResolvedValue(
      reservesView([
        { candidacyId: "c2", name: "João Lima" },
        { candidacyId: "c4", name: "Carlos Mendes" },
      ]),
    );

    await preencher();
    await waitFor(() =>
      expect(api.getVacancyReserves.mock.calls.length).toBeGreaterThan(leiturasAntes),
    );
    const dialog = screen.getByRole("dialog", { name: "Quem da empresa autorizou" });
    expect(
      within(dialog).getByText("Titular: Ana Souza. Suplentes: 1 João Lima · 2 Maria Alves."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Aprovar e lançar na fatura" }));

    await waitFor(() => expect(api.chooseVacancyTeam).toHaveBeenCalledTimes(2));
    expect(api.chooseVacancyTeam).toHaveBeenLastCalledWith("vac-1", {
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2", "c3"],
      authorization: AUTORIZACAO,
    });
  });
});
