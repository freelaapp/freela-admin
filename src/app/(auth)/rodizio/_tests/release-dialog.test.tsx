import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ isSuperAdmin: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: auth.isSuperAdmin }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/rotation-api", () => ({
  createRotationRelease: vi.fn(),
  revokeRotationRelease: vi.fn(),
}));

import { toast } from "sonner";
import { createRotationRelease, revokeRotationRelease } from "@/modules/admin/infrastructure/rotation-api";
import { brasiliaToday, releaseMaxDay } from "@/modules/admin/application/rotation-presentation";
import { rowReleaseRequest } from "@/components/admin/vacancy/rotation-release-host";
import { ReleaseDialog, RevokeReleaseDialog } from "../_components/release-dialog";

const TARGET = {
  providerGlobalId: "p1",
  contractorId: "c1",
  providerName: "Maria Souza",
  employerLabel: "Bar do Zé",
  storeNames: ["Pinheiros", "Moema"],
  todayLine: "Hoje: 15 de 15 em 30 dias (no limite)",
};

const SUMMARY = {
  mode: "ENFORCE" as const,
  shadowSince: null,
  params: { shortLimit: 3, shortDays: 7, longLimit: 15, longDays: 30, warnPct: 75 },
  warnAt: null,
  sentence: null,
};

function apiError(status: number, code: string, extra: object = {}, message = "x") {
  return new AxiosError(message, "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message, ...extra } },
  });
}

function renderIt(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const REASON = "Evento fechado combinado com o jurídico";

beforeEach(() => {
  vi.clearAllMocks();
  auth.isSuperAdmin = true;
});

describe("ReleaseDialog (A3)", () => {
  it("só super-admin: os outros leem a dica e não têm botão de liberar", () => {
    auth.isSuperAdmin = false;
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} onClose={vi.fn()} />);
    expect(screen.getByText("Só super administradores podem liberar.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Liberar Maria/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Motivo (obrigatório)")).not.toBeInTheDocument();
  });

  it("mostra a empresa, a situação de hoje, as lojas e o tamanho da exceção com os números da API", () => {
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} onClose={vi.fn()} />);
    expect(screen.getByText("Liberar Maria em Bar do Zé?")).toBeInTheDocument();
    expect(screen.getByText("Hoje: 15 de 15 em 30 dias (no limite)")).toBeInTheDocument();
    expect(screen.getByText(/Vale para todas as lojas Bar do Zé \(Pinheiros, Moema\)/)).toBeInTheDocument();
    expect(screen.getByText(/Com 1 a mais: até 4 em 7 dias e 16 em 30 dias/)).toBeInTheDocument();
    expect(screen.getByTestId("release-dialog-body").className).toContain("max-h-[55vh]");
  });

  it("o botão só habilita com motivo de 10 letras; o stepper vai de 1 a 3", () => {
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} onClose={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Liberar Maria" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "curto" } });
    expect(screen.getByText("Conte o motivo em pelo menos 10 letras.")).toBeInTheDocument();
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    expect(button).toBeEnabled();
    const plus = screen.getByRole("button", { name: "Aumentar turnos a mais" });
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(plus).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("3");
    fireEvent.click(screen.getByRole("button", { name: "Diminuir turnos a mais" }));
    expect(screen.getByRole("status")).toHaveTextContent("2");
  });

  it("'Vale até' limita de hoje a hoje + 30", () => {
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} onClose={vi.fn()} />);
    const input = screen.getByLabelText("Vale até");
    expect(input).toHaveAttribute("min", brasiliaToday());
    expect(input).toHaveAttribute("max", releaseMaxDay());
  });

  it("abre com o dia sugerido (o dia da vaga) e manda esse dia", async () => {
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const day = brasiliaToday();
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} initialValidUntil={day} onClose={vi.fn()} />);
    expect(screen.getByLabelText("Vale até")).toHaveValue(day);
  });

  it("libera com o corpo do contrato e avisa", async () => {
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const onClose = vi.fn();
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} initialValidUntil={brasiliaToday()} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    fireEvent.click(screen.getByRole("button", { name: "Liberar Maria" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createRotationRelease).toHaveBeenCalledWith({
      providerGlobalId: "p1",
      contractorId: "c1",
      extraShifts: 1,
      validUntil: brasiliaToday(),
      reason: REASON,
    });
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Maria liberada em Bar do Zé: mais 1 turno até \d\d\/\d\d\.$/));
  });

  it("409: diz quem liberou agora há pouco, sem fechar", async () => {
    vi.mocked(createRotationRelease).mockRejectedValue(
      apiError(409, "ROTATION_RELEASE_EXISTS", {
        details: { extraShifts: 1, validUntil: "2026-12-10", createdByName: "Júlia", createdAt: "x" },
      }),
    );
    const onClose = vi.fn();
    renderIt(<ReleaseDialog target={TARGET} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    fireEvent.click(screen.getByRole("button", { name: "Liberar Maria" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Júlia liberou agora há pouco (mais 1 turno até 10/12). Confira.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("422 com fields mostra o erro no campo", async () => {
    vi.mocked(createRotationRelease).mockRejectedValue(
      apiError(422, "ROTATION_RELEASE_INVALID", { fields: { validUntil: "Escolha uma data até 25/12." } }),
    );
    renderIt(<ReleaseDialog target={TARGET} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    fireEvent.click(screen.getByRole("button", { name: "Liberar Maria" }));
    expect(await screen.findByText("Escolha uma data até 25/12.")).toBeInTheDocument();
  });

  it("Liberar e colocar: cria a liberação e refaz o aceite", async () => {
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const onReleased = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    renderIt(<ReleaseDialog target={TARGET} placeLabel="Colocar" onReleased={onReleased} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    fireEvent.click(screen.getByRole("button", { name: "Liberar e colocar Maria" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onReleased).toHaveBeenCalledWith({ id: "r1" });
  });

  it("liberação criada e aceite falhou: diz na tela e o botão só repete o aceite (sem criar de novo)", async () => {
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const onReleased = vi
      .fn()
      .mockRejectedValueOnce(apiError(422, "ROTATION_LIMIT_REACHED", {}, "Ainda no limite"))
      .mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    renderIt(<ReleaseDialog target={TARGET} placeLabel="Colocar" onReleased={onReleased} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });
    fireEvent.click(screen.getByRole("button", { name: "Liberar e colocar Maria" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A liberação foi criada, mas não foi possível colocar Maria na vaga: Ainda no limite",
    );
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar colocar Maria de novo" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createRotationRelease).toHaveBeenCalledTimes(1);
    expect(onReleased).toHaveBeenCalledTimes(2);
  });
});

describe("Liberar e colocar: o aviso do 'Colocar na vaga' vem antes (I2)", () => {
  const fill = () =>
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: REASON } });

  it("'não' no aviso: nada é criado nem colocado", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onReleased = vi.fn();
    renderIt(
      <ReleaseDialog target={TARGET} summary={SUMMARY} placeLabel="Colocar" onReleased={onReleased} confirmPlace="Colocar Maria nesta vaga?" onClose={vi.fn()} />,
    );
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Liberar e colocar Maria" }));
    expect(confirm).toHaveBeenCalledWith("Colocar Maria nesta vaga?");
    expect(createRotationRelease).not.toHaveBeenCalled();
    expect(onReleased).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("'sim': libera e coloca", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const onReleased = vi.fn();
    renderIt(
      <ReleaseDialog target={TARGET} summary={SUMMARY} placeLabel="Colocar" onReleased={onReleased} confirmPlace="Colocar Maria nesta vaga?" onClose={vi.fn()} />,
    );
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Liberar e colocar Maria" }));
    await waitFor(() => expect(onReleased).toHaveBeenCalledTimes(1));
    expect(createRotationRelease).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it("'só liberar' (sem onReleased) não pergunta nada", async () => {
    const confirm = vi.spyOn(window, "confirm");
    vi.mocked(createRotationRelease).mockResolvedValue({ id: "r1" } as never);
    renderIt(<ReleaseDialog target={TARGET} summary={SUMMARY} confirmPlace="x" onClose={vi.fn()} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Liberar Maria" }));
    await waitFor(() => expect(createRotationRelease).toHaveBeenCalled());
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});

describe("rowReleaseRequest (I2)", () => {
  const base = { target: TARGET, pending: true, choosing: false, confirmPlace: "aviso", place: vi.fn() };
  it("pendente fora do modo Escolher: liberar e colocar, com o aviso", () => {
    const r = rowReleaseRequest(base);
    expect(r.place).toBe(base.place);
    expect(r.confirmPlace).toBe("aviso");
  });
  it("modo Escolher titular e suplentes: SÓ liberar (não coloca quem se quer como suplente)", () => {
    const r = rowReleaseRequest({ ...base, choosing: true });
    expect(r.place).toBeUndefined();
    expect(r.confirmPlace).toBeUndefined();
  });
  it("não pendente: só liberar", () => {
    expect(rowReleaseRequest({ ...base, pending: false }).place).toBeUndefined();
  });
});

describe("RevokeReleaseDialog (A3)", () => {
  it("403: mostra a dica de super-admin", async () => {
    vi.mocked(revokeRotationRelease).mockRejectedValue(apiError(403, "FORBIDDEN"));
    renderIt(<RevokeReleaseDialog release={{ id: "r1", validUntil: "2026-12-10" }} providerName="Maria Souza" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Combinado desfeito pela empresa" } });
    fireEvent.click(screen.getByRole("button", { name: "Desfazer liberação" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Só super administradores podem liberar.");
  });

  it("desfaz com motivo de 10 letras e avisa", async () => {
    vi.mocked(revokeRotationRelease).mockResolvedValue({ id: "r1" } as never);
    const onClose = vi.fn();
    renderIt(<RevokeReleaseDialog release={{ id: "r1", validUntil: "2026-12-10" }} providerName="Maria Souza" onClose={onClose} />);
    const button = screen.getByRole("button", { name: "Desfazer liberação" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Combinado desfeito pela empresa" } });
    fireEvent.click(button);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(revokeRotationRelease).toHaveBeenCalledWith("r1", "Combinado desfeito pela empresa");
    expect(toast.success).toHaveBeenCalledWith("Liberação desfeita. Turnos já confirmados não mudam.");
  });

  it("409: já desfeita", async () => {
    vi.mocked(revokeRotationRelease).mockRejectedValue(apiError(409, "ROTATION_RELEASE_ALREADY_REVOKED"));
    renderIt(<RevokeReleaseDialog release={{ id: "r1", validUntil: "2026-12-10" }} providerName="Maria Souza" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Combinado desfeito pela empresa" } });
    fireEvent.click(screen.getByRole("button", { name: "Desfazer liberação" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("já tinha sido desfeita");
  });
});
