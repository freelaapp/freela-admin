import { Network } from "lucide-react";

/**
 * Selo "Premium" (Freela VIP reformulado, entrega 4). Só INFORMA que a empresa
 * está no plano Premium. Ícone e texto, nunca só a cor. Sem o campo da API
 * (chave GRANDES_REDES_BADGE_ENABLED desligada), nada é desenhado.
 *
 * O plano Premium (código ENTERPRISE) se chamava "Grandes Redes" até 12/2026; o
 * nome mudou só no texto, por isso o componente, o campo `isGrandesRedes`, o
 * test id e a chave da API seguem com o nome antigo.
 */
export function GrandesRedesBadge({
  isGrandesRedes,
  className = "",
}: {
  isGrandesRedes?: boolean | null;
  className?: string;
}) {
  if (!isGrandesRedes) return null;
  return (
    <span
      data-testid="selo-grandes-redes"
      title="Empresa do plano Premium"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-[#c7d2fe] bg-[#eef2ff] px-2 py-0.5 text-[11px] font-medium text-[#3730a3] ${className}`}
    >
      <Network className="h-3 w-3 shrink-0" aria-hidden="true" />
      Premium
    </span>
  );
}
