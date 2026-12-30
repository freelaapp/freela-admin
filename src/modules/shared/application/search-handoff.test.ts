import { afterEach, describe, expect, it, vi } from "vitest";

import { onSearchHandOff, peekSearch, searchLink, takeSearch } from "./search-handoff";

const click = (extra: Partial<Record<"ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "defaultPrevented", boolean>> = {}) => ({
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...extra,
});

afterEach(() => {
  takeSearch("/freelancers");
  takeSearch("/usuarios");
});

describe("searchLink — o que pode ficar no endereço", () => {
  it.each(["Ana Modelo", "João d'Ávila", "Maria-Clara", "ana mo"])("%s é só nome: vai no endereço", (term) => {
    const link = searchLink("/freelancers", "q", term);
    expect(link.href).toBe(`/freelancers?${new URLSearchParams({ q: term })}`);
    link.onClick(click());
    expect(peekSearch("/freelancers")).toBeUndefined();
  });

  it.each([
    "(11) 98888-7777",
    "+5511988887777",
    "11987",
    "123.456.789-09",
    "12.345.678/0001-90",
    "ana@exemplo.com",
    "ana@",
    "ana.modelo",
    "CPF 123",
    "Bar 1900",
  ])("%s não é só nome: fica fora do endereço e vai pela memória da página", (term) => {
    const link = searchLink("/usuarios", "busca", term);
    expect(link.href).toBe("/usuarios");
    link.onClick(click());
    expect(peekSearch("/usuarios")).toBe(term);
  });

  it.each(["ctrlKey", "metaKey", "shiftKey", "altKey", "defaultPrevented"] as const)(
    "com %s o clique não troca esta página: nada fica guardado",
    (key) => {
      searchLink("/usuarios", "busca", "ana@exemplo.com").onClick(click({ [key]: true }));
      expect(peekSearch("/usuarios")).toBeUndefined();
    },
  );
});

describe("entrega da busca", () => {
  it("é de uma tela só, e só uma vez", () => {
    searchLink("/usuarios", "busca", "11988887777").onClick(click());
    expect(takeSearch("/freelancers")).toBeUndefined();
    expect(takeSearch("/usuarios")).toBe("11988887777");
    expect(takeSearch("/usuarios")).toBeUndefined();
  });

  it("avisa a lista que já está aberta, até ela sair", () => {
    const heard = vi.fn();
    const stop = onSearchHandOff(heard);
    searchLink("/usuarios", "busca", "11988887777").onClick(click());
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    searchLink("/usuarios", "busca", "11988887777").onClick(click());
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
