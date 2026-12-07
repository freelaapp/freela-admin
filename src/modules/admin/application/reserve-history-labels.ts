/**
 * Rótulos do histórico de trocas e chamadas de suplente. Saíram do componente da seção Suplentes
 * para o "Quem vai trabalhar" (função pura) usar os mesmos textos sem importar um componente.
 */

export const MOTIVO: Record<string, string> = {
  PRESTART_NO_RESPONSE: "Não confirmou presença",
  PRESTART_DECLINED: "Avisou que não vai",
  PRINCIPAL_UNCONFIRMED: "Não confirmou o aceite",
  PRINCIPAL_WITHDREW: 'Desistiu da vaga ("Não vou mais")',
  CONTRACTOR_CHOICE: "Outro motivo",
  // Fluxo v2, fatia F1 (lote 3: o código cru aparecia no histórico).
  PRINCIPAL_NOT_ARRIVED: "Não chegou (a empresa avisou)",
};

/** "pela empresa" / "pelo suporte" / "pelo sistema" (lote 3: antes saía "por a empresa"). */
export const POR_QUEM: Record<string, string> = {
  CONTRACTOR: "pela empresa",
  ADMIN: "pelo suporte",
  SYSTEM: "pelo sistema",
};
