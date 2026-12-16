"use client";

import { useLayoutEffect, useRef, useState } from "react";
import css from "./client-report-sheet.module.css";

const SHEET_WIDTH = 794;
const SHEET_HEIGHT = 1123;

/** Mostra a folha A4 inteira na largura que houver: no celular ela encolhe, sem rolar para o lado. */
export function SheetPreview({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setScale(Math.min(1, (el.clientWidth || SHEET_WIDTH) / SHEET_WIDTH));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className={css.preview} style={{ height: SHEET_HEIGHT * scale }}>
      <div className={css.scaler} data-report-scaler style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
