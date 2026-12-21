import "@testing-library/jest-dom";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { VacancyCandidacyProvider } from "@/modules/admin/infrastructure/admin-api";

import { CandidateFacts } from "./candidate-summary";

const dados = (over: Partial<VacancyCandidacyProvider> = {}): VacancyCandidacyProvider => ({
  profileImage: null,
  jobTitle: "Atendente",
  bio: null,
  tier: "PRATA",
  tierLabel: "Prata",
  averageRating: 4.75,
  totalRatings: 8,
  completedServices: 6,
  totalCompletedServices: 11,
  age: 24,
  reputationScore: 87,
  lowPriority: false,
  distanceInKm: 6.3,
  distanceApprox: false,
  neighborhood: "Bela Vista",
  city: "São Paulo",
  uf: "SP",
  curriculum: null,
  presentationVideoUrl: null,
  providerGlobalId: "pg-1",
  ...over,
});

/**
 * Selo "VIP da loja" (cartão dcb1869b, 20/12/2026): a API manda `provider.isVipOfContractor`
 * só quando é `true`. `CandidateFacts` serve a lista, o "Escolher titular e suplentes" e o perfil.
 */
describe("CandidateFacts: selo VIP da loja", () => {
  // Limpeza à mão: rodando vários arquivos no mesmo processo, a automática só vale para o primeiro.
  afterEach(cleanup);

  it("isVipOfContractor true: mostra 'VIP da loja' ao lado do nível, com a dica", () => {
    render(<CandidateFacts provider={dados({ isVipOfContractor: true })} />);
    const selo = screen.getByTestId("selo-vip-da-loja");

    expect(selo).toHaveTextContent("VIP da loja");
    expect(selo).toHaveAttribute("title", "Está no grupo VIP desta loja");
    // Na mesma fileira do nível, depois dele.
    const nivel = screen.getByText("Prata");
    expect(selo.parentElement).toBe(nivel.parentElement);
    expect(nivel.compareDocumentPosition(selo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Não depende só da cor: tem ícone (que o leitor de tela pula) e texto.
    expect(selo.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("pílula cheia no âmbar com texto escuro (nunca branco sobre âmbar), que não quebra no meio", () => {
    render(<CandidateFacts provider={dados({ isVipOfContractor: true })} />);
    const selo = screen.getByTestId("selo-vip-da-loja");

    expect(selo).toHaveClass("rounded-full", "bg-[#eca826]", "text-[#1d1d1b]");
    expect(selo).toHaveClass("shrink-0", "whitespace-nowrap");
    expect(selo.className).not.toMatch(/text-white/);
  });

  it("no perfil (textos grandes) o selo também aparece", () => {
    render(<CandidateFacts provider={dados({ isVipOfContractor: true })} large hideDistance />);
    expect(screen.getByText("VIP da loja")).toBeInTheDocument();
  });

  it("sem o campo (API de antes ou chave desligada): os dados ficam como eram, sem selo", () => {
    render(<CandidateFacts provider={dados()} />);

    expect(screen.queryByTestId("selo-vip-da-loja")).not.toBeInTheDocument();
    expect(screen.queryByText("VIP da loja")).not.toBeInTheDocument();
    expect(screen.getByText("Atendente")).toBeInTheDocument();
    expect(screen.getByText("Prata")).toBeInTheDocument();
    // A fileira do nível segue só com a função e o nível.
    expect(screen.getByText("Prata").parentElement?.children).toHaveLength(2);
  });

  it("só o true exato conta: false e texto 'true' não acendem o selo", () => {
    render(<CandidateFacts provider={dados({ isVipOfContractor: false })} />);
    render(
      <CandidateFacts
        provider={dados({ isVipOfContractor: "true" as unknown as boolean })}
      />,
    );
    expect(screen.queryByTestId("selo-vip-da-loja")).not.toBeInTheDocument();
  });
});
