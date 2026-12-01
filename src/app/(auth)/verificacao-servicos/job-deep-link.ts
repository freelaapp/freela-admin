/**
 * "Decidir em Verificação de serviços" da Fila do suporte (lote da reunião de 30/11, presença R6):
 * `/verificacao-servicos?job=<id>` abre a decisão daquele serviço. Mesmo molde do `?vaga=` de Vagas
 * Empresa (`vacancy-deep-link.ts`): lido de `window.location` num efeito, sem `useSearchParams`.
 * Devolve o id, ou null quando o parâmetro falta ou não parece um id.
 */
export function jobIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get("job")?.trim();
  return id && /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : null;
}
