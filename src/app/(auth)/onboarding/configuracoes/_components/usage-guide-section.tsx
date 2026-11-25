import type { OrientationUsageGuideSettings } from "@/modules/admin/infrastructure/orientation-api";

/** "6 min 5 s" (a duração do vídeo vem em segundos). */
export function durationLabel(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const min = Math.floor(total / 60);
  const s = total % 60;
  if (min === 0) return `${s} s`;
  return s === 0 ? `${min} min` : `${min} min ${s} s`;
}

/** "2026-12-01" → "01/12/2026". */
function versionLabel(code: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(code);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : code;
}

/**
 * Risco trabalhista F4 (5, A12; `ux-f3-f4.md` §7.9): com a orientação de uso, só para leitura, o vídeo
 * em vigor (link, duração e tamanho) e a versão das regras de uso. A troca do vídeo e das regras é por
 * script de operação (Q20), não por tela.
 */
export function UsageGuideSection({ guide }: { guide: OrientationUsageGuideSettings }) {
  return (
    <section className="mb-4 rounded-xl border border-[#e5e5e5] bg-white p-5" aria-labelledby="usage-guide-title">
      <h2 id="usage-guide-title" className="text-base font-semibold text-[#1d1d1b]">
        Orientação de uso da plataforma
      </h2>
      <dl className="mt-3 grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
        <div>
          <dt className="font-medium text-[#1d1d1b]">Vídeo da orientação</dt>
          <dd className="text-[#525252]">
            <a href={guide.video.url} target="_blank" rel="noopener noreferrer" className="underline">
              Abrir o vídeo
            </a>
            {` · ${durationLabel(guide.video.durationSec)}`}
            {guide.video.sizeMb !== null ? ` · ${guide.video.sizeMb} MB` : ""}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[#1d1d1b]">Versão das regras de uso</dt>
          <dd className="text-[#525252]">
            {versionLabel(guide.version.code)}
            {guide.version.legalReviewPending && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                Texto em revisão pelo jurídico
              </span>
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-[#737373]">
        Faltar ao encontro ao vivo não trava: o vídeo sempre libera. Por isso o limite de faltas não aparece mais.
      </p>
    </section>
  );
}
