"use client";

/**
 * Busca do topo (contrato das listas, 5.12): até 5 por grupo, e o grupo sem acesso é dito, não
 * fingido vazio. O resultado abre a lista já filtrada (ou a vaga, em Vagas Empresa).
 */
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getAdminSearch,
  type AdminSearchGroup,
  type AdminSearchHit,
  type AdminSearchResponse,
} from "@/modules/admin/infrastructure/admin-lists-api";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import { searchLink, type SearchLink } from "@/modules/shared/application/search-handoff";
import { classifySearch } from "@/modules/shared/application/use-server-table";
import { noMatchHint } from "@/modules/shared/domain/server-list-texts";

const DELAY_MS = 400;
const MAX_LENGTH = 80;
/** O mínimo da API (`SEARCH_TOO_SHORT`). */
const MIN = { letters: 3, digits: 4 };

/** Na ordem da tela. `list` = abre a lista buscando o termo; vaga abre pelo código. */
const GROUPS: { key: AdminSearchGroup; label: string; list?: (term: string) => SearchLink }[] = [
  { key: "contractors", label: "Empresas", list: (term) => searchLink("/empresas", "q", term) },
  { key: "freelancers", label: "Freelancers", list: (term) => searchLink("/freelancers", "q", term) },
  { key: "vacancies", label: "Vagas" },
  { key: "users", label: "Usuários", list: (term) => searchLink("/usuarios", "busca", term) },
];

interface Option {
  id: string;
  link: SearchLink;
  title: string;
  subtitle?: string | null;
  seeAll?: boolean;
  /** `/jobs` só lê `?vaga=` ao abrir a tela: estando nela, o link recarrega a página. */
  reload?: boolean;
}

const joined = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} e ${words[words.length - 1]}` : words.join("");

function failureText(error: unknown) {
  const { status } = apiErrorOf(error);
  if (status === 429) return "Muitas buscas em pouco tempo. Espere um minuto e toque em Tentar de novo.";
  if (status === 404) return "A busca ainda não está disponível neste ambiente.";
  if (status === 403) return "Seu acesso não permite esta busca.";
  // Só a falha sem resposta manda olhar a conexão.
  if (status === null && axios.isAxiosError(error)) {
    return "Não conseguimos buscar. Confira a conexão e toque em Tentar de novo.";
  }
  return "O servidor não respondeu direito. Toque em Tentar de novo.";
}

/**
 * O que a lista procura ao abrir um resultado: o nome, quando foi pelo nome que ele foi achado.
 * Achado por telefone, documento, e-mail ou outro campo, vale o que foi digitado: um nome comum
 * traria centenas de linhas, sem garantia de a pessoa clicada estar na primeira página.
 */
function termFor(title: string, typed: string) {
  const byName =
    classifySearch(typed, MIN)?.kind === "letters" &&
    title.toLocaleLowerCase("pt-BR").includes(typed.toLocaleLowerCase("pt-BR"));
  return byName ? title.slice(0, MAX_LENGTH) : typed;
}

/** Os grupos com o endereço de cada linha. */
function groupsOf(response: AdminSearchResponse, term: string, pathname: string, prefix: string) {
  return GROUPS.flatMap(({ key, label, list }) => {
    const hits: AdminSearchHit[] = response.data[key];
    if (!hits.length) return [];
    const options: Option[] = hits.map((hit) => {
      return {
        id: `${prefix}-${key}-${hit.id}`,
        title: hit.title,
        subtitle: hit.subtitle,
        link: list
          ? list(termFor(hit.title, term))
          : { href: `/jobs?vaga=${encodeURIComponent(hit.id)}`, onClick: () => {} },
        reload: !list && pathname === "/jobs",
      };
    });
    if (list) {
      options.push({ id: `${prefix}-${key}-all`, title: `Ver todos em ${label}`, link: list(term), seeAll: true });
    }
    return [{ key, label, options }];
  });
}

export function AdminSearchBox() {
  const pathname = usePathname();
  const prefix = useId();
  const listId = `${prefix}-lista`;
  const [text, setText] = useState("");
  const [applied, setApplied] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const typed = text.trim();
  useEffect(() => {
    const timer = setTimeout(() => setApplied(typed), DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const valid = classifySearch(typed, MIN);
  const query = useQuery({
    queryKey: ["admin", "search", applied],
    queryFn: ({ signal }) => getAdminSearch(applied, signal),
    enabled: !!classifySearch(applied, MIN),
    // O termo pode ser o telefone de alguém: fica pouco tempo na memória.
    staleTime: 30_000,
    gcTime: 60_000,
    retry: false,
    refetchOnReconnect: false,
  });

  // Só vale o resultado do que está escrito agora.
  const current = !!valid && applied === typed;
  const failed = current && query.isError && !query.isFetching;
  const response = current && !failed ? query.data : undefined;
  const groups = response ? groupsOf(response, typed, pathname, prefix) : [];
  const options = groups.flatMap((group) => group.options);
  const activeOption = open ? options[active] : undefined;
  const shown = open && typed !== "";

  const hidden = GROUPS.filter((g) => response?.hidden.includes(g.key)).map((g) => g.label);
  const hasFreelancers = !!response?.data.freelancers.length;
  // Quem está em Freelancers não vem em Usuários: não dá para dizer que ali não há nada.
  const emptyVisible = GROUPS.filter(
    (g) =>
      response &&
      !response.hidden.includes(g.key) &&
      !response.data[g.key].length &&
      !(g.key === "users" && hasFreelancers),
  ).map((g) => g.label);
  const notRepeated = hasFreelancers && !response?.hidden.includes("users");

  const clear = () => {
    setText("");
    setApplied("");
    setActive(-1);
  };

  const move = (step: number) => {
    const next = Math.max(0, Math.min(active + step, options.length - 1));
    setActive(next);
    document.getElementById(options[next]?.id ?? "")?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      clear();
    } else if (e.key === "Enter") {
      e.preventDefault();
      setOpen(true);
      // O clique de verdade no link: um caminho só para teclado, dedo e mouse.
      if (activeOption) document.getElementById(activeOption.id)?.click();
      else setApplied(typed);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (options.length) move(e.key === "ArrowDown" ? 1 : -1);
    }
  };

  const picked = (option: Option) => (e: React.MouseEvent) => {
    option.link.onClick(e);
    // Em outra aba a pessoa continua aqui. E link fora da tela não navega: quando vai recarregar,
    // a caixa fica como está.
    if (e.ctrlKey || e.metaKey || e.shiftKey || option.reload) return;
    clear();
    setOpen(false);
  };

  const renderOption = (option: Option) => {
    const props = {
      id: option.id,
      role: "option",
      "aria-selected": option.id === activeOption?.id,
      tabIndex: -1,
      href: option.link.href,
      onClick: picked(option),
      className: cn(
        "flex min-h-11 flex-col justify-center rounded-md px-3 py-1.5 text-sm text-[#1d1d1b] hover:bg-[#f7f7f7]",
        option.id === activeOption?.id && "bg-[#f7f7f7] ring-2 ring-inset ring-[#1d1d1b]",
      ),
      children: option.seeAll ? (
        <span className="font-medium underline">{option.title}</span>
      ) : (
        <>
          <span className="break-words">{option.title}</span>
          {option.subtitle && <span className="break-words text-xs text-[#525252]">{option.subtitle}</span>}
        </>
      ),
    };
    return option.reload ? <a key={option.id} {...props} /> : <Link key={option.id} {...props} />;
  };

  return (
    <div
      className="min-w-0 flex-1 max-w-md sm:relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525252]" />
        <input
          type="text"
          role="combobox"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={MAX_LENGTH}
          aria-label="Buscar no painel"
          aria-expanded={shown && options.length > 0}
          aria-controls={shown && options.length > 0 ? listId : undefined}
          aria-activedescendant={shown ? activeOption?.id : undefined}
          placeholder="Buscar empresas, freelancers, vagas e usuários"
          value={text}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="h-11 w-full text-ellipsis rounded-lg border-none bg-[#f7f7f7] pl-9 pr-11 text-base text-[#1d1d1b] placeholder:text-[#525252] focus:outline-none focus:ring-2 focus:ring-[#1d1d1b] md:h-9 md:text-sm"
        />
        {text && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={clear}
            className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-[#525252] md:h-9 md:w-9"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        )}
      </div>

      {shown && (
        // O foco fica no campo: o toque num resultado não pode tirá-lo antes do clique.
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-2 top-full z-30 max-h-[70vh] overflow-y-auto rounded-lg border border-[#e5e5e5] bg-white p-1 shadow-lg sm:inset-x-auto sm:left-0 sm:mt-1 sm:w-[28rem]"
        >
          {options.length > 0 && (
            <div id={listId} role="listbox" aria-label="Resultados da busca">
              {groups.map((group) => (
                <div key={group.key} role="group" aria-labelledby={`${prefix}-${group.key}`}>
                  <p id={`${prefix}-${group.key}`} className="px-3 pt-2 text-xs font-semibold text-[#525252]">
                    {group.label}
                  </p>
                  {group.options.map(renderOption)}
                </div>
              ))}
            </div>
          )}
          <div role="status" className="space-y-1 px-3 py-2 text-xs text-[#525252] empty:p-0">
            {!valid ? (
              <p>Digite pelo menos 3 letras ou 4 números.</p>
            ) : failed ? null : !response ? (
              <p>Procurando…</p>
            ) : (
              <>
                {!options.length && emptyVisible.length > 0 && (
                  <>
                    <p>Nada encontrado para “{typed}”.</p>
                    <p>{noMatchHint(valid.kind, true)}</p>
                  </>
                )}
                {options.length > 0 && emptyVisible.length > 0 && <p>Nada em {joined(emptyVisible)}.</p>}
                {hidden.map((label) => (
                  <p key={label}>Seu acesso não inclui {label}.</p>
                ))}
                {options.length > 0 && (
                  <p>
                    Mostra até 5 de cada grupo.
                    {notRepeated && " Quem aparece em Freelancers não se repete em Usuários."}
                  </p>
                )}
              </>
            )}
          </div>
          {failed && (
            <div className="space-y-2 px-3 py-2 text-sm">
              <p role="alert" className="text-red-700">{failureText(query.error)}</p>
              <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => void query.refetch()}>
                Tentar de novo
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
