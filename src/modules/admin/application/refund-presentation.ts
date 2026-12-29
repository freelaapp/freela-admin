import { isInvoicedVacancy } from "./vacancy-documents-open";

/** Os campos da vaga que dizem se o pagamento voltou à empresa. */
export interface RefundableVacancy {
  paymentMethod?: string | null;
  nfseInvoice?: Parameters<typeof isInvoicedVacancy>[1];
  /** Cartão ddc518f7. Ausente = API anterior ao campo: não se afirma nada. */
  paymentRefunded?: boolean;
}

/**
 * O rodapé da vaga com falta confirmada. Faturada nunca diz "devolvido" (ela não pagou: a cobrança
 * saiu da fatura). Sem o estorno afirmado pela API, manda conferir no Financeiro.
 */
export function faltaConfirmadaNote(v: RefundableVacancy): string {
  if (v.paymentRefunded !== true) {
    return "Falta confirmada: a vaga está encerrada. Se o dinheiro da empresa não voltou, veja o Financeiro.";
  }
  return isInvoicedVacancy(v.paymentMethod, v.nfseInvoice)
    ? "Falta confirmada: a vaga está encerrada e saiu da fatura da empresa."
    : "Falta confirmada: a vaga está encerrada e o valor voltou à empresa.";
}
