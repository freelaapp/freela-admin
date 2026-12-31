import { forwardRef } from "react";

import { formatInstantDate } from "@/lib/date.utils";
import { cn } from "@/lib/utils";
import {
  STATUS_TEXT,
  changeLine,
  changeValue,
  notCompletedText,
  overtimeText,
  periodText,
  ratingCountText,
  ratingText,
  reportMoney,
  reportPct,
  shorten,
  weeksText,
} from "@/modules/admin/application/client-report-presentation";
import type { ClientReport, ReportRating } from "@/modules/admin/infrastructure/client-report-api";
import css from "./client-report-sheet.module.css";

function BlockTitle({ number, children }: { number: number; children: string }) {
  return (
    <div className={css.title}>
      <div className={css.number}>{number}</div>
      <h3 className={css.titleText}>{children}</h3>
      <div className={css.rule} />
    </div>
  );
}

function Card({
  label,
  value,
  delta,
  foot,
  children,
}: {
  label: string;
  value: string;
  /** Variação ao lado do número, quando a linha de baixo já tem outro uso. */
  delta?: string | null;
  foot?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={css.card}>
      <div className={css.label}>{label}</div>
      <div className={css.valueRow}>
        <span className={cn(css.value, value.length > 13 && css.valueLong)}>{value}</span>
        {delta ? <span className={css.delta}>{delta}</span> : null}
      </div>
      {children ?? <div className={css.foot}>{foot}</div>}
    </div>
  );
}

function Bar({ pct }: { pct: number }) {
  return (
    <div className={css.track}>
      <div className={css.fill} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

function Rating({ label, hint, rating }: { label: string; hint: string; rating: ReportRating }) {
  return (
    <div className={css.rating}>
      <div className={css.label}>{label}</div>
      <div className={css.small}>{hint}</div>
      <div className={css.bigRow}>
        <span className={css.big}>{ratingText(rating.average)}</span>
        <span className={css.muted}>{ratingCountText(rating.count)}</span>
      </div>
      <Bar pct={((rating.average ?? 0) / 5) * 100} />
    </div>
  );
}

/**
 * A folha do relatório: UMA página A4, igual na tela, no PDF e na impressão. Todos os blocos têm
 * limite de linhas (5 perfis e "Outros", 3 freelancers e "e mais X", 3 observações), então nada
 * empurra o conteúdo para a segunda página.
 */
export const ClientReportSheet = forwardRef<HTMLDivElement, { report: ClientReport }>(
  function ClientReportSheet({ report: r }, ref) {
    const { totals: t, changes, settings } = r;
    const strip = notCompletedText(r);
    const name = shorten(r.client.name, 74);
    const occurrences = r.occurrences;
    return (
      <article ref={ref} className={css.sheet} aria-label={`Relatório de desempenho de ${r.client.name}`}>
        <header className={css.head}>
          <div className={css.headTop}>
            {/* eslint-disable-next-line @next/next/no-img-element -- o gerador do PDF precisa da imagem crua */}
            <img src="/logo-freela-branca.png" alt="Freela Food" width={79} height={40} className={css.logo} />
            <div className={css.kicker}>RELATÓRIO DE DESEMPENHO</div>
          </div>
          <div className={css.headBottom}>
            <h2 className={cn(css.client, name.length > 24 && css.clientLong)}>{name}</h2>
            <div className={css.period}>
              <div className={css.periodDates}>{periodText(r.period.from, r.period.to)}</div>
              <div className={css.periodName}>{r.period.label}</div>
            </div>
          </div>
        </header>

        <div className={css.body} data-testid="folha-corpo">
          <section>
            <BlockTitle number={1}>RESULTADO E VAGAS</BlockTitle>
            <div className={css.cards}>
              <Card
                label="FATURAMENTO"
                value={reportMoney(t.freelancerCents)}
                foot={changeLine(changes.freelancerCents)}
              />
              <Card
                label="RECEITA PARA O FREELA"
                value={reportMoney(t.feeCents)}
                foot={changeLine(changes.feeCents)}
              />
              <Card
                label="TICKET MÉDIO"
                value={t.ticketCents === null ? "–" : reportMoney(t.ticketCents)}
                delta={changeValue(changes.ticketCents)}
                foot={`Freela por vaga: ${t.feePerVacancyCents === null ? "–" : reportMoney(t.feePerVacancyCents)}`}
              />
              <Card label="VAGAS ABERTAS" value={String(t.open)} foot={changeLine(changes.open)} />
              <Card label="VAGAS CONCLUÍDAS" value={String(t.completed)} foot={changeLine(changes.completed)} />
              <Card
                label="EFICIÊNCIA"
                value={t.efficiencyPct === null ? "–" : reportPct(t.efficiencyPct)}
                delta={changeValue(changes.efficiencyPct)}
              >
                <div className={css.track}>
                  <div className={css.fill} style={{ width: `${t.efficiencyPct ?? 0}%` }} />
                  <div
                    className={css.goal}
                    style={{ left: `calc(${Math.min(100, settings.efficiencyGoalPct)}% - 1px)` }}
                  />
                </div>
                <div className={css.footBar}>
                  Meta: {reportPct(settings.efficiencyGoalPct)} · concluídas ÷ abertas
                </div>
              </Card>
            </div>
            {strip ? (
              <div className={css.strip}>
                <span className={css.strong}>{strip.title}</span> {strip.detail}
              </div>
            ) : null}
          </section>
          <div className={css.gap} />

          <div className={css.columns}>
            <section>
              <BlockTitle number={2}>PERFIS DAS VAGAS</BlockTitle>
              {r.profiles.length === 0 ? <p className={css.muted}>Nenhuma vaga no período.</p> : null}
              {r.profiles.map((p) => (
                <div key={p.name} className={css.barRow}>
                  <div className={css.barName}>{shorten(p.name, 19)}</div>
                  <div className={css.barTrack}>
                    <Bar pct={p.barPct} />
                  </div>
                  <div className={css.barValue}>
                    {p.count} · {p.pct}%
                  </div>
                </div>
              ))}
            </section>
            <section>
              <BlockTitle number={3}>FALTAS E MOTIVOS</BlockTitle>
              <div className={css.bigRow}>
                <span className={css.big}>{r.noShows.count}</span>
                <span className={css.muted}>
                  {r.noShows.count === 1 ? "falta" : "faltas"}
                  {r.noShows.ratePct === null ? "" : ` · ${reportPct(r.noShows.ratePct)} das vagas abertas`}
                </span>
              </div>
              {r.noShows.reasons.map((reason) => (
                <div key={reason.key} className={css.barRow}>
                  <div className={cn(css.barName, css.barNameWide)}>{shorten(reason.name, 26)}</div>
                  <div className={css.barTrack}>
                    <Bar pct={reason.barPct} />
                  </div>
                  <div className={cn(css.barValue, css.barValueShort)}>{reason.count}</div>
                </div>
              ))}
              {r.noShows.covered > 0 ? (
                <p className={css.note}>
                  Mais {r.noShows.covered} {r.noShows.covered === 1 ? "falta coberta" : "faltas cobertas"} por
                  outro freelancer, com a vaga concluída.
                </p>
              ) : null}
            </section>
          </div>
          <div className={css.gap} />

          <section>
            <BlockTitle number={4}>NÍVEL DE SERVIÇO</BlockTitle>
            <div className={css.ratings}>
              <Rating
                label="AVALIAÇÃO DA LOJA"
                hint="Nota que os freelancers deram à loja"
                rating={r.ratings.store}
              />
              <Rating
                label="AVALIAÇÃO DOS FREELANCERS"
                hint="Nota que a loja deu aos freelancers"
                rating={r.ratings.freelancers}
              />
            </div>
          </section>
          <div className={css.gap} />

          <section>
            <BlockTitle number={5}>OCORRÊNCIAS DE JORNADA</BlockTitle>
            {occurrences.rows.length === 0 ? (
              <p className={css.muted}>Nenhuma ocorrência no período.</p>
            ) : (
              <>
                <div className={cn(css.row, css.rowHead)}>
                  <div className={css.cellName}>Freelancer</div>
                  <div className={css.cellNumber}>Passou da jornada</div>
                  <div className={css.cellNumber}>Semanas com {settings.weekDays}+ dias</div>
                  <div className={css.cellStatus}>Situação</div>
                </div>
                {occurrences.rows.map((o, i) => (
                  <div key={`${o.name}-${i}`} className={css.row}>
                    <div className={css.cellName}>{shorten(o.name, 27)}</div>
                    <div className={css.cellNumber}>{overtimeText(o.overtime)}</div>
                    <div className={css.cellNumber}>{weeksText(o.weeks)}</div>
                    <div className={css.cellStatus}>
                      <span className={cn(css.status, o.status === "HABITUAL" && css.statusStrong)}>
                        {STATUS_TEXT[o.status]}
                      </span>
                    </div>
                  </div>
                ))}
                <p className={css.note}>
                  {occurrences.more > 0
                    ? `e mais ${occurrences.more} ${occurrences.more === 1 ? "freelancer" : "freelancers"}. `
                    : ""}
                  Entra aqui quem atuou {settings.weekDays} ou mais dias na mesma semana nesta loja (risco de
                  habitualidade).
                </p>
              </>
            )}
          </section>
          <div className={css.gap} />

          <section>
            <BlockTitle number={6}>OBSERVAÇÕES DO SISTEMA</BlockTitle>
            <div className={css.observations}>
              {r.observations.map((text) => (
                <div key={text} className={css.observation}>
                  <div className={css.bullet} />
                  <div>{text}</div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <footer className={css.footer}>
          <div>Freela Serviços de Aplicativos Ltda · www.freelaservicosapp.com</div>
          <div>Gerado pelo painel admin em {formatInstantDate(r.generatedAt)}</div>
        </footer>
      </article>
    );
  },
);
