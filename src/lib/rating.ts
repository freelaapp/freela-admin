/** Nota com uma casa e vírgula, como se escreve em português: 4.75 → "4,8". */
export function formatRating(value: number): string {
  return value.toFixed(1).replace(".", ",");
}
