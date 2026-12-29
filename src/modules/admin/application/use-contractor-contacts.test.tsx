import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ contacts: vi.fn() }));
vi.mock("../infrastructure/admin-lists-api", () => ({ getContractorContacts: h.contacts, CONTACTS_BATCH: 100 }));

import { useContractorContacts } from "./use-contractor-contacts";

function setup(initial: (string | undefined)[]) {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ ids }) => useContractorContacts(ids), { wrapper, initialProps: { ids: initial } });
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${String(i).padStart(3, "0")}`);

describe("useContractorContacts", () => {
  beforeEach(() => {
    h.contacts.mockReset();
    h.contacts.mockImplementation(async (batch: string[]) => batch.map((id) => ({ id, contactPhone: `tel-${id}` })));
  });
  afterEach(cleanup);

  it("pede sem repetir e em partes de até 100; sem empresa na tela, não pede nada", async () => {
    setup([]);
    expect(h.contacts).not.toHaveBeenCalled();
    const { result } = setup([...ids(150), "c000", undefined]);
    await waitFor(() => expect(result.current.contactOf("c149")?.contactPhone).toBe("tel-c149"));
    expect(h.contacts.mock.calls.map((c) => c[0].length)).toEqual([100, 50]);
  });

  it("entrou uma empresa nova: as que já vieram não somem enquanto a resposta não chega", async () => {
    const { result, rerender } = setup(["c1"]);
    await waitFor(() => expect(result.current.contactOf("c1")).toBeDefined());
    h.contacts.mockImplementation(() => new Promise(() => {}));
    rerender({ ids: ["c1", "c2"] });
    expect(result.current.contactOf("c1")?.contactPhone).toBe("tel-c1");
  });

  it("falhou: avisa, e tentar de novo pede outra vez", async () => {
    h.contacts.mockRejectedValueOnce(new Error("fora"));
    const { result } = setup(["c1"]);
    await waitFor(() => expect(result.current.isError).toBe(true));
    result.current.retry();
    await waitFor(() => expect(result.current.contactOf("c1")?.contactPhone).toBe("tel-c1"));
    expect(result.current.isError).toBe(false);
  });
});
