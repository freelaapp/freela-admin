/**
 * Download de arquivo que veio da API como Blob (CSV das exportações, relatórios).
 *
 * O arquivo sai SEMPRE por `fetch`/axios com `Authorization` e `responseType: "blob"`, nunca com o
 * token na URL (ela fica no log do nginx e no histórico do navegador). Movido de
 * `campanhas/_components/campaign-detail-dialog.tsx` (risco trabalhista F4, A5), sem mudar o
 * comportamento.
 */

/** Baixa um Blob como arquivo — sem depender do `download` de `<a>` externo. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Nome do arquivo do `Content-Disposition` (`attachment; filename="x.csv"` ou `filename*=UTF-8''x.csv`).
 * Sem cabeçalho legível, o `fallback`.
 */
export function filenameFromDisposition(header: unknown, fallback: string): string {
  if (typeof header !== "string" || !header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) {
    try {
      const name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
      if (name) return name;
    } catch {
      /* cai no filename simples */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const name = plain?.[1]?.trim();
  return name || fallback;
}

/** O texto de um Blob. `Blob.text()` não existe em todo ambiente (o jsdom 20 dos testes não tem). */
export function blobText(blob: Blob): Promise<string> {
  const withText = blob as Blob & { text?: () => Promise<string> };
  if (typeof withText.text === "function") return withText.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/**
 * O corpo de erro de uma rota pedida com `responseType: "blob"` chega como Blob: `apiErrorOf` não o
 * lê (o `code` sairia nulo, e o 422 "Arquivo grande demais" nunca apareceria). Troca o Blob pelo
 * JSON do corpo antes de relançar o erro. Corpo que não é JSON fica como estava.
 */
export async function rethrowBlobError(err: unknown): Promise<never> {
  const response = (err as { response?: { data?: unknown } } | null)?.response;
  const data = response?.data;
  if (response && typeof Blob !== "undefined" && data instanceof Blob) {
    try {
      const text = await blobText(data);
      response.data = JSON.parse(text);
    } catch {
      /* não é JSON: o erro segue com o Blob */
    }
  }
  throw err;
}
