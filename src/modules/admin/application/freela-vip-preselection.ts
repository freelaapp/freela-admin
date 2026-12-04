/** Os 6 indicadores da pré-seleção nova (mesmas chaves da API) e a validação do formulário de configuração. */
export const PRESELECTION_INDICATORS = [
  { key: "workedHere", label: "Já trabalhou neste lugar", hint: "Vagas concluídas nas lojas do ciclo (3 ou mais enchem)." },
  { key: "rating", label: "Nota média recebida", hint: "Média das avaliações; precisa de pelo menos 3." },
  { key: "attendance", label: "Comparecimento", hint: "Serviços concluídos ÷ aceitos; precisa de pelo menos 3." },
  { key: "distance", label: "Distância", hint: "Quanto mais perto da loja principal, mais pontos." },
  { key: "completeness", label: "Cadastro completo", hint: "Foto, currículo, especialidade, documento e PIS/CPF." },
  { key: "experience", label: "Experiência na função", hint: "Currículo e serviços concluídos no app." },
] as const;

/** Nota de corte padrão da API (média mínima). Só para textos de ajuda; quem decide é a API. */
export const DEFAULT_RATING_CUT = 4.5;
/** Quem tem menos que isto de avaliações não é cortado (mesmo mínimo da API). */
export const RATING_CUT_MIN_RATINGS = 3;

/**
 * Lê a nota de corte digitada: aceita vírgula ou ponto ("4,5" ou "4.5"), de 0 a 5, com no máximo uma
 * casa decimal. Vazio = `null` (sem valor). Inválido devolve a mensagem de erro.
 */
export function parseRatingCut(raw: string): { value: number | null; error: string | null } {
  const text = raw.trim().replace(",", ".");
  if (text === "") return { value: null, error: null };
  const n = Number(text);
  if (!/^\d(\.\d)?$/.test(text) || !Number.isFinite(n) || n < 0 || n > 5) {
    return { value: null, error: "A nota de corte deve ser de 0 a 5, com uma casa decimal no máximo (ex.: 4,5)." };
  }
  return { value: n, error: null };
}

/** 4.5 → "4,5"; nulo/ausente → "". */
export function formatRatingCut(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export interface PreselectionDraftInput {
  weights: Record<string, string>;
  slack: string;
  members: string;
  /** Nota de corte digitada; vazio = sem corte. Ausente = a API não tem o campo (não envia). */
  minRating?: string;
}

export interface PreselectionDraftResult {
  errors: string[];
  /** Pronto para enviar à API quando não há erros. */
  value: {
    weights: Record<string, number>;
    defaultSlackPercent: number;
    defaultTargetMembers: number;
    /** `null` = sem corte. Ausente quando a API ainda não tem o campo. */
    minAverageRating?: number | null;
  } | null;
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
  const rating = input.minRating === undefined ? null : parseRatingCut(input.minRating);
  if (rating?.error) errors.push(rating.error);
  const m = Number(input.members);
  const s = Number(input.slack);
  const ok = isInt(input.members) && isInt(input.slack) && m >= 1 && s >= 0;
  const total = ok ? Math.ceil((m * (100 + s)) / 100) : 0;
  return {
    errors,
    value:
      errors.length === 0
        ? {
            weights,
            defaultSlackPercent: s,
            defaultTargetMembers: m,
            ...(rating ? { minAverageRating: rating.value } : {}),
          }
        : null,
    example: ok ? `${m} ${m === 1 ? "vaga" : "vagas"} + ${s}% = ${total} ${total === 1 ? "convite" : "convites"}` : "—",
  };
}
