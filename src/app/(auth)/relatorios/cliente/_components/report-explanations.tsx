import { explainReport } from "@/modules/admin/application/client-report-presentation";
import type { ClientReport } from "@/modules/admin/infrastructure/client-report-api";

/** "Ver a conta": cada número do relatório com o que é, a conta e a fonte. Não vai para o PDF. */
export function ReportExplanations({ report }: { report: ClientReport }) {
  return (
    <details className="mt-4 max-w-[794px] rounded-xl border border-[#e5e5e5] bg-white print:hidden">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-[#1d1d1b]">
        Ver a conta de cada número
        <span className="block text-xs font-normal text-[#737373]">Só aqui na tela: não sai no PDF.</span>
      </summary>
      <dl className="divide-y divide-[#f0f0f0] border-t border-[#f0f0f0]">
        {explainReport(report).map((item) => (
          <div key={item.title} className="px-4 py-3 text-sm">
            <dt className="flex flex-wrap items-baseline justify-between gap-x-3 font-semibold text-[#1d1d1b]">
              <span>{item.title}</span>
              <span>{item.value}</span>
            </dt>
            <dd className="mt-1 space-y-1 text-[#424242]">
              <p>{item.what}</p>
              <p>
                <span className="font-medium text-[#1d1d1b]">Conta:</span> {item.how}
              </p>
              <p>
                <span className="font-medium text-[#1d1d1b]">De onde vem:</span> {item.source}
              </p>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
