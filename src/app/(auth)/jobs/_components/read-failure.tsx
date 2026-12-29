import { Button } from "@/components/ui/button";

/** Uma leitura de apoio falhou: diz o que pode estar errado na tela e deixa tentar de novo. */
export function ReadFailure({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-[#8a5300]">
      {text}
      <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-0" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

export const OUTREACH_FAILED =
  "Não conseguimos ler os avisos destas vagas. Confira antes de reenviar: o que já saiu pode não aparecer.";
export const CHECKLIST_FAILED =
  "Não conseguimos ler o que a equipe já marcou nestas vagas. Um item pode aparecer como “falta” sem faltar.";
