import { Badge } from "@/components/ui/badge";
import { badgeForCode, HEALTH_BADGE_META } from "@/modules/admin/application/vip-health-presentation";

/** O selo nunca usa só cor: tem sempre ícone e texto (✗ / ! / ✓ + palavra). */
export function HealthBadge({ code }: { code: string }) {
  const m = HEALTH_BADGE_META[badgeForCode(code)];
  return (
    <Badge variant={m.variant} className="w-fit">
      <span aria-hidden className="mr-1">{m.icon}</span>
      {m.label}
    </Badge>
  );
}
