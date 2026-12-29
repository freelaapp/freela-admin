import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ options: vi.fn(), contacts: vi.fn(), create: vi.fn(), companies: true }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({
  getContractorOptions: h.options,
  getContractorContacts: h.contacts,
  CONTACTS_BATCH: 100,
}));
vi.mock("@/modules/admin/application/use-admin-fixed-jobs", () => ({
  useAdminFixedJobs: () => ({ data: [], isLoading: false, isError: false }),
  useCreateAdminFixedJob: () => ({ mutate: h.create, isPending: false }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/vagas-fixas",
}));
vi.mock("@/modules/admin/infrastructure/fixed-jobs-api", async (orig) => ({
  ...(await orig<object>()),
  getFixedJobPostsPage: async () => ({ data: [], page: { limit: 50, nextCursor: null }, total: { value: 0, approx: false } }),
}));
vi.mock("@/modules/admin/application/use-admin-consultants", () => ({ useAdminConsultants: () => ({ data: [] }) }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ hasPermission: (area: string) => area !== "COMPANIES" || h.companies }),
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));

import VagasFixasPage from "../page";

const option = (n: string) => ({ id: `c${n}`, userId: `u${n}`, name: `Bar ${n}`, contactName: null, city: "Osasco", uf: "SP" });
const contact = (n: string, over: Record<string, string | null> = {}) => ({
  id: `c${n}`, userId: `u${n}`, companyName: `Bar ${n}`, contactName: null,
  contactPhone: `1190000000${n}`, contactEmail: `contato${n}@exemplo.com`, registrationEmail: null,
  billingMode: null, billingModeLabel: null, ...over,
});

const email = () => screen.getByLabelText("E-mail de contato");
const phone = () => screen.getByLabelText("Telefone de contato");

async function openAndChoose(n: string) {
  const field = screen.getByRole("combobox", { name: "Empresa *" });
  fireEvent.focus(field);
  fireEvent.click(field);
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(`Bar ${n}`) }));
}

describe("Vagas fixas: empresa pelo seletor e contato depois", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.companies = true;
    h.options.mockResolvedValue({ data: [option("1"), option("2")], hasMore: false });
    h.contacts.mockImplementation(async (ids: string[]) => ids.map((id) => contact(id.slice(1))));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VagasFixasPage />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Criar vaga/ })[0]);
  });
  afterEach(cleanup);

  it("nome e cidade entram na hora; e-mail e telefone chegam depois, pelo código da empresa", async () => {
    await openAndChoose("1");
    expect(screen.getByLabelText("Nome da empresa na vaga *")).toHaveValue("Bar 1");
    expect(screen.getByLabelText("Localidade *")).toHaveValue("Osasco/SP");
    await waitFor(() => expect(email()).toHaveValue("contato1@exemplo.com"));
    expect(phone()).toHaveValue("11900000001");
    expect(h.contacts).toHaveBeenCalledWith(["c1"]);

    // Trocando de empresa, o que veio da anterior dá lugar ao da nova.
    await openAndChoose("2");
    await waitFor(() => expect(email()).toHaveValue("contato2@exemplo.com"));
  });

  it("não apaga o que a pessoa digitou", async () => {
    fireEvent.change(email(), { target: { value: "eu@digitei.com" } });
    await openAndChoose("1");
    await waitFor(() => expect(phone()).toHaveValue("11900000001"));
    expect(email()).toHaveValue("eu@digitei.com");
    await openAndChoose("2");
    await waitFor(() => expect(phone()).toHaveValue("11900000002"));
    expect(email()).toHaveValue("eu@digitei.com");
  });

  it("se o contato não vier, pede para preencher à mão", async () => {
    h.contacts.mockRejectedValue(new Error("fora"));
    await openAndChoose("1");
    expect(await screen.findByText("Não conseguimos trazer o contato. Preencha à mão.")).toBeInTheDocument();
  });

  const semEmail = () =>
    h.contacts.mockImplementation(async (ids: string[]) =>
      ids.map((id) => contact(id.slice(1), { contactEmail: null })),
    );

  it("sem a área Empresas o e-mail não vem: diz por quê, e some quando a pessoa digita", async () => {
    h.companies = false;
    semEmail();
    await openAndChoose("1");
    const aviso = "E-mail não liberado para a sua área. Preencha à mão.";
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    expect(phone()).toHaveValue("11900000001");
    fireEvent.change(email(), { target: { value: "eu@digitei.com" } });
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
  });

  it("com a área Empresas e sem e-mail no cadastro: diz que a empresa não tem", async () => {
    semEmail();
    await openAndChoose("1");
    expect(await screen.findByText("Esta empresa não tem e-mail cadastrado. Preencha à mão.")).toBeInTheDocument();
  });

  it("escolher a mesma empresa de novo não apaga o que a tela preencheu", async () => {
    await openAndChoose("1");
    await waitFor(() => expect(email()).toHaveValue("contato1@exemplo.com"));
    await openAndChoose("1");
    expect(email()).toHaveValue("contato1@exemplo.com");
    expect(phone()).toHaveValue("11900000001");
  });

  it("empresa sem nome: o campo da vaga fica em branco para a pessoa escrever", async () => {
    h.options.mockResolvedValue({ data: [option("1"), { ...option("2"), name: "" }], hasMore: false });
    const name = () => screen.getByLabelText("Nome da empresa na vaga *");
    await openAndChoose("1");
    expect(name()).toHaveValue("Bar 1");
    const field = screen.getByRole("combobox", { name: "Empresa *" });
    fireEvent.focus(field);
    fireEvent.click(field);
    fireEvent.click(await screen.findByRole("option", { name: /Empresa sem nome/ }));
    // Nem o texto da lista, nem o nome da empresa anterior.
    expect(name()).toHaveValue("");
  });
});
