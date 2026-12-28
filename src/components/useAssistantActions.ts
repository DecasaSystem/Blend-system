"use client";

import { useCallback, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCart } from "./CartProvider";
import { useSite } from "./SiteProvider";
import { dayPrice, defaultOptions, firstSizeId, priceOf, salePrice, sizePrice } from "@/lib/cart";
import type { AssistantAction } from "@/lib/assistant";
import { isShopPath, sectionHref, sectionPath } from "@/lib/routes";

/**
 * Lo que el asistente puede hacer en la página.
 *
 * El servidor ya validó la acción; aquí sólo se ejecuta con lo que hay a
 * mano: el carrito, la hoja de producto y el enrutador. La hoja y el carrito
 * viven en las páginas de la tienda (portada, menú, tiendas y contacto); desde
 * cualquier otra la acción se guarda, se navega a la portada y se ejecuta al
 * llegar (`usePendingAssistantAction`). El chat se vuelve a abrir solo al
 * entrar a la tienda desde fuera, para no dejar la conversación a medias;
 * entre páginas de la tienda no hace falta, porque no se cierra.
 */

const PENDING_KEY = "blend.asistente.pendiente";
export const REOPEN_KEY = "blend.chat.reabrir";

function remember(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin sessionStorage (modo privado estricto): la acción se pierde, nada más.
  }
}

export function useAssistantActions() {
  const router = useRouter();
  const pathname = usePathname();
  const { add, openSheet, setOpen } = useCart();
  const site = useSite();
  const { products, builderBases, dailyIds, dailyOffer } = site;

  const run = useCallback(
    (action: AssistantAction) => {
      const inShop = isShopPath(pathname);
      const goHome = () => {
        remember(PENDING_KEY, action);
        remember(REOPEN_KEY, true);
        router.push("/");
      };

      switch (action.name) {
        case "ir_a": {
          if (pathname !== sectionPath(action.seccion)) {
            if (!inShop) remember(REOPEN_KEY, true);
            router.push(sectionHref(action.seccion));
            return;
          }
          // Ya está en esa página. En la portada se baja a la sección; las demás
          // páginas son la sección entera, así que se vuelve arriba.
          if (pathname === "/") {
            document.getElementById(action.seccion)?.scrollIntoView({ behavior: "smooth", block: "start" });
          } else {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
          return;
        }
        case "abrir_producto": {
          if (!inShop) return goHome();
          const p = products.find((x) => x.id === action.productId);
          if (p) openSheet(p);
          return;
        }
        case "agregar_al_carrito": {
          if (!inShop) return goHome();
          const p = products.find((x) => x.id === action.productId);
          if (!p || p.soldOut) return;
          // El tamaño que pidió, si esta bebida se vende en él; si no, el primero que sí.
          const sizeId =
            action.sizeId && sizePrice(p, action.sizeId, site) !== null
              ? action.sizeId
              : firstSizeId(p, site);
          const options = defaultOptions(builderBases[0]?.name ?? "", sizeId);
          // Si es la del día y quedan, va con su precio, como desde la tarjeta.
          const offer = dailyIds.includes(p.id) ? dailyOffer[p.id] : null;
          const today = dayPrice(p, offer, sizeId, site);
          if (offer && offer.left > 0 && today !== null) {
            add({
              productId: p.id,
              keySuffix: "dia",
              name: p.name,
              color: p.color,
              basePrice: today,
              listPrice: priceOf(p, sizeId, site),
              offerLabel: "Precio del día",
              maxQty: offer.left,
              qty: Math.min(action.qty, offer.left),
              options,
            });
          } else {
            add({
              productId: p.id,
              name: p.name,
              color: p.color,
              basePrice: salePrice(p, sizeId, site).price,
              qty: action.qty,
              options,
            });
          }
          return;
        }
        case "abrir_carrito": {
          if (!inShop) return goHome();
          setOpen(true);
          return;
        }
        case "ir_a_pagina": {
          if (action.ruta === pathname) return;
          if (!inShop || !isShopPath(action.ruta)) remember(REOPEN_KEY, true);
          router.push(action.ruta);
          return;
        }
      }
    },
    [pathname, router, add, openSheet, setOpen, products, site, builderBases, dailyIds, dailyOffer],
  );

  return run;
}

/** En la tienda: si quedó una acción pendiente de otra página, se ejecuta. */
export function usePendingAssistantAction() {
  const run = useAssistantActions();
  const pathname = usePathname();
  useEffect(() => {
    if (!isShopPath(pathname)) return;
    let action: AssistantAction | null = null;
    try {
      const raw = sessionStorage.getItem(PENDING_KEY);
      if (raw) action = JSON.parse(raw) as AssistantAction;
      sessionStorage.removeItem(PENDING_KEY);
    } catch {
      return;
    }
    if (action) run(action);
    // Sólo al llegar a la tienda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}
