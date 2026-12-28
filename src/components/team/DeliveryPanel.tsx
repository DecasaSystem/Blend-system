"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Logo from "../Logo";
import { useSite } from "../SiteProvider";
import { chime, reloadIfStale, useNow } from "./useOrders";
import { describe, money } from "@/lib/cart";
import { alertsOf, elapsedMinutes, formatClock, type Order } from "@/lib/orders";
import {
  completeDelivery,
  myDeliveries,
  releaseDelivery,
  startDelivery,
  takeDelivery,
  type DeliveryBoard,
} from "@/actions/delivery";
import { signOut } from "@/actions/auth";
import { courierUnread } from "@/actions/chat";
import DeliveryChat from "./DeliveryChat";
import { useCourierTracking, type TrackingState } from "./useCourierTracking";
import PushToggle from "../PushToggle";
import type { SessionUser } from "@/lib/session";
import type { Size } from "@/lib/content";

/**
 * La pantalla del repartidor.
 *
 * Es para el celular, con una mano y en la calle: pocas cosas grandes.
 * Tres listas —lo mío, lo disponible, lo entregado hoy— y en cada tarjeta lo
 * que hace falta para entregar: nombre, dirección (con botón al mapa),
 * teléfono (con botón de llamar), qué lleva y si está pagado.
 *
 * Los domicilios se pagan en línea siempre, así que lo normal es que todo
 * diga «Pagado». Si alguno no lo está —un pedido viejo, o la pasarela caída—
 * se avisa en naranja para que cobre al entregar.
 *
 * Se refresca sola cada pocos segundos; cuando aparece un pedido nuevo para
 * mí, suena.
 *
 * Mientras tenga algo «en camino», el celular manda su posición para que el
 * cliente vea venir la moto (ver `useCourierTracking`). Se enciende y se
 * apaga solo con el estado de los pedidos; aquí sólo se enseña cómo va.
 */

const REFRESH_MS = 5000;

export default function DeliveryPanel({
  user,
  initial,
}: {
  user: SessionUser;
  initial: DeliveryBoard;
}) {
  const { stores, sizes, brand } = useSite();
  const [board, setBoard] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(10000);
  const known = useRef(new Set(initial.mine.map((o) => o.id)));
  const inFlight = useRef(false);
  /** Mensajes del cliente sin leer, por pedido. */
  const [unread, setUnread] = useState<Record<string, number>>({});
  const unreadSeen = useRef(0);
  /** El pedido cuyo chat está abierto. */
  const [chatOrder, setChatOrder] = useState<Order | null>(null);

  // Desde un aviso push: abrir el chat de ese pedido.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("chat");
    if (!want) return;
    const o = initial.mine.find((x) => x.id === want);
    if (o) setChatOrder(o);
    window.history.replaceState(null, "", "/equipo/reparto");
    // Sólo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const [next, un] = await Promise.all([myDeliveries(), courierUnread().catch(() => ({}))]);
      // Suena si me asignaron algo que no tenía, o si un cliente me escribió.
      const total = Object.values(un).reduce((n, v) => n + v, 0);
      if (next.mine.some((o) => !known.current.has(o.id)) || total > unreadSeen.current) chime();
      unreadSeen.current = total;
      known.current = new Set(next.mine.map((o) => o.id));
      setBoard(next);
      setUnread(un);
      setOffline(false);
    } catch (e) {
      if (reloadIfStale(e)) return;
      setOffline(true);
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const t = setInterval(refresh, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const run = async (id: string, fn: () => Promise<{ ok: true } | { error: string }>) => {
    setBusy(id);
    setError(null);
    try {
      const res = await fn();
      if ("error" in res) setError(res.error);
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const saliendo = board.mine.filter((o) => !o.outAt);
  const enCamino = board.mine.filter((o) => o.outAt);
  const tracking = useCourierTracking(enCamino.length > 0);

  return (
    <main className="team min-h-svh bg-paper-2 pb-16">
      <header className="sticky top-0 z-40 border-b-[1.5px] border-ink bg-paper">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Logo size={30} />
          <div className="min-w-0">
            <p className="u-display text-xl leading-none">Reparto</p>
            <p className="u-mono truncate text-ink/60">{user.name}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {user.role === "admin" ? (
              <Link
                href="/equipo"
                className="u-mono min-h-11 rounded-full border-[1.5px] border-ink/25 px-3.5 leading-[2.75rem] text-ink/60"
              >
                Tablero
              </Link>
            ) : null}
            <form action={signOut}>
              <button
                type="submit"
                className="u-mono min-h-11 rounded-full border-[1.5px] border-ink/25 px-3.5 text-ink/60"
              >
                Salir
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-5">
        <p className="mb-5 text-[1.1rem] leading-snug text-ink/75">
          {enCamino.length > 0
            ? `Llevas ${enCamino.length === 1 ? "un pedido" : `${enCamino.length} pedidos`}. Toca «Entregado» cuando lo tenga el cliente.`
            : saliendo.some((o) => o.status === "listo")
              ? "Tienes un pedido listo. Recógelo en la barra y toca «Salí con el pedido»."
              : saliendo.length > 0
                ? "La barra está preparando tu pedido. Te avisamos aquí cuando esté listo."
                : board.available.length > 0
                  ? "Hay domicilios sin repartidor. Toca «Tomar» en el que vayas a llevar."
                  : "No hay domicilios por ahora. Esta pantalla se actualiza sola."}
        </p>
        <div className="-mt-1 mb-6 empty:hidden">
          <PushToggle compact what="cuando te asignen un domicilio o un cliente te escriba" />
        </div>
        {offline ? (
          <p className="u-mono mb-4 rounded-2xl border-[1.5px] border-mango-deep bg-mango/10 px-4 py-3 text-mango-deep">
            Sin conexión. Se vuelve a intentar solo.
          </p>
        ) : null}
        {error ? (
          <p className="u-mono mb-4 text-mango-deep" role="alert">
            {error}
          </p>
        ) : null}

        {enCamino.length > 0 ? <TrackingStrip state={tracking} now={now} /> : null}

        <Section
          title="En camino"
          count={enCamino.length}
          tone="#8FD14F"
          empty="Nada en la calle ahora."
        >
          {enCamino.map((o) => (
            <DeliveryCard
              key={o.id}
              order={o}
              now={now}
              store={stores.find((s) => s.id === o.storeId)?.name}
              sizes={sizes}
              city={brand.city}
              busy={busy === o.id}
              actions={[
                {
                  label: "Entregado",
                  primary: true,
                  onClick: () => run(o.id, () => completeDelivery(o.id)),
                },
              ]}
              unread={unread[o.id] ?? 0}
              onChat={() => setChatOrder(o)}
            />
          ))}
        </Section>

        <Section
          title="Mis entregas"
          count={saliendo.length}
          tone="#FF6A1A"
          empty="No tienes domicilios asignados. Abajo están los que nadie ha tomado."
        >
          {saliendo.map((o) => (
            <DeliveryCard
              key={o.id}
              order={o}
              now={now}
              store={stores.find((s) => s.id === o.storeId)?.name}
              sizes={sizes}
              city={brand.city}
              busy={busy === o.id}
              actions={
                o.status === "listo"
                  ? [
                      {
                        label: "Salí con el pedido",
                        primary: true,
                        onClick: () => run(o.id, () => startDelivery(o.id)),
                      },
                      { label: "No puedo", onClick: () => run(o.id, () => releaseDelivery(o.id)) },
                    ]
                  : [{ label: "No puedo", onClick: () => run(o.id, () => releaseDelivery(o.id)) }]
              }
              waiting={o.status !== "listo" ? "La barra todavía lo está preparando" : undefined}
              unread={unread[o.id] ?? 0}
              onChat={() => setChatOrder(o)}
            />
          ))}
        </Section>

        <Section
          title="Disponibles"
          count={board.available.length}
          tone="#7B3FF2"
          empty="No hay domicilios listos sin repartidor."
        >
          {board.available.map((o) => (
            <DeliveryCard
              key={o.id}
              order={o}
              now={now}
              store={stores.find((s) => s.id === o.storeId)?.name}
              sizes={sizes}
              city={brand.city}
              busy={busy === o.id}
              compact
              actions={[
                { label: "Tomar", primary: true, onClick: () => run(o.id, () => takeDelivery(o.id)) },
              ]}
            />
          ))}
        </Section>

        {chatOrder ? <DeliveryChat order={chatOrder} onClose={() => setChatOrder(null)} /> : null}

        <section className="mt-8 border-t-[1.5px] border-ink/15 pt-6">
          <div className="flex items-baseline gap-3">
            <h2 className="u-display text-2xl">Entregados hoy</h2>
            <span className="u-mono text-ink/60">{board.doneToday.length}</span>
          </div>
          {board.doneToday.length === 0 ? (
            <p className="u-mono mt-3 normal-case tracking-[0.01em] text-ink/60">
              Todavía ninguno.
            </p>
          ) : (
            <ul className="mt-3 grid gap-1.5">
              {board.doneToday.map((o) => (
                <li
                  key={o.id}
                  className="u-mono flex items-center justify-between gap-3 rounded-xl border-[1.5px] border-ink/10 bg-white px-3.5 py-2.5 normal-case tracking-[0.01em] text-ink/60"
                >
                  <span className="truncate">
                    <b>{o.id}</b> {o.customer.name}
                  </span>
                  <span className="shrink-0">{formatClock(o.statusAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Cómo va el envío de la ubicación al cliente. Verde cuando manda; naranja
 * si falta el permiso o el GPS, con lo que hay que hacer, porque el
 * repartidor no puede adivinar por qué el cliente no lo ve.
 */
function TrackingStrip({ state, now }: { state: TrackingState; now: number }) {
  const ok = state.kind === "enviando";
  const text =
    state.kind === "enviando"
      ? `El cliente te ve en el mapa. Última posición hace ${Math.max(0, Math.round((now - state.at) / 1000))} s`
      : state.kind === "buscando"
        ? "Buscando tu ubicación para que el cliente te vea venir…"
        : state.kind === "sin-permiso"
          ? "Sin permiso de ubicación: el cliente no te ve. Actívalo en los ajustes del navegador para este sitio."
          : state.kind === "sin-gps"
            ? "Este aparato no da la ubicación: el cliente no te verá venir."
            : state.kind === "error"
              ? state.message
              : "";
  if (!text) return null;
  return (
    <p
      className={`u-mono mb-4 flex items-start gap-2 rounded-2xl border-[1.5px] px-4 py-3 normal-case tracking-[0.01em] ${
        ok
          ? "border-matcha-deep/40 bg-matcha/20 text-matcha-deep"
          : "border-mango-deep bg-mango/10 text-mango-deep"
      }`}
      role="status"
    >
      <span aria-hidden="true">{ok ? "📡" : "!"}</span>
      <span>
        {text}
        {ok ? (
          <span className="mt-1 block text-ink/60">Deja esta pantalla abierta hasta entregar.</span>
        ) : null}
      </span>
    </p>
  );
}

function Section({
  title,
  count,
  tone,
  empty,
  children,
}: {
  title: string;
  count: number;
  tone: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6 first:mt-0">
      <div className="flex items-center gap-2.5">
        <span className="h-3 w-3 rounded-full" style={{ background: tone }} aria-hidden="true" />
        <h2 className="u-display text-2xl">{title}</h2>
        <span className="u-mono text-ink/60">{count}</span>
      </div>
      {count === 0 ? (
        <p className="u-mono mt-3 rounded-2xl border-[1.5px] border-dashed border-ink/15 px-4 py-5 text-center normal-case tracking-[0.01em] text-ink/60">
          {empty}
        </p>
      ) : (
        <div className="mt-3 grid gap-3">{children}</div>
      )}
    </section>
  );
}

function DeliveryCard({
  order,
  now,
  store,
  sizes,
  city,
  busy,
  actions,
  compact,
  waiting,
  unread,
  onChat,
}: {
  order: Order;
  now: number;
  store?: string;
  sizes: Size[];
  city: string;
  busy: boolean;
  actions: { label: string; primary?: boolean; onClick: () => void }[];
  /** En «disponibles» se enseña menos: aún no es suyo. */
  compact?: boolean;
  waiting?: string;
  /** Mensajes del cliente sin leer, y cómo abrir el chat. */
  unread?: number;
  onChat?: () => void;
}) {
  const address = order.customer.address ?? "";
  const phone = order.customer.phone.replace(/\s/g, "");
  const alerts = alertsOf(order);
  const mins = elapsedMinutes(order.outAt ?? order.statusAt, now);
  const pagado = order.payment !== "pendiente";
  // Dirección + ciudad: Google Maps la resuelve mejor con la ciudad puesta.
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${address}, ${city}`)}`;

  return (
    <article className="rounded-[22px] border-[1.5px] border-ink/15 bg-white p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="u-mono text-base tracking-[0.08em]">{order.id}</p>
          <p className="u-mono mt-0.5 text-ink/60">
            {formatClock(order.createdAt)}
            {store ? ` · sale de ${store}` : ""}
          </p>
        </div>
        <span
          className={`u-mono shrink-0 rounded-full border-[1.5px] px-3 py-1 ${
            pagado
              ? "border-matcha-deep/40 bg-matcha/20 text-matcha-deep"
              : "border-mango-deep bg-mango/10 text-mango-deep"
          }`}
        >
          {pagado ? "Pagado" : `Cobrar ${money(order.total)}`}
        </span>
      </header>

      <p className="mt-3 text-xl font-semibold leading-tight">{order.customer.name}</p>
      <p className="mt-1 text-lg leading-snug text-ink/80">{address}</p>

      {alerts.length > 0 ? (
        <ul className="mt-2 grid gap-1.5">
          {alerts.map((a, i) => (
            <li
              key={i}
              className="u-mono rounded-xl border-[1.5px] border-mango-deep bg-mango/10 px-3 py-2 normal-case tracking-[0.01em] text-mango-deep"
            >
              ! {a}
            </li>
          ))}
        </ul>
      ) : order.customer.notes ? (
        <p className="u-mono mt-2 normal-case tracking-[0.01em] text-ink/65">
          {order.customer.notes}
        </p>
      ) : null}

      {!compact ? (
        <>
          <div className={`mt-3 grid gap-2 ${onChat ? "grid-cols-3" : "grid-cols-2"}`}>
            <a
              href={maps}
              target="_blank"
              rel="noopener"
              className="u-mono grid min-h-12 place-items-center rounded-full border-[1.5px] border-ink bg-paper text-ink"
            >
              📍 Mapa
            </a>
            <a
              href={`tel:${phone}`}
              className="u-mono grid min-h-12 place-items-center rounded-full border-[1.5px] border-ink bg-paper text-ink"
            >
              📞 Llamar
            </a>
            {onChat ? (
              <button
                type="button"
                onClick={onChat}
                className={`u-mono relative grid min-h-12 place-items-center rounded-full border-[1.5px] border-ink ${
                  unread ? "bg-mango text-white" : "bg-paper text-ink"
                }`}
              >
                💬 Chat
                {unread ? (
                  <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full border-[1.5px] border-white bg-ink px-1.5 text-[0.6rem] text-paper">
                    {unread}
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>

          <ul className="mt-3 grid gap-1 border-t-[1.5px] border-ink/10 pt-3">
            {order.lines.map((l) => {
              const detail = describe(l, sizes);
              return (
                <li key={l.key} className="text-[0.95rem] leading-snug">
                  <span className="font-medium">
                    {l.qty}× {l.name}
                  </span>
                  {detail ? <span className="text-ink/60"> · {detail}</span> : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="u-mono mt-2 text-ink/60">
          {order.lines.reduce((n, l) => n + l.qty, 0)} bebidas · {money(order.total)}
        </p>
      )}

      {waiting ? <p className="u-mono mt-3 text-ink/60">{waiting}</p> : null}
      {order.outAt ? (
        <p className="u-mono mt-3 text-ink/60">
          Saliste hace {mins < 1 ? "un momento" : `${mins} min`}
        </p>
      ) : null}

      <div className="mt-3 flex gap-2">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            disabled={busy}
            onClick={a.onClick}
            className={
              a.primary
                ? "btn btn-mango min-w-0 flex-1 py-4 text-base disabled:opacity-50"
                : "u-mono min-h-12 shrink-0 rounded-full border-[1.5px] border-ink/20 px-4 text-ink/60 disabled:opacity-50"
            }
          >
            {a.label}
          </button>
        ))}
      </div>
    </article>
  );
}
