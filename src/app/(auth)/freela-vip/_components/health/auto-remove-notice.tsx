import { autoRemoveNotice } from "@/modules/admin/application/vip-health-presentation";
import type { VipAutoRemove } from "@/modules/admin/infrastructure/vip-health-api";

/** Saída automática (falta ou nota): diz se está ligada e quem se enquadra agora, com o motivo de cada um. */
export function AutoRemoveNotice({ autoRemove, minRating }: { autoRemove: VipAutoRemove; minRating: number }) {
  const { title, text } = autoRemoveNotice(autoRemove, minRating);
  const leaving = autoRemove.leaving ?? [];
  return (
    <section aria-label="Saída automática" className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-[13px] text-[#475569]">
      <h3 className="font-semibold text-[#0F172A]">{title}</h3>
      <p className="mt-1">{text}</p>
      {leaving.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {leaving.map((p) => (
            <li key={p.providerGlobalId}>
              <span className="font-medium text-[#0F172A]">{p.name}</span>: {p.reason}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
