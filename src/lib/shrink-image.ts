/**
 * Regrava uma imagem em JPEG, com o lado maior de até `maxSide` pontos, antes de enviar
 * (`04-suporte-anexos.md`, 4.11). Serve para:
 *  - a foto da câmera caber no teto da API (ela passa fácil de 5 MB);
 *  - o arquivo enviado ser sempre um JPEG feito aqui, nunca o original (o tipo e o tamanho não
 *    dependem do computador de quem envia).
 * O fundo é branco: a parte transparente de um PNG não vira preto no JPEG.
 *
 * Lança se o navegador não conseguir ler a imagem ou gerar o JPEG: quem chama avisa e **não** envia
 * o original.
 */

/** Lado maior do JPEG regravado. */
export const SHRINK_MAX_SIDE = 2000;
/** Qualidade do JPEG regravado (0 a 1): print com letra miúda continua legível. */
export const SHRINK_JPEG_QUALITY = 0.85;

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/** Lê a imagem respeitando a orientação da foto. Prefere `createImageBitmap`; cai no `<img>`. */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("shrink-image: decode"));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => undefined,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** As medidas finais: reduz só quando o lado maior passa de `maxSide`, mantendo a proporção. */
export function shrinkSize(
  width: number,
  height: number,
  maxSide: number = SHRINK_MAX_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function shrinkImageToJpeg(
  file: Blob,
  maxSide: number = SHRINK_MAX_SIDE,
  quality: number = SHRINK_JPEG_QUALITY,
): Promise<Blob> {
  const decoded = await decode(file);
  try {
    if (!decoded.width || !decoded.height) throw new Error("shrink-image: empty");
    const size = shrinkSize(decoded.width, decoded.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("shrink-image: no canvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob || blob.size === 0) throw new Error("shrink-image: encode");
    return blob;
  } finally {
    decoded.release();
  }
}
