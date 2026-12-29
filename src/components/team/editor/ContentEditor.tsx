"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CupLoader } from "@/components/CupLoader";
import { useRouter } from "next/navigation";
import {
  Area,
  Color,
  MaybeMoney,
  Money,
  Media,
  Num,
  Panel,
  Range,
  Row,
  Select,
  StringList,
  Text,
  Toggle,
} from "./fields";
import {
  badOffers,
  builderPrice,
  builderSizePrice,
  builderSizes,
  fromPrice,
  money,
  sizePrice,
} from "@/lib/cart";
import {
  BUILDER_MAX_LIMIT,
  blankBuilderItem,
  blankCategory,
  blankProduct,
  blankStore,
  builderRules,
  defaultSite,
  sizeKb,
  type SiteContent,
} from "@/lib/site";
import { resetSiteContent, saveSiteContent } from "@/actions/content";
import { useSite } from "@/components/SiteProvider";
import type { BuilderItem, SectionKey, Vessel } from "@/lib/content";
import { ART_SCALE, artScaleOf, PHOTO_SCALE, photoScaleOf, type Product } from "@/lib/content";
import VesselArt from "@/components/VesselArt";
import PanelHead from "../PanelHead";
import DailyEditor from "./DailyEditor";
import ContentHome, { Photo } from "./ContentHome";
import { isSampleSlide, partFrom, PARTS, type PartId } from "./parts";
import { normalize } from "@/lib/search";
import { mediaUrl } from "@/lib/media";

const VESSELS: { value: Vessel; label: string }[] = [
  { value: "cup", label: "Vaso para llevar" },
  { value: "glass", label: "Vaso de vidrio" },
  { value: "chawan", label: "Chawan (matcha)" },
  { value: "bowl", label: "Bowl" },
  { value: "bottle", label: "Botella" },
];

const SECTION_LABEL: Record<SectionKey, string> = {
  daily: "Batidos del día",
  menu: "Menú",
  builder: "Arma tu blend",
  stores: "Tiendas",
  contact: "Contacto",
};

export default function ContentEditor({
  part,
  active,
  onPart,
  canRestore,
  onDirty,
}: {
  /** La parte que pide la dirección; sin ninguna, el dibujo de la tienda. */
  part: string | null;
  /** Si «Contenido» es lo que se está viendo. Oculto, se queda como estaba. */
  active: boolean;
  onPart: (part: PartId | null) => void;
  /** «Restaurar» borra todo lo publicado: sólo se le enseña a un administrador. */
  canRestore: boolean;
  /** Avisa si hay cambios sin publicar, para marcarlo en la navegación. */
  onDirty?: (dirty: boolean) => void;
}) {
  const router = useRouter();
  // Lo publicado, tal y como lo está sirviendo el servidor ahora mismo.
  const published = useSite();

  // Borrador local: nada se publica hasta pulsar Publicar.
  const [draft, setDraft] = useState<SiteContent>(published);
  const [saved, setSaved] = useState<SiteContent>(published);
  const [tab, setTab] = useState(partFrom(part));
  if (active && partFrom(part) !== tab) setTab(partFrom(part));
  const info = PARTS.find((p) => p.id === tab);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Si otra persona publica cambios, el borrador propio no se pisa: sólo se
  // actualiza la referencia de lo publicado si no hay nada sin guardar.
  useEffect(() => {
    setSaved(published);
    setDraft((d) =>
      JSON.stringify(d) === JSON.stringify(saved)
        ? published
        : // Con algo a medias se conserva; lo que se edita en otro apartado, no.
          { ...d, kiosk: published.kiosk, discounts: published.discounts },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [published]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const customized = useMemo(
    // Los descuentos se guardan aparte: no cuentan como contenido cambiado.
    () => JSON.stringify({ ...saved, discounts: [] }) !== JSON.stringify(defaultSite()),
    [saved],
  );

  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  // Ofertas del día que no bajan el precio, con lo que hay escrito ahora.
  const bad = useMemo(() => badOffers(draft), [draft]);

  // Para encontrar una bebida entre sesenta.
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("todo");
  const [fresh, setFresh] = useState<string | null>(null);
  const matches = (p: Product) =>
    (cat === "todo" || (cat === "agotado" ? Boolean(p.soldOut) : p.category === cat)) &&
    normalize(p.name).includes(normalize(query.trim()));

  /** Abre «Categorías y precios» en la que toca. */
  const openCategory = (id: string) => {
    const row = document.getElementById(`categoria-${id}`);
    row?.closest("details")?.setAttribute("open", "");
    row?.scrollIntoView({ block: "center", behavior: "instant" });
    row?.querySelector<HTMLInputElement>("input[inputmode]")?.focus({ preventScroll: true });
  };

  // Aviso del navegador si se cierra la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  // El servidor la mete sola en los botones del quiosco que muestran todo el
  // menú (ver `withNewCategories`).
  const addCategory = () =>
    setDraft((d) => ({ ...d, categories: [...d.categories, blankCategory()] }));

  /*
   * «Arma tu blend». Los números se guardan tal cual se escriben: si al teclear
   * «10» en el máximo se recortara el resto en el «1» intermedio, el equipo
   * perdería lo que tenía. Lo que de verdad aplica lo calcula `builderRules`,
   * igual que en el servidor, y es lo que se enseña en los resúmenes.
   */
  const rules = builderRules(
    draft.builder,
    draft.builderIngredients.map((i) => i.name),
  );

  const setRules = (patch: Partial<SiteContent["builder"]>) =>
    setDraft((d) => ({ ...d, builder: { ...d.builder, ...patch } }));

  const togglePreset = (name: string) =>
    setDraft((d) => {
      const on = d.builder.preset.includes(name);
      const preset = on ? d.builder.preset.filter((n) => n !== name) : [...d.builder.preset, name];
      return { ...d, builder: { ...d.builder, preset } };
    });

  // Al renombrar un ingrediente, los marcados al abrir lo siguen; al borrarlo,
  // desaparece de ahí. Sin esto quedaría un nombre fantasma y la sección
  // abriría con un hueco.
  const setBuilderItems = (
    key: "builderBases" | "builderIngredients",
    items: BuilderItem[],
    rename?: { from: string; to: string },
  ) =>
    setDraft((d) => {
      if (key === "builderBases") return { ...d, builderBases: items };
      const preset = (
        rename ? d.builder.preset.map((n) => (n === rename.from ? rename.to : n)) : d.builder.preset
      ).filter((n) => items.some((i) => i.name === n));
      return { ...d, builderIngredients: items, builder: { ...d.builder, preset } };
    });

  const save = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveSiteContent(draft);
        if ("error" in res) {
          setError(res.error);
          return;
        }
        setSaved(draft);
        setFlash("Publicado. La tienda ya lo muestra.");
        setTimeout(() => setFlash(null), 3000);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo guardar.");
      }
    });
  };

  const discard = () => setDraft(saved);

  const restore = () => {
    if (!confirm("¿Volver a los textos y precios originales? Se pierde lo que hayas publicado.")) {
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await resetSiteContent();
        if ("error" in res) {
          setError(res.error);
          return;
        }
        const base = defaultSite();
        setDraft(base);
        setSaved(base);
        setFlash("Contenido restaurado.");
        setTimeout(() => setFlash(null), 3000);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo restaurar.");
      }
    });
  };

  return (
    <div className="view-in pb-40 sm:pb-28">
      {tab === null ? (
        <>
          <PanelHead title="Contenido">
            Aquí se cambia lo que ven los clientes en la tienda. Edita lo que quieras y toca
            «Publicar» abajo: hasta ese momento nadie nota nada.
          </PanelHead>
          <ContentHome draft={draft} badOffers={bad.length} onOpen={onPart} />
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onPart(null)}
            className="-mt-2 mb-1 flex min-h-11 items-center gap-2 font-medium text-ink/75 hover:text-ink"
          >
            <svg width="9" height="14" viewBox="0 0 9 14" aria-hidden="true">
              <path d="M7.500 1.500 2 7l5.500 5.500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Todas las partes
          </button>
          <PanelHead
            title={info!.label}
            action={
              <a href={info!.href} target="_blank" rel="noopener" className="btn btn-sm btn-paper">
                Verlo en la tienda
              </a>
            }
          >
            {info!.what} <span className="whitespace-nowrap">Se ve en: {info!.where.toLowerCase()}.</span>
          </PanelHead>
        </>
      )}

      {tab === null ? null : (
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[11.5rem_minmax(0,1fr)] xl:gap-7">
      {/* En PC, las otras partes a un lado para saltar entre ellas. En el
          teléfono se vuelve al dibujo con «Todas las partes». */}
      <nav aria-label="Partes de la tienda" className="hidden gap-1 lg:sticky lg:top-6 lg:grid">
        {PARTS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onPart(t.id)}
            aria-label={t.label}
            aria-pressed={tab === t.id}
            className={`team-tab min-h-11 rounded-xl px-3.5 py-2 text-left font-medium leading-tight ${
              tab === t.id ? "bg-ink text-paper" : "text-ink/75 hover:bg-white"
            }`}
          >
            {t.label}
            {t.id === "dia" && bad.length > 0 ? (
              <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-mango px-1 text-[0.72rem] font-semibold text-ink">
                {bad.length}
                <span className="sr-only"> por revisar</span>
              </span>
            ) : null}
          </button>
        ))}
      </nav>

      <div key={tab} className="view-in grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        {tab === "carrusel" ? (
          <>
            <Note>
              Toca una pantalla para cambiarla. Cada una lleva una <b>foto principal</b>, grande al
              lado del texto, y un <b>fondo</b> detrás de todo, que puede ser un video. Sin foto se
              ve un vaso dibujado.
            </Note>
            {draft.slides.map((s, i) => (
              <Panel
                key={s.id}
                title={`${s.title} ${s.accent}`}
                meta={`Pantalla ${i + 1}. ${isSampleSlide(s) ? "Tiene el texto de ejemplo: cámbialo o elimínala." : s.kicker}`}
                warn={isSampleSlide(s)}
                removeLabel="Eliminar esta pantalla"
                thumb={
                  <span
                    className="grid h-12 w-12 place-items-center overflow-hidden rounded-2xl border-[1.5px] border-ink/20"
                    style={{ background: s.tone }}
                  >
                    {s.art ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl(s.art, { width: 120 })} alt="" className="h-full w-full object-contain" />
                    ) : null}
                  </span>
                }
                onRemove={
                  draft.slides.length > 1
                    ? () =>
                        set(
                          "slides",
                          draft.slides.filter((_, j) => j !== i),
                        )
                    : undefined
                }
              >
                {(() => {
                  const upd = (patch: Partial<(typeof draft.slides)[number]>) =>
                    set(
                      "slides",
                      draft.slides.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                    );
                  return (
                    <>
                      <Row>
                        <Text
                          label="Texto pequeño de arriba"
                          value={s.kicker}
                          onChange={(v) => upd({ kicker: v })}
                        />
                        <Color label="Color" value={s.tone} onChange={(v) => upd({ tone: v })} />
                      </Row>
                      <Row>
                        <Text
                          label="Título"
                          value={s.title}
                          onChange={(v) => upd({ title: v })}
                          hint="Primera línea, en negro"
                        />
                        <Text
                          label="Palabra destacada"
                          value={s.accent}
                          onChange={(v) => upd({ accent: v })}
                          hint="Segunda línea, en cursiva y a color"
                        />
                      </Row>
                      <Area label="Texto" value={s.body} onChange={(v) => upd({ body: v })} />
                      <Row>
                        <Text
                          label="Texto del botón"
                          value={s.cta.label}
                          onChange={(v) => upd({ cta: { ...s.cta, label: v } })}
                        />
                        <Select
                          label="El botón lleva a"
                          value={s.cta.href}
                          onChange={(v) => upd({ cta: { ...s.cta, href: v } })}
                          options={[
                            { value: "#menu", label: "Página del menú" },
                            { value: "#descuentos", label: "Descuentos (portada, si hay)" },
                            { value: "#del-dia", label: "Batidos del día (portada)" },
                            { value: "#constructor", label: "Arma tu blend (portada)" },
                            { value: "#tiendas", label: "Página de tiendas" },
                            { value: "#contacto", label: "Página de contacto" },
                          ]}
                        />
                      </Row>
                      <Media
                        label="Foto principal (la grande, encima del carrusel)"
                        value={s.art}
                        onChange={(v) => upd({ art: v })}
                      />
                      {s.art ? (
                        <ArtSizer
                          art={s.art}
                          tone={s.tone}
                          value={artScaleOf(s)}
                          onChange={(v) => upd({ artScale: v })}
                        />
                      ) : null}
                      {s.art ? null : (
                        <Select
                          label="Recipiente ilustrado (se usa mientras no haya foto)"
                          value={s.vessel}
                          onChange={(v) => upd({ vessel: v as Vessel })}
                          options={VESSELS}
                        />
                      )}

                      <Media
                        label="Fondo para PC: video o foto horizontal (1920 × 1080)"
                        value={s.media}
                        onChange={(v) => upd({ media: v })}
                        allowVideo
                      />
                      {s.media ? (
                        <>
                          <Media
                            label="Fondo para celular: vertical (1080 × 1920), opcional"
                            value={s.mediaMobile}
                            onChange={(v) => upd({ mediaMobile: v })}
                            allowVideo
                          />
                          {s.mediaMobile ? null : (
                            <p className="u-mono -mt-1 text-ink/60">
                              Sin fondo para celular, el teléfono muestra el de PC recortado
                              al centro.
                            </p>
                          )}
                        </>
                      ) : null}
                      {s.media ? (
                        <Range
                          label="Cuánto se ve el fondo"
                          value={s.mediaOpacity ?? 55}
                          onChange={(v) => upd({ mediaOpacity: v })}
                          hint="Bájalo si el titular cuesta leerse"
                        />
                      ) : null}
                    </>
                  );
                })()}
              </Panel>
            ))}
            <AddButton
              label="Añadir pantalla"
              onClick={() =>
                set("slides", [
                  ...draft.slides,
                  {
                    id: `slide-${Date.now().toString(36)}`,
                    kicker: "Nuevo",
                    title: "Título",
                    accent: "destacado",
                    body: "Cuenta de qué se trata.",
                    cta: { label: "Ver el menú", href: "#menu" },
                    tone: "#7B3FF2",
                    vessel: "cup",
                  },
                ])
              }
            />
          </>
        ) : null}

        {tab === "dia" ? (
          <>
            <Note>
              Elige las tres bebidas de hoy y a cuánto dejas cada medida del vaso.
              Si hoy no se puede preparar una, márcala agotada en «Menú».
            </Note>
            <DailyEditor draft={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
          </>
        ) : null}

        {tab === "menu" ? (
          <>
            <Note>
              Toca una bebida para cambiarla. Si se acabó, márcala agotada ahí mismo. El precio lo
              pone la categoría: cámbialo una vez y cambia en todas las suyas.
            </Note>

            <Panel
              title="Categorías y precios"
              meta="Cambia un precio en todas las bebidas de una categoría, o crea una nueva"
            >
              {draft.categories.map((c, i) => {
                const used = draft.products.filter((p) => p.category === c.id).length;
                const upd = (patch: Partial<typeof c>) =>
                  set(
                    "categories",
                    draft.categories.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                  );
                return (
                  <div
                    key={c.id}
                    id={`categoria-${c.id}`}
                    className="grid gap-3 border-t-[1.5px] border-ink/10 pt-3 first:border-0 first:pt-0"
                  >
                    <Row>
                      <Text label="Nombre" value={c.name} onChange={(v) => upd({ name: v })} />
                      <Text
                        label="Nota"
                        value={c.note}
                        onChange={(v) => upd({ note: v })}
                        hint="Sale bajo los filtros del menú"
                      />
                    </Row>
                    {/* El precio vive aquí: todas las bebidas de la categoría
                        cuestan lo mismo en cada tamaño, salvo las que tengan
                        «precio propio». El vaso no cuesta: sólo es el tamaño. */}
                    {draft.sizes.length > 0 ? (
                      <div>
                        <span className="u-mono mb-1.5 block text-ink/60">
                          Precio por tamaño para toda la categoría
                        </span>
                        <Row cols={draft.sizes.length > 2 ? 3 : 2}>
                          {draft.sizes.map((t) => (
                            <MaybeMoney
                              key={t.id}
                              label={`${t.label} · ${t.volume}`}
                              value={c.prices?.[t.id]}
                              placeholder={c.prices ? "No se vende" : "Sin definir"}
                              onChange={(v) => {
                                const next = { ...(c.prices ?? {}) };
                                if (v === undefined) delete next[t.id];
                                else next[t.id] = v;
                                upd({ prices: Object.keys(next).length ? next : undefined });
                              }}
                            />
                          ))}
                        </Row>
                        <p className="u-mono mt-1.5 normal-case tracking-[0.01em] text-ink/60">
                          {c.prices
                            ? "Vacío = esta categoría no se vende en ese tamaño. Una bebida puede tener precio propio."
                            : "Sin precios aquí, cada bebida usa el suyo. Ponlos para no repetirlos bebida por bebida."}
                        </p>
                      </div>
                    ) : null}
                    {/* Borrar una categoría con bebidas dentro las dejaría invisibles
                        en el menú, así que primero hay que vaciarla o moverlas. */}
                    <button
                      type="button"
                      disabled={used > 0 || draft.categories.length < 2}
                      onClick={() =>
                        set(
                          "categories",
                          draft.categories.filter((_, j) => j !== i),
                        )
                      }
                      className="u-mono min-h-11 justify-self-start rounded-full border-[1.5px] border-ink/20 px-3.5 text-ink/60 transition-colors hover:border-mango-deep hover:text-mango-deep disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {used > 0 ? `No se puede: tiene ${used} bebida(s)` : "Eliminar categoría"}
                    </button>
                  </div>
                );
              })}
              <AddButton label="Añadir categoría" onClick={addCategory} />
            </Panel>

            <div className="mt-3 flex flex-wrap gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar una bebida"
                aria-label="Buscar una bebida"
                className="input min-w-0 flex-1 basis-52 rounded-2xl"
              />
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                aria-label="Ver sólo una categoría"
                className="input min-w-0 flex-1 basis-44 rounded-2xl"
              >
                <option value="todo">Todas las categorías</option>
                <option value="agotado">Sólo lo agotado</option>
                {draft.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {draft.categories.map((c) => {
              const all = draft.products
                .map((p, index) => ({ p, index }))
                .filter(({ p }) => p.category === c.id);
              const shown = all.filter(({ p }) => matches(p));
              // Buscando, sólo las categorías con algo; sin buscar, también las vacías.
              if (shown.length === 0 && (query.trim() || cat !== "todo") && cat !== c.id) return null;
              const prices = draft.sizes
                .filter((t) => typeof c.prices?.[t.id] === "number")
                .map((t) => `${t.label} ${money(c.prices![t.id])}`);
              return (
                <section key={c.id} className="mt-4">
                  <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0">
                      <h2 className="text-[1.2rem] font-semibold leading-tight first-letter:uppercase">
                        {c.name}
                      </h2>
                      <p className="mt-0.5 text-[0.95rem] text-ink/70">
                        {prices.length > 0 ? prices.join(", ") : "Cada bebida tiene su propio precio"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCategory(c.id)}
                      className="min-h-11 font-medium text-ink/75 underline underline-offset-4 hover:text-ink"
                    >
                      {prices.length > 0 ? "Cambiar el precio de todas" : "Editar la categoría"}
                    </button>
                  </div>
                  <div className="grid gap-2">
                    {shown.map(({ p, index }) => {
                      const upd = (patch: Partial<typeof p>) =>
                        set(
                          "products",
                          draft.products.map((x, j) => (j === index ? { ...x, ...patch } : x)),
                        );
                      return (
                        <Panel
                          key={p.id}
                          title={p.name}
                          meta={`desde ${money(fromPrice(p, draft))}`}
                          thumb={<Photo p={p} className="h-12 w-12" />}
                          defaultOpen={fresh === p.id}
                          aside={
                            <SoldOut
                              name={p.name}
                              value={Boolean(p.soldOut)}
                              onChange={(v) => upd({ soldOut: v || undefined })}
                            />
                          }
                          removeLabel="Eliminar esta bebida"
                          onRemove={() => {
                            if (!confirm(`¿Eliminar «${p.name}» del menú? Si sólo se acabó por hoy, márcala agotada.`)) return;
                            set(
                              "products",
                              draft.products.filter((_, j) => j !== index),
                            );
                            set(
                              "dailyIds",
                              draft.dailyIds.filter((x) => x !== p.id),
                            );
                          }}
                        >
                          <Text label="Nombre" value={p.name} onChange={(v) => upd({ name: v })} />
                          <ProductPrices
                            product={p}
                            category={c}
                            site={draft}
                            onChange={upd}
                            onEditCategory={() => openCategory(c.id)}
                          />
                          <Area
                            label="Descripción"
                            value={p.tagline}
                            rows={2}
                            onChange={(v) => upd({ tagline: v })}
                          />
                          <Media
                            label="Foto del producto"
                            value={p.media}
                            onChange={(v) => upd({ media: v })}
                          />
                          {p.media ? (
                            <PhotoSizer product={p} onChange={(v) => upd({ mediaScale: v })} />
                          ) : null}
                          <Row>
                            <Select
                              label="Categoría"
                              value={p.category}
                              onChange={(v) => upd({ category: v })}
                              options={draft.categories.map((x) => ({
                                value: x.id,
                                label: x.name,
                              }))}
                            />
                            <Text
                              label="Etiqueta (opcional)"
                              value={p.badge ?? ""}
                              onChange={(v) => upd({ badge: v || undefined })}
                              hint="Más pedido, Nuevo, De temporada…"
                            />
                          </Row>
                          <More label="Ingredientes, color y dibujo">
                            <StringList
                              label="Ingredientes que se ven en la ficha"
                              values={p.ingredients.map((x) => x.name)}
                              addLabel="Añadir ingrediente"
                              onChange={(names) =>
                                upd({
                                  ingredients: names.map((name, k) => ({
                                    name,
                                    color: p.ingredients[k]?.color ?? p.color,
                                  })),
                                })
                              }
                            />
                            <Row>
                              <Color
                                label="Color de la bebida"
                                value={p.color}
                                onChange={(v) => upd({ color: v })}
                              />
                              <Select
                                label="Vaso dibujado, si no hay foto"
                                value={p.vessel}
                                onChange={(v) => upd({ vessel: v as Vessel })}
                                options={VESSELS}
                              />
                            </Row>
                          </More>
                        </Panel>
                      );
                    })}
                  </div>
                  {query.trim() || cat === "agotado" ? null : (
                    <AddButton
                      label={`Añadir en ${c.name}`}
                      onClick={() => {
                        const p = blankProduct(c.id);
                        setFresh(p.id);
                        set("products", [...draft.products, p]);
                      }}
                    />
                  )}
                </section>
              );
            })}
            {(query.trim() || cat === "agotado") && !draft.products.some(matches) ? (
              <p className="rounded-2xl border-[1.5px] border-dashed border-ink/25 px-4 py-8 text-center text-ink/70">
                {query.trim() ? `Nada con «${query.trim()}».` : "No hay nada agotado."}
              </p>
            ) : null}
          </>
        ) : null}

        {tab === "constructor" ? (
          <>
            <Note>
              Lo que el cliente puede elegir al armar su blend: las bases, los ingredientes y las
              reglas del juego. Las bases también son las que ofrece la ficha de cada bebida del
              menú. El encabezado de la sección («Elige tres…») se edita en «Textos».
            </Note>

            <Panel
              title="Reglas"
              meta={`Hasta ${rules.max} ingredientes · ${rules.included} en el precio${
                rules.toppings ? " · con adicionales" : " · sin adicionales"
              }`}
              defaultOpen
            >
              <Row>
                <Num
                  label="Máximo de ingredientes"
                  value={draft.builder.max}
                  min={1}
                  onChange={(v) => setRules({ max: Math.min(BUILDER_MAX_LIMIT, v) })}
                  suffix={`hasta ${BUILDER_MAX_LIMIT}`}
                />
                <Num
                  label="Incluidos en el precio base"
                  value={draft.builder.included}
                  min={0}
                  onChange={(v) => setRules({ included: v })}
                  suffix="los demás cobran recargo"
                />
              </Row>
              {draft.builder.included > rules.max ? (
                <p className="u-mono normal-case tracking-[0.01em] text-mango-deep">
                  Los incluidos no pueden superar al máximo: se toman como {rules.max}.
                </p>
              ) : null}
              <Toggle
                label="Ofrecer adicionales al armar el blend"
                value={draft.builder.toppings}
                onChange={(v) => setRules({ toppings: v })}
                hint={
                  draft.toppings.length > 0
                    ? `Los ${draft.toppings.length} de «Adicionales, extras y domicilio», con su precio`
                    : "No hay adicionales creados en «Adicionales, extras y domicilio»"
                }
              />

              <div>
                <span className="u-mono mb-1.5 block text-ink/60">
                  Marcados al abrir la sección · {rules.preset.length} de {rules.max}
                </span>
                {draft.builderIngredients.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {draft.builderIngredients.map((ing, i) => {
                      const on = rules.preset.includes(ing.name);
                      const full = !on && rules.preset.length >= rules.max;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => togglePreset(ing.name)}
                          aria-pressed={on}
                          disabled={full || !ing.name}
                          className={`flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-3.5 text-[0.85rem] transition-colors ${
                            on
                              ? "border-ink bg-ink text-paper"
                              : full || !ing.name
                                ? "cursor-not-allowed border-ink/10 text-ink/30"
                                : "border-ink/20 bg-white text-ink/70 hover:border-ink"
                          }`}
                        >
                          <span className="h-3 w-3 rounded-full" style={{ background: ing.color }} />
                          {ing.name || "Sin nombre"}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <p className="u-mono mt-1.5 normal-case tracking-[0.01em] text-ink/60">
                  Con ninguno marcado, la sección abre vacía y el cliente empieza de cero.
                </p>
              </div>
            </Panel>

            <Panel
              title="Precio"
              meta={
                builderSizes(draft.pricing, draft.sizes)
                  .map(
                    (s) =>
                      `${s.label} ${money(builderSizePrice(s.id, draft.pricing, draft.sizes) ?? 0)}`,
                  )
                  .join(" · ") || "Sin precio"
              }
              defaultOpen
            >
              {/* Como en las categorías: un precio por vaso, con los
                  ingredientes incluidos. Vacío = no se arma en ese tamaño.
                  Mientras no haya ninguno, el precio de siempre vale sólo
                  para el primer vaso y aparece ahí para ajustarlo. */}
              {draft.sizes.length > 0 ? (
                <div>
                  <span className="u-mono mb-1.5 block text-ink/60">
                    Precio por tamaño (hasta {rules.included} ingredientes)
                  </span>
                  <Row cols={draft.sizes.length > 2 ? 3 : 2}>
                    {draft.sizes.map((t) => (
                      <MaybeMoney
                        key={t.id}
                        label={`${t.label} · ${t.volume}`}
                        value={builderSizePrice(t.id, draft.pricing, draft.sizes) ?? undefined}
                        onChange={(v) => {
                          // Al tocar uno se fijan todos los que se ven: si no, el
                          // precio de respaldo del primer vaso desaparecería.
                          const next: Record<string, number> = {};
                          for (const s of builderSizes(draft.pricing, draft.sizes)) {
                            next[s.id] = builderSizePrice(s.id, draft.pricing, draft.sizes)!;
                          }
                          if (v === undefined) delete next[t.id];
                          else next[t.id] = v;
                          set("pricing", {
                            ...draft.pricing,
                            builder: { ...draft.pricing.builder, prices: next },
                          });
                        }}
                      />
                    ))}
                  </Row>
                </div>
              ) : null}
              <Row>
                <Money
                  label="Recargo por cada ingrediente de más"
                  value={draft.pricing.builder.perExtra}
                  onChange={(v) =>
                    set("pricing", {
                      ...draft.pricing,
                      builder: { ...draft.pricing.builder, perExtra: v },
                    })
                  }
                />
              </Row>
              <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
                Vacío = el blend no se arma en ese vaso.
                {rules.max > rules.included && draft.pricing.builder.perExtra > 0
                  ? ` Con los ${rules.max} ingredientes se suman ${money(
                      builderPrice(rules.max, draft.pricing, rules, 0),
                    )} al precio del vaso.`
                  : ""}{" "}
                Los adicionales se suman, cada uno con su precio. Se cobra desde el servidor con
                estos mismos números.
              </p>
            </Panel>

            <Panel
              title="Bases"
              meta={draft.builderBases.map((b) => b.name).join(" · ") || "Ninguna"}
              defaultOpen
            >
              <BuilderItemList
                items={draft.builderBases}
                onChange={(items) => setBuilderItems("builderBases", items)}
                addLabel="Añadir base"
                blankName="Base nueva"
                blankColor="#F0E6D6"
              />
              <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
                La primera es la que viene marcada, aquí y en la ficha de cada bebida. El color
                aclara la mezcla en la vista previa.
              </p>
            </Panel>

            <Panel
              title="Ingredientes"
              meta={`${draft.builderIngredients.length} · el cliente elige hasta ${rules.max}`}
              defaultOpen
            >
              <BuilderItemList
                items={draft.builderIngredients}
                onChange={(items, rename) => setBuilderItems("builderIngredients", items, rename)}
                addLabel="Añadir ingrediente"
                blankName="Ingrediente nuevo"
                blankColor="#FFB020"
              />
              <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
                Cada uno tiñe la vista previa con su color. Las calorías son opcionales: si ninguno
                las trae, la sección no las muestra. Si borras uno, los carritos abiertos que lo
                tenían no podrán pagar hasta rearmar el blend; es a propósito.
              </p>
            </Panel>
          </>
        ) : null}

        {tab === "precios" ? (
          <>
            <Note>
              Lo que se cobra aparte de la bebida. El precio de cada bebida está en «Menú».
            </Note>

            <Panel
              title="Adicionales"
              meta={`${draft.toppings.length} · se le echan a la bebida`}
              defaultOpen
            >
              <PriceList
                items={draft.toppings}
                onChange={(v) => set("toppings", v)}
                moveTo="extras"
                onMove={(i) =>
                  setDraft((d) => ({
                    ...d,
                    toppings: d.toppings.filter((_, j) => j !== i),
                    sides: [...d.sides, d.toppings[i]],
                  }))
                }
              />
              <AddButton
                label="Añadir adicional"
                onClick={() =>
                  set("toppings", [...draft.toppings, { name: "Adicional", price: 3000 }])
                }
              />
              <p className="max-w-prose text-[0.92rem] leading-relaxed text-ink/70">
                Lo que va <b>dentro</b> del vaso: proteína, chía, yogurt. Se eligen en la ficha de
                cada bebida y, si lo activas en «Arma tu blend», también al armar un blend. Si le
                cambias el nombre a uno, los carritos que ya lo tenían dejan de cobrarlo.
              </p>
            </Panel>

            <Panel
              title="Extras"
              meta={`${draft.sides.length} · van aparte de la bebida`}
              defaultOpen
            >
              <PriceList
                items={draft.sides}
                onChange={(v) => set("sides", v)}
                moveTo="adicionales"
                onMove={(i) =>
                  setDraft((d) => ({
                    ...d,
                    sides: d.sides.filter((_, j) => j !== i),
                    toppings: [...d.toppings, d.sides[i]],
                  }))
                }
              />
              <AddButton
                label="Añadir extra"
                onClick={() => set("sides", [...draft.sides, { name: "Extra", price: 3000 }])}
              />
              <p className="max-w-prose text-[0.92rem] leading-relaxed text-ink/70">
                Lo que se entrega <b>aparte</b>, como una botella de agua. Salen en su propia caja en
                la ficha y también en el carrito, y en el pedido van en su propia línea. Los
                descuentos no los rebajan.
              </p>
            </Panel>

            <Panel
              title="Tamaños"
              meta={draft.sizes.map((s) => s.label).join(" · ") || "Ninguno"}
              defaultOpen
            >
              {draft.sizes.map((s, i) => {
                const upd = (patch: Partial<typeof s>) =>
                  set(
                    "sizes",
                    draft.sizes.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                  );
                return (
                  <div
                    key={s.id}
                    className="grid gap-3 border-t-[1.5px] border-ink/10 pt-3 first:border-0 first:pt-0"
                  >
                    {/* Un tamaño no tiene precio: lo pone la categoría (o la
                        bebida). Aquí sólo cómo se llama y cuánto le cabe. */}
                    <Row>
                      <Text label="Nombre" value={s.label} onChange={(v) => upd({ label: v })} />
                      <Text
                        label="Volumen"
                        value={s.volume}
                        onChange={(v) => upd({ volume: v })}
                        hint="12 oz, 16 oz, 350 ml…"
                      />
                    </Row>
                    {draft.sizes.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          set(
                            "sizes",
                            draft.sizes.filter((_, j) => j !== i),
                          )
                        }
                        className="u-mono min-h-11 justify-self-start rounded-full border-[1.5px] border-ink/20 px-3.5 text-ink/60 transition-colors hover:border-mango-deep hover:text-mango-deep"
                      >
                        Eliminar tamaño
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <AddButton
                label="Añadir tamaño"
                onClick={() => {
                  // Nace sin precio en ninguna parte: no se vende hasta que una
                  // categoría (o una bebida) le ponga uno. Así nunca se cobra
                  // un precio que nadie decidió.
                  set("sizes", [
                    ...draft.sizes,
                    { id: `tam-${Date.now().toString(36)}`, label: "Tamaño nuevo", volume: "20 oz" },
                  ]);
                }}
              />
              <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
                Los vasos son los mismos para todo el menú y no tienen precio: lo que cuesta cada
                bebida en cada tamaño se pone en su categoría, dentro de «Menú», en «Categorías y precios» (o en la
                bebida, si tiene precio propio). Un tamaño sin precio en una categoría no se ofrece
                para esas bebidas. Ordénalos del más pequeño al más grande: el primero en que se vende
                cada bebida es el que viene marcado y el que se anuncia en el menú.
              </p>
            </Panel>

            <Panel
              title="Domicilio"
              meta={`${money(draft.pricing.delivery.fee)} · gratis desde ${money(draft.pricing.delivery.freeFrom)}`}
              defaultOpen
            >
              <Row>
                <Money
                  label="Costo del domicilio"
                  value={draft.pricing.delivery.fee}
                  onChange={(v) =>
                    set("pricing", {
                      ...draft.pricing,
                      delivery: { ...draft.pricing.delivery, fee: v },
                    })
                  }
                />
                <Money
                  label="Gratis a partir de"
                  value={draft.pricing.delivery.freeFrom}
                  onChange={(v) =>
                    set("pricing", {
                      ...draft.pricing,
                      delivery: { ...draft.pricing.delivery, freeFrom: Math.max(1, v) },
                    })
                  }
                />
              </Row>
            </Panel>
          </>
        ) : null}

        {tab === "textos" ? (
          <>
            <Note>
              Toca una sección para cambiar lo que dice. El título sale en negro y la palabra
              destacada, a color.
            </Note>
            {(Object.keys(draft.sections) as SectionKey[]).map((key) => {
              const s = draft.sections[key];
              const upd = (patch: Partial<typeof s>) =>
                set("sections", { ...draft.sections, [key]: { ...s, ...patch } });
              return (
                <Panel key={key} title={SECTION_LABEL[key]} meta={`${s.title} ${s.accent}`}>
                  <Text
                    label="Texto pequeño de arriba"
                    value={s.eyebrow}
                    onChange={(v) => upd({ eyebrow: v })}
                  />
                  <Row>
                    <Text label="Título" value={s.title} onChange={(v) => upd({ title: v })} />
                    <Text
                      label="Palabra destacada"
                      value={s.accent}
                      onChange={(v) => upd({ accent: v })}
                    />
                  </Row>
                  <Area label="Texto" value={s.body} onChange={(v) => upd({ body: v })} />
                  <Media
                    label="Imagen de la sección"
                    value={s.image}
                    onChange={(v) => upd({ image: v })}
                  />
                </Panel>
              );
            })}

            <Panel title="Cómo llega tu pedido" meta="Los tres pasos">
              {draft.processSteps.map((s, i) => (
                <div
                  key={i}
                  className="grid gap-3 border-t-[1.5px] border-ink/10 pt-3 first:border-0 first:pt-0"
                >
                  <Row>
                    <Text
                      label={`Paso ${i + 1}`}
                      value={s.title}
                      onChange={(v) =>
                        set(
                          "processSteps",
                          draft.processSteps.map((x, j) => (j === i ? { ...x, title: v } : x)),
                        )
                      }
                    />
                    <Color
                      label="Color"
                      value={s.color}
                      onChange={(v) =>
                        set(
                          "processSteps",
                          draft.processSteps.map((x, j) => (j === i ? { ...x, color: v } : x)),
                        )
                      }
                    />
                  </Row>
                  <Area
                    label="Texto"
                    value={s.body}
                    rows={2}
                    onChange={(v) =>
                      set(
                        "processSteps",
                        draft.processSteps.map((x, j) => (j === i ? { ...x, body: v } : x)),
                      )
                    }
                  />
                </div>
              ))}
            </Panel>

            <Panel title="Sellos" meta={`${draft.rewards.filled} de ${draft.rewards.stamps}`}>
              <Text
                label="Texto pequeño de arriba"
                value={draft.rewards.eyebrow}
                onChange={(v) => set("rewards", { ...draft.rewards, eyebrow: v })}
              />
              <Row>
                <Text
                  label="Título"
                  value={draft.rewards.title}
                  onChange={(v) => set("rewards", { ...draft.rewards, title: v })}
                />
                <Text
                  label="Palabra destacada"
                  value={draft.rewards.accent}
                  onChange={(v) => set("rewards", { ...draft.rewards, accent: v })}
                />
              </Row>
              <Area
                label="Texto"
                value={draft.rewards.body}
                rows={2}
                onChange={(v) => set("rewards", { ...draft.rewards, body: v })}
              />
              <Row>
                <Num
                  label="Sellos para el premio"
                  value={draft.rewards.stamps}
                  min={2}
                  onChange={(v) => set("rewards", { ...draft.rewards, stamps: Math.min(12, v) })}
                />
                <Num
                  label="Sellos de ejemplo"
                  value={draft.rewards.filled}
                  onChange={(v) =>
                    set("rewards", {
                      ...draft.rewards,
                      filled: Math.min(v, draft.rewards.stamps),
                    })
                  }
                />
              </Row>
            </Panel>

            <Panel title="Preguntas frecuentes" meta={`${draft.faqs.length} preguntas`}>
              {draft.faqs.map((f, i) => (
                <div
                  key={i}
                  className="grid gap-3 border-t-[1.5px] border-ink/10 pt-3 first:border-0 first:pt-0"
                >
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Text
                        label="Pregunta"
                        value={f.q}
                        onChange={(v) =>
                          set(
                            "faqs",
                            draft.faqs.map((x, j) => (j === i ? { ...x, q: v } : x)),
                          )
                        }
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        set(
                          "faqs",
                          draft.faqs.filter((_, j) => j !== i),
                        )
                      }
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink/20 text-ink/60 transition-colors hover:border-mango-deep hover:text-mango-deep"
                      aria-label="Quitar pregunta"
                    >
                      ×
                    </button>
                  </div>
                  <Area
                    label="Respuesta"
                    value={f.a}
                    rows={2}
                    onChange={(v) =>
                      set(
                        "faqs",
                        draft.faqs.map((x, j) => (j === i ? { ...x, a: v } : x)),
                      )
                    }
                  />
                </div>
              ))}
              <AddButton
                label="Añadir pregunta"
                onClick={() => set("faqs", [...draft.faqs, { q: "", a: "" }])}
              />
            </Panel>
          </>
        ) : null}

        {tab === "tiendas" ? (
          <>
            <Note>
              Toca una sede para cambiar su dirección, su horario o su teléfono.
            </Note>
            {draft.stores.map((s, i) => {
              const upd = (patch: Partial<typeof s>) =>
                set(
                  "stores",
                  draft.stores.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                );
              return (
                <Panel
                  key={s.id}
                  title={s.name}
                  meta={s.address}
                  onRemove={
                    draft.stores.length > 1
                      ? () =>
                          set(
                            "stores",
                            draft.stores.filter((_, j) => j !== i),
                          )
                      : undefined
                  }
                >
                  <Row>
                    <Text label="Nombre" value={s.name} onChange={(v) => upd({ name: v })} />
                    <Text
                      label="Zona"
                      value={s.area}
                      onChange={(v) => upd({ area: v })}
                      hint="Es la etiqueta del pin en el mapa"
                    />
                  </Row>
                  <Text label="Dirección" value={s.address} onChange={(v) => upd({ address: v })} />
                  <Row>
                    <Text label="Horario" value={s.hours} onChange={(v) => upd({ hours: v })} />
                    <Text label="Teléfono" value={s.phone} onChange={(v) => upd({ phone: v })} />
                  </Row>
                  <Row>
                    <Text
                      label="Latitud"
                      value={String(s.lat)}
                      onChange={(v) => upd({ lat: Number(v) || s.lat })}
                    />
                    <Text
                      label="Longitud"
                      value={String(s.lng)}
                      onChange={(v) => upd({ lng: Number(v) || s.lng })}
                    />
                  </Row>
                  <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
                    Sácalas de Google Maps: clic derecho sobre el punto y copia los dos números.
                  </p>
                  <StringList
                    label="Servicios"
                    values={s.services}
                    addLabel="Añadir servicio"
                    onChange={(v) => upd({ services: v })}
                  />
                </Panel>
              );
            })}
            <AddButton
              label="Añadir sede"
              onClick={() => set("stores", [...draft.stores, blankStore()])}
            />
          </>
        ) : null}

        {tab === "marca" ? (
          <>
            <Panel title="Datos de la marca" defaultOpen>
              <Row>
                <Text
                  label="Nombre"
                  value={draft.brand.name}
                  onChange={(v) => set("brand", { ...draft.brand, name: v })}
                />
                <Text
                  label="Ciudad"
                  value={draft.brand.city}
                  onChange={(v) => set("brand", { ...draft.brand, city: v })}
                />
              </Row>
              <Text
                label="Descripción corta"
                value={draft.brand.tagline}
                onChange={(v) => set("brand", { ...draft.brand, tagline: v })}
              />
              <Media
                label="Logo"
                value={draft.brand.logo || undefined}
                onChange={(v) => set("brand", { ...draft.brand, logo: v ?? "" })}
              />
              <Row cols={3}>
                <Text
                  label="Teléfono"
                  value={draft.brand.phone}
                  onChange={(v) => set("brand", { ...draft.brand, phone: v })}
                />
                <Text
                  label="Correo"
                  value={draft.brand.email}
                  onChange={(v) => set("brand", { ...draft.brand, email: v })}
                />
                <Text
                  label="Instagram"
                  value={draft.brand.instagram}
                  onChange={(v) => set("brand", { ...draft.brand, instagram: v })}
                />
              </Row>
              <Text
                label="Promesa de entrega"
                value={draft.brand.delivery}
                onChange={(v) => set("brand", { ...draft.brand, delivery: v })}
                hint="Aparece bajo el carrusel"
              />
            </Panel>

            <Panel
              title="Datos legales"
              meta={draft.legal.name && draft.legal.taxId ? draft.legal.name : "Faltan datos"}
              warn={!draft.legal.name || !draft.legal.taxId}
            >
              <p className="max-w-prose leading-relaxed text-ink/70">
                Salen en la política de privacidad y en los términos. La ley pide que cualquier
                cliente pueda ver quién responde por la tienda.
              </p>
              <Row>
                <Text
                  label="Nombre completo o razón social"
                  value={draft.legal.name}
                  onChange={(v) => set("legal", { ...draft.legal, name: v })}
                />
                <Text
                  label="NIT o cédula"
                  value={draft.legal.taxId}
                  onChange={(v) => set("legal", { ...draft.legal, taxId: v })}
                />
              </Row>
              <Row>
                <Text
                  label="Dirección"
                  value={draft.legal.address}
                  placeholder={draft.stores[0]?.address}
                  onChange={(v) => set("legal", { ...draft.legal, address: v })}
                  hint="Vacía, sale la de la primera tienda"
                />
                <Text
                  label="Correo para clientes"
                  value={draft.legal.email}
                  placeholder={draft.brand.email || "correo@ejemplo.com"}
                  onChange={(v) => set("legal", { ...draft.legal, email: v.trim() })}
                  hint="Vacío, sale el de Marca"
                />
              </Row>
            </Panel>

            <Panel title="Cinta superior" meta={`${draft.marquee.length} mensajes`} defaultOpen>
              <StringList
                label="Mensajes que giran arriba"
                values={draft.marquee}
                addLabel="Añadir mensaje"
                onChange={(v) => set("marquee", v)}
              />
            </Panel>

            {/* Lejos de «Publicar»: borra todo lo publicado y no se deshace. */}
            {canRestore && (customized || dirty) ? (
              <Panel title="Volver al contenido original">
                <p className="max-w-prose leading-relaxed text-ink/70">
                  Borra <b>todo</b> lo que se haya publicado (textos, precios, fotos y productos) y
                  deja la tienda como vino de fábrica. No se puede deshacer. Si sólo quieres quitar
                  lo que acabas de escribir, usa «Descartar» abajo.
                </p>
                <button
                  type="button"
                  onClick={restore}
                  disabled={pending}
                  className="btn btn-sm btn-paper justify-self-start text-mango-deep"
                >
                  Restaurar
                </button>
              </Panel>
            ) : null}
          </>
        ) : null}
      </div>
      </div>
      )}

      {/* Barra de guardado, siempre a la vista */}
      <div className="team-bar">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
          <p aria-live="polite" className="min-w-0 flex-1 font-medium text-ink/75">
            {error ? (
              <span className="text-mango-deep">{error}</span>
            ) : flash ? (
              <span className="text-matcha-deep">{flash}</span>
            ) : pending ? (
              <>
                <CupLoader /> Publicando…
              </>
            ) : dirty ? (
              "Cambios sin publicar"
            ) : customized ? (
              <span title={`${sizeKb(saved)} KB en la base`}>La tienda está al día</span>
            ) : (
              "Contenido original"
            )}
            {bad.length > 0 && !error && tab !== "dia" ? (
              <button
                type="button"
                onClick={() => onPart("dia")}
                className="block min-h-11 text-left text-mango-deep underline underline-offset-4 sm:ml-3 sm:inline"
              >
                {bad.length === 1 ? "Una oferta del día no baja" : `${bad.length} ofertas del día no bajan`} el
                precio. Revisar
              </button>
            ) : null}
          </p>

          <div className="flex items-center gap-2">
            {dirty ? (
              <button
                type="button"
                onClick={discard}
                className="btn btn-sm btn-paper"
              >
                Descartar
              </button>
            ) : null}
            <button
              type="button"
              onClick={save}
              disabled={!dirty || pending}
              className="btn btn-sm btn-mango disabled:cursor-not-allowed disabled:opacity-40"
            >
              Publicar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="max-w-[68ch] leading-snug text-ink/75">{children}</p>
  );
}

/** «Agotado» en la propia fila: es lo que más se toca en un día de trabajo. */
function SoldOut({
  name,
  value,
  onChange,
}: {
  name: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={value}
      aria-label={`Agotado: ${name}`}
      onClick={() => onChange(!value)}
      className={`min-h-11 rounded-full border-[1.5px] px-3.5 text-[0.92rem] font-medium transition-colors duration-100 ${
        value ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white text-ink/75 hover:border-ink"
      }`}
    >
      {value ? "Agotado" : "Hay"}
    </button>
  );
}

/** Lo que casi nunca se toca, guardado detrás de un botón. */
function More({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-3 border-t-[1.5px] border-ink/10 pt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 justify-self-start font-medium text-ink/75 underline underline-offset-4 hover:text-ink"
      >
        {open ? "Ocultar" : "Ver"} {label.charAt(0).toLowerCase() + label.slice(1)}
      </button>
      {open ? children : null}
    </div>
  );
}

/** Una lista de cosas con nombre y precio: los adicionales o los extras. */
function PriceList({
  items,
  onChange,
  moveTo,
  onMove,
}: {
  items: { name: string; price: number }[];
  onChange: (items: { name: string; price: number }[]) => void;
  /** Cómo se llama la otra lista, para pasar allá lo que quedó mal puesto. */
  moveTo: string;
  onMove: (index: number) => void;
}) {
  const edit = (i: number, patch: Partial<{ name: string; price: number }>) =>
    onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  if (items.length === 0) return <p className="text-ink/60">Todavía no hay ninguno.</p>;
  return items.map((t, i) => (
    <div key={i} className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1">
        <Text label="Nombre" value={t.name} onChange={(v) => edit(i, { name: v })} />
      </div>
      <div className="w-32 shrink-0">
        <Money label="Precio" value={t.price} onChange={(v) => edit(i, { price: v })} />
      </div>
      <button
        type="button"
        onClick={() => onChange(items.filter((_, j) => j !== i))}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink/20 text-ink/60 transition-colors hover:border-mango-deep hover:text-mango-deep sm:order-last"
        aria-label={`Quitar ${t.name}`}
      >
        ×
      </button>
      <button
        type="button"
        onClick={() => onMove(i)}
        aria-label={`Pasar ${t.name} a ${moveTo}`}
        className="min-h-11 rounded-full px-3 text-[0.88rem] text-ink/65 underline underline-offset-4 transition-colors hover:text-ink max-sm:-mt-1 max-sm:w-full max-sm:text-left"
      >
        Pasar a {moveTo}
      </button>
    </div>
  ));
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="u-mono mt-2 min-h-11 w-full rounded-2xl border-[1.5px] border-dashed border-ink/25 px-4 text-ink/60 transition-colors hover:border-ink hover:text-ink"
    >
      + {label}
    </button>
  );
}

/**
 * Bases o ingredientes de «Arma tu blend»: nombre, color y calorías, en orden.
 *
 * Antes era una lista de nombres y el color se asignaba por posición: borrar
 * el segundo dejaba a todos los siguientes con el color del vecino. Aquí cada
 * fila lleva lo suyo. El orden se cambia con flechas porque es el orden en que
 * se ven en la tienda, y la primera base es la que viene marcada.
 *
 * `rename` avisa de qué nombre cambió a cuál, para que quien guarde nombres
 * aparte (los marcados al abrir) pueda seguirlo.
 */
function BuilderItemList({
  items,
  onChange,
  addLabel,
  blankName,
  blankColor,
}: {
  items: BuilderItem[];
  onChange: (items: BuilderItem[], rename?: { from: string; to: string }) => void;
  addLabel: string;
  blankName: string;
  blankColor: string;
}) {
  const upd = (i: number, patch: Partial<BuilderItem>, rename?: { from: string; to: string }) =>
    onChange(
      items.map((x, j) => (j === i ? { ...x, ...patch } : x)),
      rename,
    );

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const copy = [...items];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy);
  };

  // Dos con el mismo nombre serían uno solo en la tienda y en el ticket.
  const repeated = new Set(
    items.map((x) => x.name.trim()).filter((n, k, all) => n && all.indexOf(n) !== k),
  );

  return (
    <div className="grid gap-2">
      {items.map((it, i) => (
        <div
          key={i}
          className="grid gap-2 rounded-2xl border-[1.5px] border-ink/10 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_5.5rem_auto] sm:items-end"
        >
          <Text
            label="Nombre"
            value={it.name}
            onChange={(v) => upd(i, { name: v }, { from: it.name, to: v })}
            hint={repeated.has(it.name.trim()) ? "Repetido: ponle otro nombre" : undefined}
          />
          <Color label="Color" value={it.color} onChange={(v) => upd(i, { color: v })} />
          <Num label="Kcal" value={it.kcal ?? 0} onChange={(v) => upd(i, { kcal: v })} />
          <div className="flex gap-1.5">
            <ListButton label="Subir" onClick={() => move(i, -1)} disabled={i === 0}>
              ↑
            </ListButton>
            <ListButton
              label="Bajar"
              onClick={() => move(i, 1)}
              disabled={i === items.length - 1}
            >
              ↓
            </ListButton>
            <ListButton
              label={`Quitar ${it.name || "elemento"}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              danger
            >
              ×
            </ListButton>
          </div>
        </div>
      ))}
      <AddButton
        label={addLabel}
        onClick={() => onChange([...items, blankBuilderItem(blankName, blankColor)])}
      />
    </div>
  );
}

function ListButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink/20 text-ink/60 transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        danger ? "hover:border-mango-deep hover:text-mango-deep" : "hover:border-ink hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Tamaño de la foto principal del carrusel, con una vista previa a escala
 * de cómo queda en la portada de un computador: el texto a la izquierda y
 * la foto a la derecha, sobre el fondo oscuro. En la portada el ancho es
 * `400px × tamaño` y nunca más que la columna; aquí, lo mismo a un cuarto
 * (la caja mide 320 px, un cuarto de una pantalla de 1280).
 */
function ArtSizer({
  art,
  tone,
  value,
  onChange,
}: {
  art: string;
  tone: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const width = `min(100%, ${100 * (value / 100)}px)`;
  return (
    <div className="grid gap-3">
      <Range
        label="Tamaño de la foto principal"
        value={value}
        onChange={onChange}
        min={ART_SCALE.min}
        max={ART_SCALE.max}
        step={5}
        hint="Si la foto trae mucho borde vacío, súbelo; si tapa el texto, bájalo."
      />
      <div
        className="relative grid w-full max-w-[320px] grid-cols-2 items-center gap-3 overflow-hidden rounded-2xl border-[1.5px] border-ink bg-ink p-4"
        aria-hidden="true"
      >
        <div
          className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-40 blur-2xl"
          style={{ background: tone }}
        />
        <div className="relative grid gap-1.5">
          <span className="h-1.5 w-10 rounded-full" style={{ background: tone }} />
          <span className="h-3 w-24 rounded-full bg-paper/80" />
          <span className="h-3 w-20 rounded-full" style={{ background: tone }} />
          <span className="mt-1 h-1.5 w-28 rounded-full bg-paper/30" />
          <span className="h-1.5 w-24 rounded-full bg-paper/30" />
          <span className="mt-2 h-4 w-14 rounded-full bg-mango" />
        </div>
        <div className="relative flex min-h-28 items-center justify-end">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={mediaUrl(art, { width: 400 })}
            alt=""
            className="h-auto rounded-lg object-contain drop-shadow-[0_8px_12px_rgba(0,0,0,0.45)] transition-[width] duration-150"
            style={{ width }}
          />
        </div>
      </div>
      {value !== ART_SCALE.default ? (
        <button
          type="button"
          onClick={() => onChange(ART_SCALE.default)}
          className="u-mono justify-self-start text-ink/60 underline-offset-4 hover:text-ink hover:underline"
        >
          Volver al tamaño normal
        </button>
      ) : null}
    </div>
  );
}

/**
 * Zoom de la foto de un producto, con la carta del menú en miniatura. Es el
 * mismo `VesselArt` que pinta el menú, «Del día», la ficha y el quiosco, así
 * que lo que se ve aquí es lo que sale allá: la caja no cambia, la foto se
 * acerca o se aleja dentro de ella.
 */
function PhotoSizer({
  product,
  onChange,
}: {
  product: Product;
  onChange: (v: number) => void;
}) {
  const value = photoScaleOf(product);
  return (
    <div className="grid gap-3">
      <Range
        label="Tamaño de la foto en la carta"
        value={value}
        onChange={onChange}
        min={PHOTO_SCALE.min}
        max={PHOTO_SCALE.max}
        step={5}
        hint="Si la foto trae mucho borde vacío, súbelo. Si se corta el vaso o el popote, bájalo."
      />
      <div className="card-ink pointer-events-none w-full max-w-[220px] p-4" aria-hidden="true">
        <div className="mx-auto w-[72%]">
          <VesselArt
            uid={`editor-${product.id}`}
            vessel={product.vessel}
            color={product.color}
            ingredients={product.ingredients}
            media={product.media}
            mediaScale={value}
            className="h-auto w-full"
          />
        </div>
        <p className="u-display mt-2 text-xl leading-none">{product.name}</p>
      </div>
      {value !== PHOTO_SCALE.default ? (
        <button
          type="button"
          onClick={() => onChange(PHOTO_SCALE.default)}
          className="u-mono justify-self-start text-ink/60 underline-offset-4 hover:text-ink hover:underline"
        >
          Volver al tamaño normal
        </button>
      ) : null}
    </div>
  );
}

/**
 * Los precios de una bebida en el editor.
 *
 * Lo normal es que mande su categoría: aquí sólo se ve el resumen. Con
 * «Precio propio» la bebida se sale de la regla y se le ponen precios a
 * mano. Si la categoría todavía no tiene precios, la bebida usa los suyos
 * (como antes de que existieran los de categoría) y se pueden editar igual.
 */
function ProductPrices({
  product,
  category,
  site,
  onChange,
  onEditCategory,
}: {
  product: SiteContent["products"][number];
  category: SiteContent["categories"][number];
  site: SiteContent;
  onChange: (patch: Partial<SiteContent["products"][number]>) => void;
  onEditCategory: () => void;
}) {
  const { sizes } = site;
  const catHasPrices = !!category.prices && Object.keys(category.prices).length > 0;
  const own = !!product.ownPrices || !catHasPrices;

  if (sizes.length === 0) {
    return (
      <p className="u-mono normal-case tracking-[0.01em] text-ink/60">
        No hay tamaños. Créalos en «Adicionales, extras y domicilio».
      </p>
    );
  }

  return (
    <div className="grid gap-2.5">
      {catHasPrices ? (
        <Toggle
          label="Precio propio, sólo para esta bebida"
          value={!!product.ownPrices}
          onChange={(v) =>
            onChange({
              ownPrices: v || undefined,
              // Al activarlo se parte de lo que cuesta ahora (lo de la categoría),
              // para ajustar sólo lo distinto. Los precios viejos de la bebida no.
              prices: v
                ? Object.fromEntries(
                    sizes
                      .map((s) => [s.id, sizePrice(product, s.id, site)] as const)
                      .filter((e): e is readonly [string, number] => typeof e[1] === "number"),
                  )
                : product.prices,
            })
          }
          hint={
            product.ownPrices
              ? "No sigue el precio de la categoría"
              : `Cuesta lo mismo que todas las de «${category.name}»`
          }
        />
      ) : null}

      {own ? (
        <div>
          <span className="u-mono mb-1.5 block text-ink/60">
            {catHasPrices ? "Precios de esta bebida" : "Precio por tamaño"}
          </span>
          <Row cols={sizes.length > 2 ? 3 : 2}>
            {sizes.map((t) => (
              <MaybeMoney
                key={t.id}
                label={`${t.label} · ${t.volume}`}
                value={product.prices?.[t.id]}
                onChange={(v) => {
                  const next = { ...(product.prices ?? {}) };
                  if (v === undefined) delete next[t.id];
                  else next[t.id] = v;
                  onChange({ prices: next });
                }}
              />
            ))}
          </Row>
          <p className="u-mono mt-1.5 normal-case tracking-[0.01em] text-ink/60">
            {catHasPrices
              ? "Vacío = esta bebida no se vende en ese tamaño."
              : `«${category.name}» no tiene precios todavía. Ponlos en la categoría y todas sus bebidas los usarán.`}
          </p>
        </div>
      ) : (
        // Resumen de lo que cobra, tal como lo verá el cliente.
        <div className="flex flex-wrap gap-1.5">
          {sizes.map((t) => {
            const v = sizePrice(product, t.id, site);
            return (
              <span
                key={t.id}
                className={`u-mono rounded-full border-[1.5px] px-3 py-1.5 ${
                  v === null ? "border-ink/10 text-ink/30 line-through" : "border-ink/20 text-ink/70"
                }`}
              >
                {t.volume} · {v === null ? "no se vende" : money(v)}
              </span>
            );
          })}
          <button
            type="button"
            onClick={onEditCategory}
            className="min-h-9 px-1 text-[0.92rem] font-medium text-ink/75 underline underline-offset-4 hover:text-ink"
          >
            Cambiarlo en toda la categoría
          </button>
        </div>
      )}
    </div>
  );
}
