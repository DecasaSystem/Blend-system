"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Logo from "../Logo";
import Icon, { type IconName } from "./icons";
import { signOut } from "@/actions/auth";
import type { SessionUser } from "@/lib/session";
import { ROLE_LABEL } from "@/lib/orders";

export type TeamView =
  | "pedidos"
  | "chat"
  | "mensajes"
  | "contenido"
  | "descuentos"
  | "quiosco"
  | "metricas"
  | "cuentas"
  | "ayuda";

type Item = { id: TeamView; label: string; adminOnly?: boolean };

/** Agrupadas por para qué sirven, no por orden de llegada. */
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Atender",
    items: [
      { id: "pedidos", label: "Pedidos" },
      { id: "chat", label: "Chat" },
      { id: "mensajes", label: "Mensajes" },
    ],
  },
  {
    title: "La tienda",
    items: [
      { id: "contenido", label: "Contenido" },
      { id: "descuentos", label: "Descuentos" },
      { id: "quiosco", label: "Quiosco" },
    ],
  },
  {
    title: "El negocio",
    items: [
      { id: "metricas", label: "Métricas" },
      // Las cuentas sólo las gestiona un administrador; a la barra ni se le enseña.
      { id: "cuentas", label: "Cuentas", adminOnly: true },
      { id: "ayuda", label: "Ayuda" },
    ],
  },
];

const VIEWS = GROUPS.flatMap((g) => g.items);

/** Las cuatro que van a la vista en el teléfono; el resto, en «Más». */
const ON_PHONE: TeamView[] = ["pedidos", "chat", "contenido", "descuentos"];

/** La parte que pide la dirección (`/equipo?ver=chat`), si existe y le toca. */
export function viewFrom(param: string | null, role: SessionUser["role"]): TeamView {
  const found = VIEWS.find((v) => v.id === param);
  return found && (!found.adminOnly || role === "admin") ? found.id : "pedidos";
}

export type NavMark = { n: number; urgent?: boolean; title: string } | undefined;

/**
 * La navegación del equipo. En PC, una columna de tinta a la izquierda (en una
 * tablet, sólo los iconos con su nombre debajo); en el teléfono, una barra
 * abajo, donde llega el pulgar.
 */
export default function TeamNav({
  user,
  view,
  onView,
  marks,
}: {
  user: SessionUser;
  view: TeamView;
  onView: (v: TeamView) => void;
  marks: Partial<Record<TeamView, NavMark>>;
}) {
  const [more, setMore] = useState(false);
  const allowed = (i: Item) => !i.adminOnly || user.role === "admin";
  const hidden = VIEWS.filter((i) => allowed(i) && !ON_PHONE.includes(i.id));
  const hiddenMark = hidden.some((i) => marks[i.id]?.urgent);

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [more]);

  const go = (id: TeamView) => {
    setMore(false);
    onView(id);
  };

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[var(--team-side)] flex-col overflow-y-auto bg-ink py-4 text-paper [scrollbar-width:none] lg:flex">
        <Link
          href="/"
          className="flex min-h-11 flex-col items-center gap-1 px-3 text-paper xl:flex-row xl:gap-2.5 xl:px-5"
          aria-label="BLEND, ver la tienda"
        >
          <Logo size={30} />
          <span className="u-display hidden text-2xl xl:inline">BLEND</span>
        </Link>

        <div role="tablist" aria-orientation="vertical" className="mt-4 grid gap-4 px-2 xl:px-3">
          {GROUPS.map((g) => (
            <div key={g.title} role="presentation" className="grid gap-0.5">
              <p className="hidden px-3 pb-1 text-[0.8rem] text-paper/60 xl:block">{g.title}</p>
              {g.items.filter(allowed).map((i) => (
                <button
                  key={i.id}
                  type="button"
                  role="tab"
                  aria-selected={view === i.id}
                  onClick={() => go(i.id)}
                  className={`team-tab relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.7rem] font-medium xl:min-h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[0.98rem] ${
                    view === i.id ? "bg-paper text-ink" : "text-paper/80 hover:bg-paper/10"
                  }`}
                >
                  <Icon name={i.id} />
                  {i.label}
                  <Mark mark={marks[i.id]} className="absolute right-1.5 top-1 xl:static xl:ml-auto" />
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="mt-auto grid gap-1 px-2 pt-6 xl:px-3">
          <p className="hidden truncate px-3 text-[0.9rem] font-medium xl:block" title={user.email}>
            {user.name}
            <span className="block text-[0.8rem] font-normal text-paper/60">
              {ROLE_LABEL[user.role]}
            </span>
          </p>
          <Link href="/" className={sideLink}>
            <Icon name="tienda" size={18} />
            <span className="xl:hidden">Tienda</span>
            <span className="hidden xl:inline">Ver la tienda</span>
          </Link>
          <form action={signOut}>
            <button type="submit" className={`${sideLink} w-full`}>
              <Icon name="salir" size={18} />
              Salir
            </button>
          </form>
        </div>
      </aside>

      {/* ---------------- Teléfono ---------------- */}
      {more ? (
        <div className="fixed inset-0 z-[55] lg:hidden">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setMore(false)}
            className="fade-in absolute inset-0 bg-ink/50"
          />
          <div
            id="team-more"
            className="sheet-in absolute inset-x-0 bottom-[var(--team-nav)] rounded-t-[26px] border-t-[1.5px] border-ink bg-paper p-4"
          >
            <ul className="grid gap-1">
              {hidden.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => go(i.id)}
                    aria-current={view === i.id ? "page" : undefined}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-lg font-medium ${
                      view === i.id ? "bg-ink text-paper" : "active:bg-ink/8"
                    }`}
                  >
                    <Icon name={i.id} />
                    {i.label}
                    <Mark mark={marks[i.id]} className="ml-auto" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex gap-2 border-t-[1.5px] border-ink/12 pt-3">
              <Link href="/" className="btn btn-sm btn-paper flex-1">
                Ver la tienda
              </Link>
              <form action={signOut} className="flex-1">
                <button type="submit" className="btn btn-sm btn-paper w-full">
                  Salir
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      <nav
        aria-label="Partes del equipo"
        className="fixed inset-x-0 bottom-0 z-[56] grid h-[var(--team-nav)] grid-cols-5 border-t-[1.5px] border-ink bg-ink px-1 pb-[env(safe-area-inset-bottom)] text-paper lg:hidden"
      >
        {ON_PHONE.map((id) => {
          const i = VIEWS.find((v) => v.id === id)!;
          return (
            <PhoneTab
              key={id}
              icon={id}
              label={i.label}
              on={!more && view === id}
              mark={marks[id]}
              onClick={() => go(id)}
            />
          );
        })}
        <PhoneTab
          icon="mas"
          label="Más"
          on={more || !ON_PHONE.includes(view)}
          expanded={more}
          mark={hiddenMark ? { n: 0, urgent: true, title: "Hay algo por atender" } : undefined}
          onClick={() => setMore((v) => !v)}
        />
      </nav>
    </>
  );
}

const sideLink =
  "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.7rem] text-paper/75 transition-colors duration-100 hover:bg-paper/10 hover:text-paper xl:min-h-10 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[0.92rem]";

function PhoneTab({
  icon,
  label,
  on,
  mark,
  expanded,
  onClick,
}: {
  icon: IconName;
  label: string;
  on: boolean;
  mark?: NavMark;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={on ? "page" : undefined}
      aria-expanded={expanded}
      className={`team-tab relative my-1 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.68rem] font-medium ${
        on ? "bg-paper text-ink" : "text-paper/75"
      }`}
    >
      <Icon name={icon} size={21} />
      {label}
      <Mark mark={mark} className="absolute right-[18%] top-0.5" />
    </button>
  );
}

/** El número de cosas por atender. Naranja sólo si hay que hacer algo. */
function Mark({ mark, className = "" }: { mark: NavMark; className?: string }) {
  if (!mark) return null;
  return (
    <span
      // Con otra cifra es otro elemento: vuelve a saltar y se nota.
      key={mark.n}
      title={mark.title}
      className={`ink-drop grid place-items-center rounded-full text-[0.72rem] font-semibold leading-none ${
        mark.n > 0 ? "h-5 min-w-5 px-1.5" : "h-2.5 w-2.5"
      } ${mark.urgent ? "bg-mango text-ink" : "bg-ube text-white"} ${className}`}
    >
      {mark.n > 0 ? mark.n : null}
    </span>
  );
}
