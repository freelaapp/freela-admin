import { describe, expect, it } from "vitest";
import type { UserDeletionPreview } from "@/modules/admin/infrastructure/admin-api";
import { describeUserDeletion, recordsRetentionLine } from "./user-deletion-copy";

/**
 * Risco trabalhista F4 (6.3, A7): a prévia da exclusão (`usuarios/page.tsx` e a ficha do freelancer
 * usam o mesmo `ExcluirUsuarioPanel`) mostra o texto do §5.6 só quando a API manda `records`.
 */
const soft: UserDeletionPreview = {
  userId: "u1",
  mode: "SOFT",
  history: {
    vacancies: 0,
    candidacies: 8,
    fixedJobs: 0,
    repasses: 8,
    walletEntries: 0,
    referralsMade: 0,
    referralRewards: 0,
    paidSubscriptionCharges: 0,
  } as UserDeletionPreview["history"],
  historyTotal: 16,
  blockers: [],
};

describe("prévia da exclusão com a guarda (A7)", () => {
  it("sem records (chave desligada): o texto de hoje, sem a frase da guarda", () => {
    const d = describeUserDeletion(soft, false);
    expect(d.lines.join(" ")).not.toMatch(/ficam guardados, bloqueados/);
  });

  it("com records: o texto do §5.6, com a data e a conta das vagas", () => {
    const d = describeUserDeletion(
      { ...soft, records: { vacancies: 8, retainedUntil: "2031-11-29", held: false } },
      false,
    );
    expect(d.lines).toContain(
      "Vamos apagar ou anonimizar foto, contatos e preferências. Os registros das contratações (8 vagas) e os dados fiscais (CPF e PIS) ficam guardados, bloqueados e com acesso restrito, até 29/11/2031, por exigência legal. Depois disso, são apagados.",
    );
  });

  it("retenção por processo aberta: até o fim do processo", () => {
    expect(recordsRetentionLine({ vacancies: 1, retainedUntil: "2031-11-29", held: true })).toContain(
      "(1 vaga) e os dados fiscais (CPF e PIS) ficam guardados, bloqueados e com acesso restrito, até o fim do processo que os retém",
    );
  });

  it("sem data (sem registro nenhum): pelo prazo da lei", () => {
    expect(recordsRetentionLine({ vacancies: 0, retainedUntil: null, held: false })).toContain(
      "pelo prazo da lei",
    );
  });

  it("conta sem histórico (HARD) não promete guarda, mesmo com records", () => {
    const d = describeUserDeletion(
      {
        ...soft,
        mode: "HARD",
        historyTotal: 0,
        records: { vacancies: 0, retainedUntil: null, held: false },
      },
      false,
    );
    expect(d.lines.join(" ")).not.toMatch(/ficam guardados, bloqueados/);
  });
});
