/** Os 6 indicadores da pré-seleção nova (mesmas chaves da API) e a validação do formulário de configuração. */
export const PRESELECTION_INDICATORS = [
  { key: "workedHere", label: "Já trabalhou neste lugar", hint: "Vagas concluídas nas lojas do ciclo (3 ou mais enchem)." },
  { key: "rating", label: "Nota média recebida", hint: "Média das avaliações; precisa de pelo menos 3." },
  { key: "attendance", label: "Comparecimento", hint: "Serviços concluídos ÷ aceitos; precisa de pelo menos 3." },
  { key: "distance", label: "Distância", hint: "Quanto mais perto da loja principal, mais pontos." },
  { key: "completeness", label: "Cadastro completo", hint: "Foto, currículo, especialidade, documento e PIS/CPF." },
  { key: "experience", label: "Experiência na função", hint: "Currículo e serviços concluídos no app." },
] as const;

export interface PreselectionDraftInput {
  weights: Record<string, string>;
  slack: string;
  members: string;
}

export interface PreselectionDraftResult {
  errors: string[];
  /** Pronto para enviar à API quando não há erros. */
  value: { weights: Record<string, number>; defaultSlackPercent: number; defaultTargetMembers: number } | null;
  /** "12 vagas + 50% = 18 convites", com os valores digitados. */
  example: string;
}

const isInt = (s: string) => s.trim() !== "" && Number.isInteger(Number(s));

export function validatePreselectionDraft(input: PreselectionDraftInput): PreselectionDraftResult {
  const errors: string[] = [];
  const weights: Record<string, number> = {};
  for (const i of PRESELECTION_INDICATORS) {
    const raw = input.weights[i.key] ?? "";
    if (!isInt(raw) || Number(raw) < 0 || Number(raw) > 100) errors.push(`O peso de "${i.label}" deve ser um número inteiro de 0 a 100.`);
    else weights[i.key] = Number(raw);
  }
  if (errors.length === 0 && Object.values(weights).every((w) => w === 0)) errors.push("Ao menos um peso precisa ser maior que zero.");
  if (!isInt(input.slack) || Number(input.slack) < 0 || Number(input.slack) > 300) errors.push("A folga deve ser um número inteiro de 0 a 300%.");
  if (!isInt(input.members) || Number(input.members) < 1 || Number(input.members) > 500) errors.push("As vagas por grupo devem ser de 1 a 500.");
  const m = Number(input.members);
  const s = Number(input.slack);
  const ok = isInt(input.members) && isInt(input.slack) && m >= 1 && s >= 0;
  const total = ok ? Math.ceil((m * (100 + s)) / 100) : 0;
  return {
    errors,
    value: errors.length === 0 ? { weights, defaultSlackPercent: s, defaultTargetMembers: m } : null,
    example: ok ? `${m} ${m === 1 ? "vaga" : "vagas"} + ${s}% = ${total} ${total === 1 ? "convite" : "convites"}` : "—",
  };
}
