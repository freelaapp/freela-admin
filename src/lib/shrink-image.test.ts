import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shrinkImageToJpeg, shrinkSize } from "./shrink-image";

/**
 * O jsdom não lê imagem nem desenha em canvas: o teste troca `createImageBitmap`, o `getContext` e o
 * `toBlob` por versões falsas e confere o que a função pede a eles.
 */
const ctx = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
let toBlobResult: Blob | null;
const toBlob = vi.fn();
const close = vi.fn();
let getContextSpy: { mockReturnValueOnce: (value: null) => unknown };

function stubDecode(width: number, height: number) {
  const bitmap = { width, height, close };
  const decode = vi.fn().mockResolvedValue(bitmap);
  vi.stubGlobal("createImageBitmap", decode);
  return { bitmap, decode };
}

beforeEach(() => {
  vi.clearAllMocks();
  toBlobResult = new Blob([new Uint8Array(10)], { type: "image/jpeg" });
  getContextSpy = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D) as never;
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string,
    quality?: unknown,
  ) {
    toBlob({ width: this.width, height: this.height, type, quality });
    callback(toBlobResult);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shrinkSize", () => {
  it("reduz só quando o lado maior passa do teto, mantendo a proporção", () => {
    expect(shrinkSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(shrinkSize(1080, 4320)).toEqual({ width: 500, height: 2000 });
    expect(shrinkSize(1200, 800)).toEqual({ width: 1200, height: 800 });
    expect(shrinkSize(2000, 2000)).toEqual({ width: 2000, height: 2000 });
    expect(shrinkSize(30000, 1)).toEqual({ width: 2000, height: 1 });
  });
});

describe("shrinkImageToJpeg", () => {
  it("foto grande: regrava em JPEG com o lado maior em 2.000, fundo branco, respeitando a orientação", async () => {
    const { bitmap, decode } = stubDecode(4000, 3000);
    const file = new File([new Uint8Array(20)], "IMG_0001.HEIC.jpg", { type: "image/jpeg" });
    const out = await shrinkImageToJpeg(file);
    expect(out).toBe(toBlobResult);
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
    expect(toBlob).toHaveBeenCalledWith({
      width: 2000,
      height: 1500,
      type: "image/jpeg",
      quality: 0.85,
    });
    expect(ctx.fillStyle).toBe("#ffffff");
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 2000, 1500);
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2000, 1500);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("print pequeno: não aumenta, mas regrava em JPEG mesmo assim (o original nunca é enviado)", async () => {
    stubDecode(800, 600);
    await shrinkImageToJpeg(new Blob([new Uint8Array(5)], { type: "image/png" }));
    expect(toBlob).toHaveBeenCalledWith({
      width: 800,
      height: 600,
      type: "image/jpeg",
      quality: 0.85,
    });
  });

  it("imagem que o navegador não lê: lança", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("InvalidStateError")));
    await expect(shrinkImageToJpeg(new Blob(["<svg/>"]))).rejects.toThrow();
    expect(toBlob).not.toHaveBeenCalled();
  });

  it("canvas sem desenho, JPEG que não sai ou imagem sem medidas: lança e libera a imagem lida", async () => {
    stubDecode(800, 600);
    getContextSpy.mockReturnValueOnce(null);
    await expect(shrinkImageToJpeg(new Blob(["x"]))).rejects.toThrow();

    toBlobResult = null;
    await expect(shrinkImageToJpeg(new Blob(["x"]))).rejects.toThrow();

    stubDecode(0, 0);
    await expect(shrinkImageToJpeg(new Blob(["x"]))).rejects.toThrow();
    expect(close).toHaveBeenCalledTimes(3);
  });
});
