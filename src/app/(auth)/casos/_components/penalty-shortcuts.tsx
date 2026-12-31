"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { filtersFromParams } from "@/modules/admin/application/cases-presentation";
import { isPenaltyLadderDisabled } from "@/modules/admin/application/suspensions-presentation";
import { batchHref, useCaseBatchAvailable } from "@/modules/admin/application/use-case-batch";
import { useSuspensions } from "@/modules/admin/application/use-suspensions";
import { useAuth } from "@/modules/auth/application/use-auth";
import { cn } from "@/lib/utils";

import { SuspendDialog } from "../../suspensoes/_components/suspension-dialogs";
import { LINK_BUTTON, TOUCH } from "./case-states";

/**
 * Em Punição: o que a tela Suspensões fazia e não é caso. Só para quem tem a área Freelancers. No
 * celular e na coluna de 380 px do computador abrem do botão "Mais", para os casos virem antes.
 */
export function PenaltyShortcuts() {
  const allowed = useAuth().hasPermission("FREELANCERS");
  // Só para saber se as suspensões estão ligadas na API: desligadas, a tela delas também não suspende.
  const { data, error } = useSuspensions("active", allowed);
  const batch = useCaseBatchAvailable(allowed);
  const filters = filtersFromParams(useSearchParams());
  const [open, setOpen] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!allowed) return null;

  const close = () => {
    setSuspending(false);
    // O Dialog não devolve o foco a quem o abriu.
    button.current?.focus();
  };
  return (
    <>
      <Button
        variant="outline"
        aria-expanded={open}
        aria-label="Mais ações de Punição"
        className={cn("px-3 sm:hidden xl:inline-flex", TOUCH)}
        onClick={() => setOpen((value) => !value)}
      >
        Mais
        <ChevronDown className={cn("h-4 w-4", open && "rotate-180")} aria-hidden="true" />
      </Button>
      <div
        className={cn(
          "w-full flex-wrap items-center gap-x-4 gap-y-1 text-sm",
          open ? "flex" : "hidden sm:flex xl:hidden",
        )}
      >
        {data && !isPenaltyLadderDisabled(error) && (
          <Button
            ref={button}
            variant="outline"
            className={TOUCH}
            onClick={() => setSuspending(true)}
          >
            Suspender alguém
          </Button>
        )}
        <Link href="/suspensoes" className={LINK_BUTTON}>
          Ver quem está suspenso
          <span aria-hidden="true" className="ml-1">
            ›
          </span>
        </Link>
        {batch && (
          <Link
            href={batchHref(filters.topic === "TALK" ? "TALK_WAITED" : "NO_CONTEST", filters)}
            className={LINK_BUTTON}
            // A volta do lote traz o foco para cá (`cases-pane.tsx`).
            data-batch-link
          >
            Resolver vários de uma vez
            <span aria-hidden="true" className="ml-1">
              ›
            </span>
          </Link>
        )}
      </div>
      {suspending && <SuspendDialog onClose={close} />}
    </>
  );
}
