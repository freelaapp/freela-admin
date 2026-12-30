/**
 * Abrir uma lista já com a busca feita, sem pôr telefone, documento ou e-mail no endereço da página:
 * o endereço fica no histórico do navegador e nos registros de quem hospeda o painel. O `Link` do
 * Next pede a página antes mesmo do clique, então tirar o termo depois de abrir não adiantaria.
 *
 * Nome continua no endereço (dá para recarregar e abrir em outra aba). O resto vai pela memória da
 * página, para a próxima lista daquele caminho (`useServerTable`), uma vez só. Em outra aba a busca
 * não vai junto: a lista abre inteira.
 */

/** Só letras, espaço, apóstrofo e hífen. Com número, ponto ou @ pode ser telefone, documento ou e-mail. */
const ONLY_NAME = /^[\p{L}\p{M}\s'’-]+$/u;

type LinkClick = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "defaultPrevented">;

export interface SearchLink {
  href: string;
  onClick(event: LinkClick): void;
}

let pending: { path: string; term: string } | null = null;
const listeners = new Set<() => void>();

/** O endereço e o clique do link que abre `path` buscando `term`. `param` = de onde a lista lê a busca. */
export function searchLink(path: string, param: string, term: string): SearchLink {
  if (ONLY_NAME.test(term)) {
    return { href: `${path}?${new URLSearchParams({ [param]: term })}`, onClick: () => {} };
  }
  return {
    href: path,
    onClick: (event) => {
      // Outra aba, outra janela ou baixar o link: esta página não muda de tela.
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      pending = { path, term };
      listeners.forEach((listener) => listener());
    },
  };
}

/** A busca à espera desta tela, sem gastá-la. */
export function peekSearch(path: string): string | undefined {
  return pending?.path === path ? pending.term : undefined;
}

/** A busca à espera desta tela; depois disso, esquecida. */
export function takeSearch(path: string): string | undefined {
  const term = peekSearch(path);
  if (term !== undefined) pending = null;
  return term;
}

/** Avisa a lista que já está aberta. Devolve como parar. */
export function onSearchHandOff(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
