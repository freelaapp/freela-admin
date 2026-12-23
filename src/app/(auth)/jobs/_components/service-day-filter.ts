/**
 * Filtro de "Vagas Empresa" pelo DIA DO SERVIÇO (pedido do Denner, 23/12/2026).
 *
 * O atalho guarda o NOME do dia ("hoje"), não a data: o painel fica aberto de um dia para o outro,
 * e "Hoje" tem de virar junto. "" = sem filtro; o resto é um dia "AAAA-MM-DD" do calendário.
 */
export type AtalhoDeDia = "ontem" | "hoje" | "amanha";

export const ATALHOS_DE_DIA: { id: AtalhoDeDia; label: string; desloca: number }[] = [
  { id: "ontem", label: "Ontem", desloca: -1 },
  { id: "hoje", label: "Hoje", desloca: 0 },
  { id: "amanha", label: "Amanhã", desloca: 1 },
];

/** O dia "AAAA-MM-DD" (Brasília) que o filtro escolhe, ou "" sem filtro. */
export function diaDoFiltro(filtro: string, agora: number = Date.now()): string {
  const atalho = ATALHOS_DE_DIA.find((a) => a.id === filtro);
  if (!atalho) return filtro;
  return new Date(agora + atalho.desloca * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);
}
