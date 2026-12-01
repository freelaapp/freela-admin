import { fireEvent, screen } from "@testing-library/react";

/**
 * Vagas Empresa abre no painel desde a reunião de 30/11: a tabela fica no botão "Ver tabela".
 * Os testes que abrem a vaga pela linha da tabela passam antes por aqui.
 */
export function abrirTabela() {
  fireEvent.click(screen.getByRole("button", { name: /Ver tabela/ }));
}
