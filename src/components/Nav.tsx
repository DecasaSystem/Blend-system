"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./Logo";
import { useCart } from "./CartProvider";

const LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/menu", label: "Menú" },
  { href: "/#del-dia", label: "Del día" },
  { href: "/#constructor", label: "Arma tu blend" },
  { href: "/tiendas", label: "Tiendas" },
  { href: "/contacto", label: "Contacto" },
];

/** Sólo las páginas se marcan como actuales; las anclas de la portada no. */
const isPage = (href: string) => !href.includes("#");

/** Ya se está en esa página: el enlace no lleva a ningún lado nuevo, así que sube. */
const toTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

// En el servidor no hay nada que medir y React avisa si se usa el de layout.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function Nav({ signedIn = false }: { signedIn?: boolean }) {
  const { count, setOpen } = useCart();
  const pathname = usePathname();
  const [sheet, setSheet] = useState(false);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!sheet) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [sheet]);

  // La barra ya no se desmonta al cambiar de página: la hoja se cierra aquí.
  useEffect(() => setSheet(false), [pathname]);

  return (
    <>
      <header
        className={`sticky top-0 z-50 border-b-[1.5px] transition-colors duration-150 ${
          stuck || pathname !== "/"
            ? "border-ink bg-paper/92 backdrop-blur-md"
            : "border-transparent"
        }`}
      >
        <nav
          aria-label="Principal"
          className="mx-auto flex h-[4.15rem] max-w-[1400px] items-center gap-4 px-4 sm:px-6 lg:px-10"
        >
          <Link
            href="/"
            prefetch
            onClick={() => {
              if (pathname === "/") toTop();
            }}
            className="group flex min-h-11 items-center gap-2.5"
            aria-label="BLEND, inicio"
          >
            <span className="transition-transform duration-200 ease-[var(--ease-pop)] group-hover:-rotate-6 group-hover:scale-110">
              <Logo size={32} />
            </span>
            <span className="u-display text-2xl font-semibold tracking-tight">BLEND</span>
          </Link>

          <DesktopLinks pathname={pathname} />

          <div className="ml-auto flex items-center gap-2 lg:ml-3">
            <Link
              href={signedIn ? "/cuenta" : "/cuenta/entrar"}
              className="hidden min-h-11 items-center rounded-full border-[1.5px] border-ink/25 px-4 text-[0.92rem] font-medium text-ink/70 transition-colors duration-150 hover:border-ink hover:text-ink sm:inline-flex"
            >
              {signedIn ? "Mi cuenta" : "Entrar"}
            </Link>
            <button
              type="button"
              data-cart-target
              onClick={() => setOpen(true)}
              className="btn btn-sm btn-paper relative h-11 w-11 gap-2 px-0 sm:w-auto sm:px-4"
              aria-label={`Abrir carrito, ${count} ${count === 1 ? "artículo" : "artículos"}`}
            >
              <svg
                width="16"
                height="17"
                viewBox="0 0 16 17"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M2 5h12l-1 10.5H3L2 5Zm3.2 0V3.6a2.8 2.8 0 0 1 5.6 0V5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="hidden sm:inline">Carrito</span>
              <span
                className={`grid h-5 min-w-5 place-items-center rounded-full px-1 font-mono text-[0.6rem] transition-colors duration-150 ${
                  count > 0
                    ? "absolute -right-1 -top-1 bg-mango text-white sm:static sm:right-auto sm:top-auto"
                    : "hidden sm:grid sm:bg-ink/10 sm:text-ink/50"
                }`}
              >
                {count}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSheet(true)}
              className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-ink transition-transform duration-100 active:scale-90 lg:hidden"
              aria-label="Abrir menú"
              aria-expanded={sheet}
            >
              <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
                <path
                  d="M0 1h18M0 6h18M0 11h12"
                  stroke="#1B0B2E"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </nav>
      </header>

      {/* Hoja de navegación en móvil. `inert` cerrada: ni foco ni lector de pantalla. */}
      <div
        className={`fixed inset-0 z-[70] lg:hidden ${sheet ? "" : "pointer-events-none"}`}
        inert={!sheet}
      >
        <button
          type="button"
          onClick={() => setSheet(false)}
          className={`absolute inset-0 bg-ink/45 backdrop-blur-sm transition-opacity duration-150 ${
            sheet ? "opacity-100" : "opacity-0"
          }`}
          aria-label="Cerrar menú"
        />
        <nav
          aria-label="Principal"
          className={`absolute inset-x-3 top-3 origin-top-right rounded-[28px] border-[1.5px] border-ink bg-paper p-5 shadow-[6px_8px_0_0_var(--color-ink)] transition-[transform,opacity] duration-200 ease-[var(--ease-blend)] ${
            sheet ? "scale-100 opacity-100" : "scale-90 opacity-0"
          }`}
        >
          <div className="flex items-center justify-between">
            <Link
              href="/"
              onClick={() => setSheet(false)}
              className="flex min-h-11 items-center gap-2.5"
            >
              <Logo size={30} />
              <span className="u-display text-2xl">BLEND</span>
            </Link>
            <button
              type="button"
              onClick={() => setSheet(false)}
              className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-ink"
              aria-label="Cerrar menú"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path
                  d="M1 1l12 12M13 1L1 13"
                  stroke="#1B0B2E"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>

          <ul className="mt-4 grid gap-1">
            {LINKS.map((l) => {
              const here = isPage(l.href) && pathname === l.href;
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={() => {
                      setSheet(false);
                      if (here) toTop();
                    }}
                    aria-current={here ? "page" : undefined}
                    className={`u-display flex min-h-12 items-center rounded-2xl px-3 py-2.5 text-[2rem] transition-colors duration-100 ${
                      here ? "bg-ink text-paper" : "active:bg-paper-2"
                    }`}
                  >
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="rule my-3" />
          <Link
            href={signedIn ? "/cuenta" : "/cuenta/entrar"}
            onClick={() => setSheet(false)}
            className="flex min-h-11 items-center px-3 font-medium text-ink/75"
          >
            {signedIn ? "Mi cuenta" : "Entrar a mi cuenta"}
          </Link>
          <Link
            href="/equipo"
            onClick={() => setSheet(false)}
            className="flex min-h-11 items-center px-3 text-ink/50"
          >
            Vista de equipo
          </Link>
        </nav>
      </div>
    </>
  );
}

/**
 * Los enlaces en PC. Una sola píldora de tinta marca la página y se desliza
 * de un enlace a otro: se mide el enlace actual y se mueve hasta ahí.
 */
function DesktopLinks({ pathname }: { pathname: string }) {
  const list = useRef<HTMLUListElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useIsoLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const measure = () => {
      const a = ul.querySelector<HTMLElement>('[aria-current="page"]');
      // Oculta (en el teléfono) todo mide cero.
      setPill(a && a.offsetWidth ? { x: a.offsetLeft, w: a.offsetWidth } : null);
    };
    measure();
    // La letra llega después de la primera medida y cambia los anchos.
    const ro = new ResizeObserver(measure);
    ro.observe(ul);
    return () => ro.disconnect();
  }, [pathname]);

  return (
    <ul ref={list} className="relative ml-auto hidden items-center gap-0.5 lg:flex">
      <li
        aria-hidden="true"
        className="absolute inset-y-0 left-0 rounded-full bg-ink transition-[transform,width,opacity] duration-200 ease-[var(--ease-blend)]"
        style={{
          width: pill?.w ?? 0,
          transform: `translateX(${pill?.x ?? 0}px)`,
          opacity: pill ? 1 : 0,
        }}
      />
      {LINKS.map((l) => {
        const here = isPage(l.href) && pathname === l.href;
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              // Las páginas se traen enteras antes del clic: el cambio es inmediato.
              prefetch={isPage(l.href) ? true : undefined}
              onClick={here ? toTop : undefined}
              aria-current={here ? "page" : undefined}
              className={`relative flex min-h-10 items-center rounded-full px-3 text-[0.95rem] xl:px-4 font-medium transition-colors duration-150 ${
                here ? "text-paper" : "text-ink/75 hover:bg-ink/8 hover:text-ink"
              }`}
            >
              {l.label}
              <Pending />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Con la red lenta, el enlace late mientras llega la página. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      aria-hidden="true"
      className="absolute inset-x-4 bottom-1 h-0.5 animate-pulse rounded-full bg-mango"
    />
  ) : null;
}
