"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  DollarSign,
  Gavel,
  MessageSquare,
  Users,
} from "lucide-react";

import {
  TAB_LABELS,
  caseTitle,
  dayLabel,
  dueLabel,
  whoLabel,
} from "@/modules/admin/application/cases-presentation";
import type { CaseGroup, CaseListItem } from "@/modules/admin/infrastructure/cases-api";
import { cn } from "@/lib/utils";

import { FOCUS } from "./case-states";

const ICONS: Record<CaseGroup, typeof Users> = {
  STAFFING: Users,
  PRESENCE: CalendarCheck,
  PENALTY: Gavel,
  MONEY: DollarSign,
  CONVERSATION: MessageSquare,
};

export interface CaseRowProps {
  item: CaseListItem;
  href: string;
  selected: boolean;
  myAdminId: string | null;
  /** Só na busca: a situação escrita. */
  showTab: boolean;
}

function ownerLabel(item: CaseListItem, myAdminId: string | null): string {
  if (!item.owner) return "Sem responsável";
  return item.owner.adminId === myAdminId ? "Com você" : `Com ${item.owner.name}`;
}

/** O prazo, quem se espera ou por que fechou, conforme a situação do caso. */
function whenLine(item: CaseListItem, showTab: boolean): string {
  if (item.tab === "CLOSED" && item.closed) {
    return showTab ? item.closed.label : `${item.closed.label} · ${dayLabel(item.closed.at)}`;
  }
  if (item.tab === "WAITING" && item.waiting) return item.waiting.label;
  return dueLabel(item);
}

function situation(item: CaseListItem): string {
  if (item.tab !== "CLOSED") return TAB_LABELS[item.tab];
  return item.closed ? `Resolvido em ${dayLabel(item.closed.at)}` : "Resolvido";
}

/** A linha inteira é um link. Sem código e sem valor em dinheiro: o valor certo está no caso. */
export function CaseRow({ item, href, selected, myAdminId, showTab }: CaseRowProps) {
  const Icon = ICONS[item.stage];
  const overdue = item.tab !== "CLOSED" && !!item.due?.overdue;
  const who = whoLabel(item);
  const tags = [
    showTab ? situation(item) : null,
    item.isLegacy ? "Antigo" : null,
    item.reopenCount === 1 ? "Reaberto" : null,
    item.reopenCount > 1 ? `Reaberto ${item.reopenCount} vezes` : null,
  ].filter((tag): tag is string => tag !== null);

  return (
    <li className="border-b border-[#e5e5e5]">
      <Link
        href={href}
        data-case-id={item.id}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "block min-h-11 space-y-0.5 border-l-4 px-3 py-3 xl:py-2 text-sm text-[#1d1d1b] hover:bg-[#f7f7f7] focus-visible:-outline-offset-2",
          FOCUS,
          selected ? "border-l-[#1d1d1b] bg-[#f7f7f7]" : "border-l-transparent",
        )}
      >
        <span className="flex gap-2 font-semibold">
          <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {caseTitle(item)}
          </span>
        </span>
        {who && <span className="block text-[#525252]">{who}</span>}
        {item.nextAction ? (
          <span className="flex gap-2 font-semibold">
            <ArrowRight className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.nextAction}</span>
          </span>
        ) : (
          <span className="block text-[#525252]">{item.reason}</span>
        )}
        {item.also && <span className="block text-[#525252]">{item.also}</span>}
        <span className={cn("block", overdue ? "text-[#b91c1c]" : "text-[#525252]")}>
          {overdue && <AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden="true" />}
          {whenLine(item, showTab)}
          {/* Caso resolvido não espera responsável. */}
          {!(item.tab === "CLOSED" && !item.owner) && ` · ${ownerLabel(item, myAdminId)}`}
        </span>
        {tags.length > 0 && (
          <span className="flex flex-wrap gap-1 pt-1">
            {tags.map((tag) => (
              <span key={tag} className="rounded bg-[#e5e5e5] px-1.5 text-sm sm:text-xs text-[#1d1d1b]">
                {tag}
              </span>
            ))}
          </span>
        )}
      </Link>
    </li>
  );
}
