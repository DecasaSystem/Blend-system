"use client";

import { memo } from "react";
import { describe, money } from "@/lib/cart";
import {
  alertsOf,
  elapsedMinutes,
  formatClock,
  LATE_AFTER,
  nextStatus,
  paidAtTerminal,
  prevStatus,
  STATUS_ACTION,
  STATUS_COLOR,
  STATUS_LABEL,
  type BoardStatus,
  type Order,
} from "@/lib/orders";
import { useSite } from "../SiteProvider";
import type { Courier } from "@/actions/delivery";

/**
 * Corto a propósito: en la ficha compite con el total. `tarjeta` es lo que
 * confirma Bold, y por ahí entra también PSE o Nequi: se dice «en línea».
 */
const PAYMENT_LABEL: Record<Order["payment"], string> = {
  tarjeta: "Pagado en línea",
  efectivo: "Efectivo",
  pendiente: "Sin pagar",
};

const METHOD_LABEL: Record<NonNullable<Order["paymentMethod"]>, string> = {
  tarjeta: "tarjeta",
  efectivo: "efectivo",
  transferencia: "transferencia",
};

function OrderCard({
  order,
  now,
  fresh,
  onMove,
  couriers = [],
  onAssign,
}: {
  order: Order;
  now: number;
  /** Recién llegado: se resalta unos segundos. */
  fresh?: boolean;
  onMove: (id: string, status: BoardStatus) => void;
  /** Los repartidores, para asignar un domicilio. Vacío si no hay ninguno. */
  couriers?: Courier[];
  onAssign?: (id: string, courierId: string | null) => void;
}) {
  const { stores, sizes } = useSite();
  const store = stores.find((s) => s.id === order.storeId);
  const mins = elapsedMinutes(order.statusAt, now);
  const late = mins >= LATE_AFTER[order.status];
  // La misma alergia puede venir en la nota y en cada bebida: basta decirla una vez.
  const alerts = [...new Set(alertsOf(order))];
  const next = nextStatus(order.status);
  const back = prevStatus(order.status);
  const action = STATUS_ACTION[order.status];
  const items = order.lines.reduce((n, l) => n + l.qty, 0);
  // Reparto: sólo en domicilios que todavía no se entregaron.
  const reparto = order.mode === "envio" && order.status !== "entregado";
  const enCamino = reparto && order.status === "listo" && Boolean(order.outAt);
  const paid = order.payment !== "pendiente";

  return (
    <article
      className={`stamp-in rounded-[22px] border-[1.5px] bg-white p-4 ${
        fresh ? "fresh border-mango" : late ? "border-mango-deep" : "border-ink/25"
      }`}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[1.35rem] font-semibold leading-none tracking-[-0.02em]">{order.id}</p>
          <p className="mt-1.5 text-[0.88rem] text-ink/65">
            Entró a las {formatClock(order.createdAt)}
          </p>
        </div>
        <p
          className={`shrink-0 rounded-full px-3 py-1.5 text-[0.95rem] font-semibold leading-none ${
            late ? "bg-mango-deep text-white" : "bg-ink/8 text-ink"
          }`}
        >
          {mins < 1 ? "Ahora" : `${mins} min`}
          {late ? <span className="font-medium">, tarde</span> : null}
        </p>
      </header>

      {alerts.length > 0 ? (
        <ul className="mt-3 grid gap-1.5">
          {alerts.map((a) => (
            <li
              key={a}
              className="flex items-start gap-2 rounded-xl border-[1.5px] border-mango-deep bg-mango/12 px-3 py-2 font-semibold leading-snug text-mango-deep"
            >
              <span aria-hidden="true">!</span>
              {a}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Qué preparar: es lo que la barra viene a leer, así que va primero. */}
      <ul className="mt-3.5 grid gap-2.5">
        {order.lines.map((l) => {
          const detail = describe(l, sizes);
          return (
            <li key={l.key} className="flex gap-2.5">
              <span
                className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg border-[1.5px] border-ink bg-white px-1 font-semibold leading-none"
                style={{ boxShadow: `2px 2px 0 0 ${l.color}` }}
              >
                {l.qty}
              </span>
              <div className="min-w-0">
                <p className="text-[1.05rem] font-semibold leading-snug first-letter:uppercase">{l.name}</p>
                {detail ? <p className="text-[0.92rem] leading-snug text-ink/75">{detail}</p> : null}
                {l.offerLabel ? (
                  <p className="text-[0.85rem] text-matcha-deep">{l.offerLabel}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Para quién y cómo se lo lleva. */}
      <div className="mt-3.5 border-t-[1.5px] border-ink/12 pt-3 leading-snug">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">{order.customer.name}</span>
          <span className="text-[0.92rem] text-ink/70">
            {order.mode === "envio" ? "Domicilio" : `Recoge en ${store?.area ?? "tienda"}`}
          </span>
        </p>
        {order.mode === "envio" && order.customer.address ? (
          <p className="mt-0.5 text-ink/75">{order.customer.address}</p>
        ) : null}
        {order.customer.phone ? (
          <a
            href={`tel:${order.customer.phone.replace(/\s/g, "")}`}
            className="mt-0.5 inline-block font-medium text-ube-deep underline-offset-4 hover:underline"
          >
            {order.customer.phone}
          </a>
        ) : null}
        {order.channel === "mostrador" ? (
          <p className="mt-1.5 inline-block rounded-full border-[1.5px] border-ink bg-pulp px-3 py-0.5 text-[0.88rem] font-medium">
            Pedido de quiosco
          </p>
        ) : null}
        {order.customer.notes && !alerts.includes(order.customer.notes.trim()) ? (
          <p className="mt-1 text-[0.92rem] text-ink/75">Nota: {order.customer.notes}</p>
        ) : null}

        {/* Quién lo lleva. La barra lo asigna aquí; el repartidor también
            puede tomarlo desde su pantalla. «En camino» es que ya tocó «Salí». */}
        {enCamino ? (
          <p className="mt-2 inline-block rounded-full border-[1.5px] border-ink bg-matcha px-3 py-1 text-[0.9rem] font-medium">
            En camino con {order.courierName ?? "el repartidor"}
          </p>
        ) : reparto && couriers.length > 0 && onAssign ? (
          <label className="mt-2 flex items-center gap-2.5">
            <span className="shrink-0 text-[0.92rem] text-ink/70">Lo lleva</span>
            <select
              value={order.courierId ?? ""}
              onChange={(e) => onAssign(order.id, e.target.value || null)}
              aria-label={`Repartidor del pedido ${order.id}`}
              className="min-h-10 min-w-0 flex-1 rounded-xl border-[1.5px] border-ink/25 bg-white px-3 font-medium"
            >
              <option value="">Sin repartidor</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : reparto && order.courierName ? (
          <p className="mt-1 text-[0.92rem] text-ink/75">Lo lleva {order.courierName}</p>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/*
         * `payment` manda siempre, no `paymentMethod`: es el único campo que
         * de verdad significa "ya entró la plata" -lo pone el webhook de
         * Bold o el servidor al confirmar-. `paymentMethod` es sólo lo que
         * el cliente dijo que iba a usar (una preferencia del quiosco), y
         * mostrarlo en vez de comprobar `payment` dejaba que cualquiera
         * marcara un pedido sin pagar como "ya cobrado" en el tablero.
         */}
        <p
          className={`rounded-lg px-2.5 py-1 text-[0.9rem] font-semibold leading-snug ${
            paid ? "bg-matcha/25 text-[#2f6b1c]" : "bg-pulp text-ink"
          }`}
        >
          {paid
            ? paidAtTerminal(order)
              ? "Pagado con datáfono"
              : PAYMENT_LABEL[order.payment]
            : order.paymentMethod === "transferencia"
              ? "Sin pagar, pide el comprobante de la transferencia"
              : `Sin pagar${order.paymentMethod ? `, paga con ${METHOD_LABEL[order.paymentMethod]}` : ""}`}
        </p>
        <p className="text-right leading-tight">
          <span className="block text-lg font-semibold">{money(order.total)}</span>
          <span className="sr-only">
            {items} {items === 1 ? "bebida" : "bebidas"}
          </span>
        </p>
      </div>

      {(action && next) || back ? (
        <div className="mt-3.5 flex items-center gap-2">
          {back ? (
            <button
              type="button"
              onClick={() => onMove(order.id, back)}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-[1.5px] border-ink/30 text-ink/75 transition-colors duration-100 hover:border-ink hover:text-ink"
              aria-label={`Devolver a ${STATUS_LABEL[back]}`}
              title={`Devolver a ${STATUS_LABEL[back]}`}
            >
              <Undo />
            </button>
          ) : null}
          {action && next ? (
            <button
              type="button"
              onClick={() => onMove(order.id, next)}
              className="btn min-h-12 min-w-0 flex-1 text-[1.02rem]"
              style={{
                background: STATUS_COLOR[order.status],
                color: order.status === "preparando" ? "#fff" : "#1b0b2e",
              }}
            >
              {action}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/** Con la lista igual, una ficha no se vuelve a pintar porque otra cambie. */
export default memo(OrderCard);

/** Un pedido que ya salió: lo justo para encontrarlo y poder devolverlo. */
export function DeliveredRow({
  order,
  onMove,
}: {
  order: Order;
  onMove: (id: string, status: BoardStatus) => void;
}) {
  return (
    <article className="stamp-in flex items-center gap-3 rounded-2xl border-[1.5px] border-ink/15 bg-white py-2 pl-4 pr-2">
      <div className="min-w-0 flex-1 leading-snug">
        <p className="truncate">
          <b>{order.id}</b> {order.customer.name}
        </p>
        <p className="truncate text-[0.88rem] text-ink/65">
          {formatClock(order.statusAt)}, {money(order.total)}
          {order.payment === "pendiente" ? ", sin pagar" : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onMove(order.id, "listo")}
        aria-label={`Devolver a ${STATUS_LABEL.listo}`}
        title={`Devolver a ${STATUS_LABEL.listo}`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/65 transition-colors duration-100 hover:bg-ink/8 hover:text-ink"
      >
        <Undo />
      </button>
    </article>
  );
}

function Undo() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M7 4 3 8l4 4M3.500 8H12a4.500 4.500 0 0 1 0 9H8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
