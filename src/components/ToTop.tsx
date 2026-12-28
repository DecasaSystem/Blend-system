"use client";

import { useEffect, useState } from "react";
import { useCart } from "./CartProvider";

/**
 * Volver arriba. Aparece al bajar más de una pantalla.
 *
 * Va en la esquina contraria al botón del asistente, que se puede arrastrar:
 * `data-chat-side` (lo pone ChatWidget en <html>) dice de qué lado está.
 */
export default function ToTop() {
  const { count } = useCart();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const check = () => setVisible(window.scrollY > window.innerHeight);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  return (
    <button
      type="button"
      // El desplazamiento suave (o no, con movimiento reducido) lo decide el CSS.
      onClick={() => window.scrollTo({ top: 0 })}
      aria-label="Volver arriba"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`to-top fixed z-[60] grid h-12 w-12 place-items-center rounded-full border-[1.5px] border-ink bg-paper text-ink shadow-[3px_4px_0_0_var(--color-ink)] transition-[transform,opacity,bottom] duration-150 ease-[var(--ease-blend)] hover:-translate-y-0.5 active:scale-90 ${
        count > 0 ? "bottom-[5.75rem] lg:bottom-7" : "bottom-5 lg:bottom-7"
      } ${visible ? "" : "pointer-events-none translate-y-3 opacity-0"}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 19V5m0 0-6 6m6-6 6 6"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
