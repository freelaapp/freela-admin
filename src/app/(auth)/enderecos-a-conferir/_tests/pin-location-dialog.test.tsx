import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ContractorLocationView,
  PinContractorLocationResult,
} from "@/modules/admin/infrastructure/address-review-api";

const h = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ user: { id: "adm-1", name: "Bruna", email: "b@freela.test" }, isAdmin: true }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  usePinContractorLocation: () => ({ mutateAsync: h.mutateAsync, isPending: h.isPending }),
}));

import { PinLocationDialog, type PinTarget } from "../_components/pin-location-dialog";

/** Leaflet falso: guarda o marcador e os ouvintes para o teste arrastar e tocar no mapa. */
function installFakeLeaflet() {
  const handlers: Record<string, (e?: unknown) => void> = {};
  const mapHandlers: Record<string, (e: unknown) => void> = {};
  let pos = { lat: 0, lng: 0 };
  const marker = {
    addTo: () => marker,
    on: (ev: string, fn: () => void) => {
      handlers[ev] = fn;
      return marker;
    },
    getLatLng: () => pos,
    setLatLng: vi.fn((ll: [number, number] | { lat: number; lng: number }) => {
      pos = Array.isArray(ll) ? { lat: ll[0], lng: ll[1] } : ll;
      return marker;
    }),
  };
  const chain = () => {
    const o: Record<string, unknown> = {};
    o.addTo = () => o;
    o.bindTooltip = () => o;
    return o;
  };
  const map = {
    setView: vi.fn(() => map),
    on: (ev: string, fn: (e: unknown) => void) => {
      mapHandlers[ev] = fn;
      return map;
    },
    invalidateSize: vi.fn(),
    remove: vi.fn(),
    getZoom: () => 15,
  };
  const L = {
    map: vi.fn(() => map),
    tileLayer: () => chain(),
    circleMarker: vi.fn(() => chain()),
    marker: vi.fn((ll: [number, number], opts: Record<string, unknown>) => {
      pos = { lat: ll[0], lng: ll[1] };
      void opts;
      return marker;
    }),
    divIcon: vi.fn((opts: Record<string, unknown>) => opts),
  };
  (window as unknown as { L: unknown }).L = L;
  return {
    L,
    map,
    marker,
    drag(lat: number, lng: number) {
      pos = { lat, lng };
      handlers.dragend?.();
    },
    tap(lat: number, lng: number) {
      mapHandlers.click?.({ latlng: { lat, lng } });
    },
  };
}

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, { status, statusText: "", headers: {}, config, data });
}

const BAIRRO: ContractorLocationView = {
  latitude: -23.0,
  longitude: -46.9,
  precision: "APPROXIMATE",
  level: "APPROXIMATE",
  label: "Só o bairro",
  exact: false,
  checked: false,
  basis: "AREA",
};

const target = (over: Partial<PinTarget> = {}): PinTarget => ({
  contractorId: "c1",
  companyName: "Bar do Zé",
  addressText: "Rua A, 10 · Centro · Valinhos/SP",
  location: BAIRRO,
  cityRecognized: true,
  ...over,
});

const RESULT: PinContractorLocationResult = {
  contractorId: "c1",
  before: BAIRRO,
  after: {
    ...BAIRRO,
    precision: "ADDRESS",
    level: "ADDRESS_PINNED",
    label: "Endereço exato (fixado no mapa pelo Admin)",
    exact: true,
    checked: true,
    basis: "MANUAL",
  },
  review: {
    id: "r1",
    verdict: "MOVED",
    movedMeters: 450,
    actorAdminId: "adm-1",
    reason: "Liguei para a empresa",
    createdAt: new Date().toISOString(),
  },
  upcomingVacancies: { total: 2, filled: 1, autoStartPossible: 2, withoutAutoStart: 0, nextStartAt: null, items: [], truncated: false },
};

async function renderDialog(t: PinTarget = target()) {
  const fake = installFakeLeaflet();
  const onClose = vi.fn();
  render(<PinLocationDialog target={t} onClose={onClose} />);
  await waitFor(() => expect(fake.L.marker).toHaveBeenCalled());
  return { fake, onClose };
}

const reason = () => screen.getByLabelText("Motivo (obrigatório)");
const cont = () => screen.getByRole("button", { name: "Continuar" });

describe("Fixar no mapa", () => {
  beforeEach(() => {
    h.mutateAsync.mockReset();
    h.isPending = false;
    document.body.innerHTML = "";
  });

  it("mostra o aviso (início automático e pagamento), o local de hoje e o pino arrastável no lugar de hoje", async () => {
    const { fake } = await renderDialog();
    expect(screen.getByRole("note")).toHaveTextContent(
      "O local fixado passa a valer como endereço exato: o sistema usa ele para iniciar o serviço sozinho quando o freelancer chega e para o pagamento quando a empresa não responde.",
    );
    expect(screen.getByText("Local de hoje: Só o bairro")).toBeInTheDocument();
    expect(fake.L.marker).toHaveBeenCalledWith([-23.0, -46.9], expect.objectContaining({ draggable: true }));
    // O pino é um nó DOM (nunca string HTML).
    const icon = fake.L.divIcon.mock.calls[0][0] as { html: unknown; className: string };
    expect(icon.html).toBeInstanceOf(HTMLElement);
    expect(icon.className).toBe("");
    // Mapa no quadro com isolamento (o z-index do Leaflet não passa por cima do diálogo).
    expect(screen.getByTestId("pin-map").parentElement).toHaveClass("isolate", "z-0");
    // Corpo com rolagem própria (diálogo do Admin não limita a altura).
    expect(screen.getByTestId("fixar-corpo")).toHaveClass("max-h-[55vh]", "overflow-y-auto");
  });

  it("não deixa continuar com o pino parado no local de hoje (centro do bairro) e nada é enviado", async () => {
    await renderDialog();
    fireEvent.change(reason(), { target: { value: "Liguei para a empresa" } });
    fireEvent.click(cont());
    expect(screen.getByRole("alert")).toHaveTextContent("Mova o pino até a porta da empresa antes de continuar");
    expect(h.mutateAsync).not.toHaveBeenCalled();
  });

  it("arrastar → motivo → confirmação → envia o corpo exato (motivo sem os espaços das pontas)", async () => {
    const { fake } = await renderDialog();
    act(() => fake.drag(-23.001, -46.901));
    expect(screen.getByText("Local novo: -23.001000, -46.901000")).toBeInTheDocument();
    expect(screen.getByText(/Distância do local de hoje até o novo: 1\d\d m/)).toBeInTheDocument();

    // Motivo curto não passa.
    fireEvent.change(reason(), { target: { value: " abc " } });
    fireEvent.click(cont());
    expect(screen.getByText(/Escreva o motivo: de 5 a 500 letras/)).toBeInTheDocument();
    expect(h.mutateAsync).not.toHaveBeenCalled();

    fireEvent.change(reason(), { target: { value: "  Liguei para a empresa  " } });
    fireEvent.click(cont());
    // Confirmação: nada enviado ainda.
    expect(h.mutateAsync).not.toHaveBeenCalled();
    const confirm = screen.getByTestId("fixar-confirmacao");
    expect(confirm).toHaveTextContent("Motivo: “Liguei para a empresa”");
    expect(confirm).toHaveTextContent("Fica registrado com o seu nome (Bruna)");
    expect(confirm).toHaveTextContent("o sistema usa ele para iniciar o serviço sozinho");

    h.mutateAsync.mockResolvedValueOnce(RESULT);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e fixar no mapa" }));
    await waitFor(() =>
      expect(h.mutateAsync).toHaveBeenCalledWith({
        contractorId: "c1",
        body: { latitude: -23.001, longitude: -46.901, reason: "Liguei para a empresa" },
      }),
    );
    const done = await screen.findByTestId("fixar-resultado");
    expect(done).toHaveTextContent("Local fixado: endereço exato.");
    expect(done).toHaveTextContent("Depois: Endereço exato (fixado no mapa pelo Admin)");
    expect(done).toHaveTextContent("Registrado: fixado por Bruna");
    expect(done).toHaveTextContent("Vagas próximas que agora podem iniciar sozinhas: 2 de 2");
  });

  it("tocar no mapa leva o pino; colar latitude e longitude também", async () => {
    const { fake } = await renderDialog();
    act(() => fake.tap(-23.002, -46.902));
    expect(fake.marker.setLatLng).toHaveBeenCalled();
    expect(screen.getByText("Local novo: -23.002000, -46.902000")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/cole a latitude e a longitude/), { target: { value: "Rua A" } });
    fireEvent.click(screen.getByRole("button", { name: "Levar o pino" }));
    expect(screen.getByText(/Não entendemos/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/cole a latitude e a longitude/), { target: { value: "-23.003, -46.903" } });
    fireEvent.click(screen.getByRole("button", { name: "Levar o pino" }));
    expect(screen.getByText("Local novo: -23.003000, -46.903000")).toBeInTheDocument();
    expect(fake.marker.setLatLng).toHaveBeenLastCalledWith([-23.003, -46.903]);
  });

  it("mais de 2 km do local de hoje: pede a marca de confirmação antes de seguir", async () => {
    const { fake } = await renderDialog();
    act(() => fake.drag(-23.05, -46.9)); // ~5,6 km
    fireEvent.change(reason(), { target: { value: "Shopping novo, conferido por telefone" } });
    fireEvent.click(cont());
    expect(screen.getByRole("alert")).toHaveTextContent("Confirme a distância: o novo local fica a 5,6 km do local de hoje.");
    expect(screen.queryByTestId("fixar-confirmacao")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(cont());
    expect(screen.getByTestId("fixar-confirmacao")).toHaveTextContent("Distância do local de hoje até o novo: 5,6 km");
  });

  it("empresa sem local: o mapa abre na região padrão e não há distância", async () => {
    const { fake } = await renderDialog(
      target({ location: { ...BAIRRO, latitude: null, longitude: null, level: "NONE", label: "Sem local no mapa", precision: "CITY", basis: null } }),
    );
    expect(fake.map.setView).toHaveBeenCalledWith([-23.0, -46.9], 10);
    expect(fake.L.circleMarker).not.toHaveBeenCalled();
    expect(screen.getByText(/A empresa ainda não tem local no mapa/)).toBeInTheDocument();
    act(() => fake.drag(-23.1, -46.8));
    expect(screen.queryByText(/Distância do local de hoje/)).not.toBeInTheDocument();
  });

  it("cidade do cadastro fora da lista do IBGE: bloqueia e manda corrigir antes", async () => {
    await renderDialog(target({ cityRecognized: false }));
    expect(screen.getByRole("alert")).toHaveTextContent("corrija em “Corrigir endereço” antes de fixar no mapa");
    expect(cont()).toBeDisabled();
  });

  it("422 longe da cidade: volta ao mapa com a frase da API; 403 de papel: só Fechar", async () => {
    const { fake } = await renderDialog();
    act(() => fake.drag(-23.001, -46.901));
    fireEvent.change(reason(), { target: { value: "Liguei para a empresa" } });
    fireEvent.click(cont());
    h.mutateAsync.mockRejectedValueOnce(
      axiosError(422, { error: { code: "PIN_FAR_FROM_CITY", message: "Esse local fica a 62,3 km do centro de Valinhos/SP.", distanceKm: 62.3 } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e fixar no mapa" }));
    expect(await screen.findByText("Esse local fica a 62,3 km do centro de Valinhos/SP.")).toBeInTheDocument();
    expect(cont()).toBeInTheDocument();

    fireEvent.click(cont());
    h.mutateAsync.mockRejectedValueOnce(axiosError(403, { error: { code: "FORBIDDEN_ROLE", message: "x" } }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar e fixar no mapa" }));
    expect(await screen.findByText(/Só administrador ativo \(ADMIN ou SUPER_ADMIN\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar e fixar no mapa" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument();
  });
});
