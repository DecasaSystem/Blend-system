"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SHOP_PATHS } from "@/lib/routes";

/**
 * La entrada de cada página.
 *
 * Las páginas están en fila, como en la barra: ir a una de más a la derecha
 * la trae desde la derecha, y volver, desde la izquierda. Un `template` se
 * monta de nuevo en cada navegación (un `layout` no), y por eso la animación
 * corre sola. La primera carga no se anima: ya llega pintada del servidor.
 */

/** La última página vista. Sólo se escribe en el navegador. */
let last: string | null = null;

const order = (path: string) => (SHOP_PATHS as readonly string[]).indexOf(path);

export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [from] = useState(() =>
    last === null || last === pathname ? undefined : order(pathname) >= order(last) ? "right" : "left",
  );

  useEffect(() => {
    last = pathname;
  }, [pathname]);

  return (
    <div className="page-in" data-from={from}>
      {children}
    </div>
  );
}
