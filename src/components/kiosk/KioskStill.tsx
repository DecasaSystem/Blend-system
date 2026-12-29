"use client";

import { useEffect, useRef, useState } from "react";

/**
 * «¿Sigues ahí?»
 *
 * Si nadie toca la pantalla durante `after` segundos, avisa y cuenta hacia
 * atrás antes de borrar el pedido: quien está decidiendo tiene cómo quedarse,
 * y quien se fue no le deja su pedido al siguiente.
 */
export default function KioskStill({
  after,
  warn = 20,
  title = "¿Sigues ahí?",
  text = "Vamos a borrar tu pedido para dejarle la pantalla al siguiente.",
  stay = "Sí, sigo aquí",
  leave = "Empezar de nuevo",
  onLeave,
}: {
  after: number;
  warn?: number;
  title?: string;
  text?: string;
  stay?: string;
  leave?: string;
  onLeave: () => void;
}) {
  const [left, setLeft] = useState<number | null>(null);
  const last = useRef(0);
  const warning = left !== null;
  const end = useRef(onLeave);
  useEffect(() => {
    end.current = onLeave;
  });

  useEffect(() => {
    last.current = Date.now();
    const t = setInterval(() => {
      const quiet = (Date.now() - last.current) / 1000;
      if (quiet < after) return;
      const rest = Math.ceil(after + warn - quiet);
      if (rest > 0) return setLeft(rest);
      last.current = Date.now();
      setLeft(null);
      end.current();
    }, 500);
    return () => clearInterval(t);
  }, [after, warn]);

  // Con el aviso en pantalla sólo cuentan sus botones: si cualquier toque lo
  // quitara, «Empezar de nuevo» desaparecería debajo del dedo.
  useEffect(() => {
    if (warning) return;
    const alive = () => (last.current = Date.now());
    const events = ["pointerdown", "keydown", "input", "wheel", "touchmove"] as const;
    events.forEach((e) => window.addEventListener(e, alive, { passive: true, capture: true }));
    return () => events.forEach((e) => window.removeEventListener(e, alive, { capture: true }));
  }, [warning]);

  if (left === null) return null;

  return (
    <div
      className="kiosk fade-in fixed inset-0 z-[95] grid place-items-center bg-ink/70 p-6"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="pop-in w-full max-w-xl rounded-[32px] border-[1.5px] border-ink bg-paper p-8 text-center text-ink shadow-[8px_10px_0_0_var(--color-mango)]">
        <p className="u-price text-7xl" aria-live="off">
          {left}
        </p>
        <h2 className="mt-4 text-4xl">{title}</h2>
        <p className="mx-auto mt-3 max-w-md text-xl leading-snug text-ink/75">{text}</p>
        <div className="mt-7 grid gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => {
              last.current = Date.now();
              setLeft(null);
            }}
            className="btn btn-mango h-18 text-2xl"
          >
            {stay}
          </button>
          <button type="button" onClick={onLeave} className="btn btn-paper h-16">
            {leave}
          </button>
        </div>
      </div>
    </div>
  );
}
