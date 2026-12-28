"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ProductCard from "./ProductCard";
import { useCart } from "./CartProvider";
import { useSite } from "./SiteProvider";
import { saleFrom } from "@/lib/cart";
import { discountFor } from "@/lib/discounts";
import type { Product } from "@/lib/content";
import { recommendedProducts } from "@/lib/recommended";
import { categoryHref, ON_SALE } from "@/lib/routes";
import { buildIndex, completions, searchMenu, suggestions } from "@/lib/search";

/**
 * Productos por página. Doce se reparte parejo en las rejillas de 2, 3 y 4
 * columnas: ninguna página termina con una fila coja.
 */
const PAGE_SIZE = 12;

/** Alto de la barra de navegación, que es fija (4.25rem). */
const NAV_HEIGHT = 68;

export default function MenuSection() {
  const [page, setPage] = useState(1);
  const site = useSite();
  const { categories, products, dailyIds } = site;
  /*
   * La categoría vive en la dirección (`/menu?cat=matcha`): se puede enlazar
   * desde la portada o el pie, compartir, y sigue ahí al recargar.
   */
  const wanted = useSearchParams().get("cat");
  const onSale = useMemo(
    () => products.filter((p) => discountFor(p.id, site.discounts)),
    [products, site.discounts],
  );
  const known = wanted === ON_SALE ? onSale.length > 0 : categories.some((c) => c.id === wanted);
  const cat = known ? (wanted as string) : "todo";
  /** Marca fija justo antes de los filtros: a dónde se vuelve al cambiar de página. */
  const topRef = useRef<HTMLDivElement>(null);

  // Búsqueda. Se escribe en `query` al instante; los resultados se calculan
  // con `useDeferredValue` para que el teclado nunca espere a la rejilla.
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const deferred = useDeferredValue(query);
  const searching = deferred.trim().length > 0;
  const index = useMemo(
    () => buildIndex(products, categories, (p) => saleFrom(p, site).price),
    [products, categories, site],
  );
  const result = useMemo(() => searchMenu(index, deferred), [index, deferred]);
  const ideas = useMemo(() => suggestions(index), [index]);
  const completes = useMemo(() => completions(index, query), [index, query]);

  // Recomendados: salen al abrir el buscador vacío y cuando una búsqueda no encuentra nada,
  // para que nunca quede una pantalla en blanco.
  const recommended = useMemo(
    () => recommendedProducts(products, dailyIds).slice(0, 4),
    [products, dailyIds],
  );

  const all = searching
    ? result.products
    : cat === "todo"
      ? products
      : cat === ON_SALE
        ? onSale
        : products.filter((p) => p.category === cat);
  const active = categories.find((c) => c.id === cat);
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  // Si el equipo quita productos con la página abierta, no quedarse en una página vacía.
  const current = Math.min(page, pages);
  const list = all.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  // También cuando la categoría cambia por un enlace (el pie de página), no
  // sólo por las píldoras: por eso se mira la dirección y no el clic.
  const [shownCat, setShownCat] = useState(cat);
  if (shownCat !== cat) {
    setShownCat(cat);
    setQuery("");
    setPage(1);
  }

  const setCat = (id: string) => {
    setQuery("");
    setPage(1);
    // Sin pasar por el servidor: Next recoge el cambio en `useSearchParams`.
    window.history.replaceState(null, "", id === "todo" ? "/menu" : categoryHref(id));
    toTop();
  };

  const search = (text: string) => {
    setQuery(text);
    setPage(1);
  };

  /**
   * Al principio de la lista, si ya se pasó de largo. De golpe y no suave: las
   * tarjetas nuevas ya entran animadas y ver pasar toda la lista sólo demora.
   */
  const toTop = () => {
    const el = topRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - NAV_HEIGHT;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
  };

  const goTo = (n: number) => {
    setPage(n);
    toTop();
  };

  const trimmed = deferred.trim();
  const status = !searching
    ? cat === ON_SALE
      ? "El precio ya trae el descuento"
      : (active?.note ?? "Fruta congelada, nunca hielo")
    : result.products.length === 0
      ? `Nada con «${trimmed}»`
      : result.partial
        ? `Nada exacto con «${trimmed}» · lo más parecido`
        : `${result.products.length} ${result.products.length === 1 ? "resultado" : "resultados"} para «${trimmed}»`;

  return (
    <section id="menu" className="relative bg-paper pb-20 pt-6 lg:pb-28 lg:pt-8">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <div ref={topRef} aria-hidden="true" />
        {/* Buscador y filtros, pegados bajo la barra: la lista es larga y
            cambiar de categoría no debe costar volver arriba. */}
        <div className="sticky top-[4.25rem] z-30 -mx-4 border-b-[1.5px] border-ink/10 bg-paper/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-4 lg:px-10 lg:py-3">
          <SearchBox
            value={query}
            onChange={search}
            onFocusChange={setFocused}
            completions={completes}
            ideas={ideas}
            recommended={recommended}
            open={focused && !query.trim()}
          />
          <div className="mt-2 min-w-0 lg:mt-0.5">
            <CategoryRail activeKey={searching ? "buscar" : cat}>
              <FilterPill active={!searching && cat === "todo"} onClick={() => setCat("todo")}>
                Todo <span className="opacity-50">{products.length}</span>
              </FilterPill>
              {onSale.length > 0 ? (
                <FilterPill
                  active={!searching && cat === ON_SALE}
                  onClick={() => setCat(ON_SALE)}
                >
                  <span
                    className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-mango"
                    aria-hidden="true"
                  />
                  Con descuento <span className="opacity-50">{onSale.length}</span>
                </FilterPill>
              ) : null}
              {categories.map((c) => {
                const n = products.filter((p) => p.category === c.id).length;
                return (
                  <FilterPill
                    key={c.id}
                    active={!searching && cat === c.id}
                    onClick={() => setCat(c.id)}
                  >
                    <span className="inline-block first-letter:uppercase">{c.name}</span>{" "}
                    <span className="opacity-50">{n}</span>
                  </FilterPill>
                );
              })}
            </CategoryRail>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="u-mono text-ink/40" aria-live="polite">
            {status}
          </p>
          {pages > 1 ? (
            <p className="u-mono text-ink/40">
              {(current - 1) * PAGE_SIZE + 1}–{(current - 1) * PAGE_SIZE + list.length} de{" "}
              {all.length}
            </p>
          ) : null}
        </div>

        {/* Sin resultados: nunca una pantalla vacía. Ideas que sí encuentran
            algo y lo más pedido, para seguir desde ahí. */}
        {searching && result.products.length === 0 ? (
          <div className="mt-8">
            <p className="text-ink/70">Prueba con otra palabra o con una de estas ideas:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {ideas.map((idea) => (
                <IdeaChip key={idea} onClick={() => search(idea)}>
                  {idea}
                </IdeaChip>
              ))}
              <IdeaChip onClick={() => search("")}>Ver todo el menú</IdeaChip>
            </div>
            {recommended.length > 0 ? (
              <>
                <p className="u-mono mt-10 text-ink/45">Te puede gustar</p>
                <div className="mt-4 grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                  {recommended.map((p) => (
                    <ProductCard key={p.id} p={p} />
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {/* Rejilla. Cuatro columnas sólo desde xl: en un portátil de 1024–1280 px
            la carta quedaba en 180–245 px de contenido y el pie (precio + Editar
            + agregar, ~250 px) no cabía: el precio se montaba sobre «Editar». */}
        {/* Dos columnas desde 360 px; por debajo (iPhone SE, Galaxy pequeños)
            una tarjeta de 136 px no deja sitio ni al precio ni a la foto. */}
        {/* La clave hace que las tarjetas entren de nuevo al cambiar de
            categoría o de página, pero no con cada letra que se busca. */}
        <div
          key={searching ? "buscar" : `${cat}-${current}`}
          className="stamp-grid mt-6 grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4"
        >
          {list.map((p, i) => (
            <ProductCard key={p.id} p={p} eager={i < 4} />
          ))}
        </div>

        {pages > 1 ? <Pagination page={current} pages={pages} onChange={goTo} /> : null}
      </div>
    </section>
  );
}

/**
 * La caja de búsqueda.
 *
 * Busca mientras se escribe. Vacía y con el foco, ofrece ideas que sí dan
 * resultados y lo más pedido; escribiendo, completa la palabra con las del
 * menú. Escape la borra.
 */
function SearchBox({
  value,
  onChange,
  onFocusChange,
  completions,
  ideas,
  recommended,
  open,
}: {
  value: string;
  onChange: (v: string) => void;
  onFocusChange: (v: boolean) => void;
  completions: string[];
  ideas: string[];
  recommended: Product[];
  open: boolean;
}) {
  const { openSheet } = useCart();
  const input = useRef<HTMLInputElement>(null);
  // El panel se cierra al salir del buscador, pero no antes de que el clic
  // dentro de él llegue: por eso se espera un instante al perder el foco.
  const blur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pick = (text: string) => {
    onChange(text);
    input.current?.focus();
  };

  return (
    <div
      className="relative"
      onFocus={() => {
        clearTimeout(blur.current);
        onFocusChange(true);
      }}
      onBlur={() => {
        blur.current = setTimeout(() => onFocusChange(false), 120);
      }}
    >
      <label htmlFor="menu-search" className="sr-only">
        Buscar en el menú
      </label>
      <div className="flex min-h-12 items-center gap-2 rounded-full border-[1.5px] border-ink bg-white px-4 focus-within:shadow-[2px_3px_0_0_var(--color-ink)]">
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          aria-hidden="true"
          className="shrink-0 text-ink/50"
        >
          <circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m12 12 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          id="menu-search"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onChange("");
            // Enter cierra el teclado del teléfono: los resultados ya están.
            if (e.key === "Enter") input.current?.blur();
          }}
          placeholder="Busca mango, matcha, tropical…"
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-ink outline-none placeholder:text-ink/40 [&::-webkit-search-cancel-button]:hidden"
        />
        {value ? (
          <button
            type="button"
            onClick={() => pick("")}
            aria-label="Borrar búsqueda"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink/50 hover:bg-ink/5 hover:text-ink"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path
                d="M2 2l8 8M10 2l-8 8"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        ) : null}
      </div>

      {/* Completar la palabra mientras se escribe. */}
      {value.trim() && completions.length > 0 ? (
        <div className="rail mt-2 flex gap-2" aria-label="Sugerencias">
          {completions.map((c) => (
            <IdeaChip key={c} onClick={() => pick(c)}>
              {c}
            </IdeaChip>
          ))}
        </div>
      ) : null}

      {/* Buscador vacío con el foco: ideas y lo más pedido. */}
      {open && (ideas.length > 0 || recommended.length > 0) ? (
        <div className="absolute inset-x-0 top-full z-40 mt-2 rounded-[22px] border-[1.5px] border-ink bg-white p-4 shadow-[3px_4px_0_0_var(--color-ink)]">
          {ideas.length > 0 ? (
            <>
              <p className="u-mono text-ink/45">Ideas</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ideas.map((idea) => (
                  <IdeaChip key={idea} onClick={() => pick(idea)}>
                    {idea}
                  </IdeaChip>
                ))}
              </div>
            </>
          ) : null}
          {recommended.length > 0 ? (
            <>
              <p className="u-mono mt-4 text-ink/45">Lo más pedido</p>
              <ul className="mt-1 divide-y divide-ink/10">
                {recommended.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => openSheet(p)}
                      className="flex min-h-11 w-full items-center gap-3 py-2 text-left hover:text-mango-deep"
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-ink/25"
                        style={{ background: p.color }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      {p.badge ? <span className="u-mono text-ink/40">{p.badge}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function IdeaChip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-9 shrink-0 whitespace-nowrap rounded-full border-[1.5px] border-ink/20 bg-white px-3.5 text-[0.85rem] text-ink/75 transition-colors hover:border-ink hover:text-ink"
    >
      {children}
    </button>
  );
}

/**
 * El riel de categorías. En móvil se desliza con el dedo; en PC no hay
 * barra de scroll ni gesto, así que las que no caben quedaban inalcanzables.
 * Ahora hay flechas a los lados (sólo cuando queda algo por ese lado), un
 * desvanecido que avisa que la fila sigue, y la categoría elegida se trae a
 * la vista.
 */
function CategoryRail({ activeKey, children }: { activeKey: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [measure]);

  // La categoría elegida, siempre entera a la vista.
  useEffect(() => {
    const el = ref.current;
    const pill = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !pill) return;
    const pad = 48;
    if (pill.offsetLeft < el.scrollLeft + pad) {
      el.scrollTo({ left: pill.offsetLeft - pad, behavior: "smooth" });
    } else if (pill.offsetLeft + pill.offsetWidth > el.scrollLeft + el.clientWidth - pad) {
      el.scrollTo({ left: pill.offsetLeft + pill.offsetWidth - el.clientWidth + pad, behavior: "smooth" });
    }
  }, [activeKey]);

  const nudge = (dir: -1 | 1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  /*
   * Con el mouse, sin tener que atinarle a nada:
   * - Acercarse a un borde desliza la fila hacia ese lado, más rápido cuanto
   *   más cerca del borde (zona de 96 px).
   * - Arrastrar con el botón apretado la mueve como con el dedo; si hubo
   *   arrastre, el clic de soltar no cambia de categoría.
   * - La rueda vertical la mueve en horizontal mientras quede fila por ese
   *   lado; al llegar al final, la rueda vuelve a mover la página.
   * En pantallas táctiles nada de esto aplica: ahí se desliza con el dedo.
   */
  const glide = useRef<{ speed: number; raf: number }>({ speed: 0, raf: 0 });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const stopGlide = () => {
    cancelAnimationFrame(glide.current.raf);
    glide.current = { speed: 0, raf: 0 };
  };
  useEffect(() => stopGlide, []);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;

    if (drag.current) {
      const dx = e.clientX - drag.current.x;
      if (Math.abs(dx) > 5) drag.current.moved = true;
      el.scrollLeft = drag.current.left - dx;
      return;
    }

    const box = el.getBoundingClientRect();
    const zone = 96;
    const fromLeft = e.clientX - box.left;
    const fromRight = box.right - e.clientX;
    const speed =
      fromLeft < zone && edges.left
        ? -((zone - fromLeft) / zone) * 9
        : fromRight < zone && edges.right
          ? ((zone - fromRight) / zone) * 9
          : 0;
    glide.current.speed = speed;
    if (speed && !glide.current.raf) {
      const tick = () => {
        const r = ref.current;
        if (!r || !glide.current.speed) {
          glide.current.raf = 0;
          return;
        }
        r.scrollLeft += glide.current.speed;
        glide.current.raf = requestAnimationFrame(tick);
      };
      glide.current.raf = requestAnimationFrame(tick);
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    stopGlide();
    drag.current = { x: e.clientX, left: el.scrollLeft, moved: false };
  };

  const endDrag = () => {
    // Se suelta un momento después: el `click` que sigue todavía debe saber si hubo arrastre.
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (drag.current?.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const canGo =
        e.deltaY > 0
          ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1
          : el.scrollLeft > 0;
      if (!canGo) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    // `passive: false`: si no, el navegador no deja frenar el scroll de la página.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const fade = `linear-gradient(to right, ${edges.left ? "transparent, #000 3rem" : "#000"}, ${
    edges.right ? "#000 calc(100% - 3rem), transparent" : "#000"
  })`;

  return (
    // Los eventos del mouse van en el contenedor, no en la fila: así el
    // deslizamiento sigue mientras el cursor está sobre las flechas.
    <div
      className="relative"
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={endDrag}
      onPointerLeave={() => {
        stopGlide();
        if (drag.current) endDrag();
      }}
      onClickCapture={onClickCapture}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* `md:snap-none`: con el imán de `.rail` el deslizamiento de a pocos
          píxeles volvería siempre a la píldora de antes. */}
      <div
        ref={ref}
        className="rail relative select-none md:snap-none"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
        role="group"
        aria-label="Categorías del menú"
      >
        {children}
      </div>
      <RailArrow dir={-1} show={edges.left} onClick={() => nudge(-1)} />
      <RailArrow dir={1} show={edges.right} onClick={() => nudge(1)} />
    </div>
  );
}

function RailArrow({ dir, show, onClick }: { dir: -1 | 1; show: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      aria-label={dir < 0 ? "Ver categorías anteriores" : "Ver más categorías"}
      className={`absolute top-0 z-10 hidden h-11 w-11 place-items-center rounded-full border-[1.5px] border-ink bg-white text-ink shadow-[2px_3px_0_0_var(--color-ink)] transition-[opacity,transform] duration-200 hover:-translate-y-px hover:bg-pulp active:translate-y-px active:shadow-none md:grid ${
        dir < 0 ? "left-0" : "right-0"
      } ${show ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <Chevron dir={dir} />
    </button>
  );
}

function Chevron({ dir }: { dir: -1 | 1 }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path
        d={dir < 0 ? "M9 2 4 7l5 5" : "M5 2l5 5-5 5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Números a mostrar: siempre la primera, la última y las vecinas de la actual. */
function pageItems(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  if (from > 2) out.push("…");
  for (let n = from; n <= to; n++) out.push(n);
  if (to < pages - 1) out.push("…");
  out.push(pages);
  return out;
}

function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (n: number) => void;
}) {
  const step =
    "flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-ink px-4 shadow-[2px_3px_0_0_var(--color-ink)] transition-transform hover:-translate-y-px active:translate-y-px active:shadow-none disabled:pointer-events-none disabled:border-ink/15 disabled:text-ink/30 disabled:shadow-none";

  return (
    <nav aria-label="Páginas del menú" className="mt-12 flex flex-col items-center gap-4">
      <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-center">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          aria-label="Página anterior"
          className={`u-mono ${step} bg-white text-ink hover:bg-pulp`}
        >
          <Chevron dir={-1} />
          <span className="hidden sm:inline">Anterior</span>
        </button>

        {/* En teléfonos pequeños los números no caben: «3 / 7» en su lugar. */}
        <span className="u-mono text-ink/60 sm:hidden">
          {page} / {pages}
        </span>

        <ol className="hidden items-center gap-1.5 sm:flex">
          {pageItems(page, pages).map((n, i) =>
            n === "…" ? (
              <li key={`gap-${i}`} className="u-mono w-6 text-center text-ink/35" aria-hidden="true">
                …
              </li>
            ) : (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => onChange(n)}
                  aria-current={n === page ? "page" : undefined}
                  aria-label={`Página ${n}`}
                  className={`u-mono grid h-11 min-w-11 place-items-center rounded-full border-[1.5px] px-2 transition-colors ${
                    n === page
                      ? "border-ink bg-ink text-paper"
                      : "border-ink/20 bg-white text-ink/70 hover:border-ink hover:text-ink"
                  }`}
                >
                  {n}
                </button>
              </li>
            ),
          )}
        </ol>

        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= pages}
          aria-label="Página siguiente"
          className={`u-mono ${step} bg-mango text-white hover:bg-mango-deep disabled:bg-white`}
        >
          <span className="hidden sm:inline">Siguiente</span>
          <Chevron dir={1} />
        </button>
      </div>
    </nav>
  );
}

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-4 text-[0.95rem] font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
        active
          ? "border-ink bg-ink text-paper"
          : "border-ink/20 bg-white text-ink/70 hover:border-ink hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
