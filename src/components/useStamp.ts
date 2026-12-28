"use client";

import { useEffect, type RefObject } from "react";

/**
 * Tarjetas que se «estampan» al llegar a ellas: entran hundidas, sin su sombra
 * de tinta, y saltan a su sitio una tras otra.
 *
 * Sólo toca las que al cargar quedan por debajo de la pantalla; lo que ya se
 * ve no parpadea, y sin JavaScript todo está a la vista. Usa atributos y no
 * clases para no pelearse con las que pone React.
 */
export function useStamp(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const waiting = ([...root.children] as HTMLElement[]).filter(
      (el) => el.getBoundingClientRect().top > window.innerHeight,
    );
    if (waiting.length === 0) return;
    for (const el of waiting) el.dataset.stamp = "wait";

    const io = new IntersectionObserver(
      (entries) => {
        entries
          .filter((e) => e.isIntersecting)
          .forEach((e, i) => {
            const el = e.target as HTMLElement;
            el.style.setProperty("--stamp-delay", `${i * 35}ms`);
            el.dataset.stamp = "in";
            io.unobserve(el);
          });
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    for (const el of waiting) io.observe(el);

    return () => {
      io.disconnect();
      for (const el of waiting) delete el.dataset.stamp;
    };
  }, [ref]);
}
