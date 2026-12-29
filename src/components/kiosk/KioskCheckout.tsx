"use client";

import type { ReactNode } from "react";
import { Cuenta } from "./KioskReview";
import { Icon, type IconName } from "./ui";

/** Con qué se paga. Las tres últimas se cobran en la caja, salvo la tarjeta si hay datáfono. */
export type Pago = "online" | "tarjeta" | "efectivo" | "transferencia";

/** El nombre, solo en su pantalla: es lo único que se escribe y el teclado de la tablet tapa media. */
export function KioskName({
  nombre,
  notas,
  onNombre,
  onNotas,
  onSeguir,
}: {
  nombre: string;
  notas: string;
  onNombre: (v: string) => void;
  onNotas: (v: string) => void;
  onSeguir: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (nombre.trim()) onSeguir();
      }}
      className="kiosk-scroll min-h-0 flex-1 px-6 py-8 max-sm:px-3"
    >
      <div className="mx-auto max-w-3xl">
        <label htmlFor="quiosco-nombre" className="u-display block text-5xl">
          ¿A nombre de quién?
        </label>
        <p className="mt-3 text-xl text-ink/75">Te llamamos por tu nombre cuando esté listo.</p>
        <input
          id="quiosco-nombre"
          value={nombre}
          onChange={(e) => onNombre(e.target.value)}
          autoFocus
          autoComplete="off"
          enterKeyHint="next"
          maxLength={60}
          placeholder="Escribe tu nombre"
          aria-label="Nombre para el pedido"
          className="mt-5 h-20 w-full rounded-2xl border-[1.5px] border-ink bg-white px-6 text-3xl font-medium outline-none placeholder:font-normal placeholder:text-ink/45 focus:shadow-[0_0_0_3px_var(--color-ube)]"
        />
        <label htmlFor="quiosco-notas" className="mt-7 block text-xl font-medium">
          ¿Alergias o algo que debamos saber? <span className="font-normal text-ink/70">Si no, sigue.</span>
        </label>
        <textarea
          id="quiosco-notas"
          value={notas}
          onChange={(e) => onNotas(e.target.value)}
          rows={2}
          maxLength={200}
          className="mt-3 w-full resize-none rounded-2xl border-[1.5px] border-ink/35 bg-white px-5 py-4 text-xl outline-none focus:border-ink"
        />
      </div>
    </form>
  );
}

const caja = (
  conDatos: boolean,
  datafono: boolean,
): { id: Exclude<Pago, "online">; icon: IconName; name: string; note: string }[] => [
  ...(datafono
    ? []
    : [{ id: "tarjeta", icon: "card", name: "Tarjeta", note: "En la caja te pasan el datáfono." } as const]),
  { id: "efectivo", icon: "cash", name: "Efectivo", note: "Pasas a la caja y pagas ahí." },
  {
    id: "transferencia",
    icon: "transfer",
    name: "Transferencia",
    note: conDatos
      ? "Te mostramos a dónde, y enseñas el comprobante en la caja."
      : "En la caja te dan los datos.",
  },
];

/** Lo que se paga sin pasar por la caja. */
const AHORA = [
  {
    id: "online",
    icon: "phone",
    name: "Ahora, desde tu celular",
    note: "Nequi, Bancolombia, PSE o tarjeta. Escaneas un código y no haces fila en la caja.",
  },
  {
    id: "tarjeta",
    icon: "card",
    name: "Con tarjeta, aquí mismo",
    note: "El valor sale en el datáfono de al lado. Acercas tu tarjeta y listo.",
  },
] as const;

/** Cómo se paga: ahora mismo, o en la caja. Una sola decisión, y el total al lado. */
export function KioskMethod({
  nombre,
  enLinea,
  datafono,
  conDatos,
  pago,
  onPago,
  error,
}: {
  nombre: string;
  /** Si se ofrece pagar ahora. */
  enLinea: boolean;
  /** Si la tarjeta se cobra en el datáfono de al lado de la tablet. */
  datafono: boolean;
  /** Si hay una llave o una cuenta que enseñar al elegir transferencia. */
  conDatos: boolean;
  pago: Pago;
  onPago: (p: Pago) => void;
  error: string | null;
}) {
  const ahora = AHORA.filter((m) => (m.id === "online" ? enLinea : datafono));
  const enCaja = caja(conDatos, datafono);
  return (
    <div className="flex min-h-0 flex-1 portrait:flex-col">
      <div
        className="kiosk-scroll min-h-0 min-w-0 flex-1 px-6 py-6 max-sm:px-3"
        role="radiogroup"
        aria-label="Método de pago"
      >
        <h1 className="text-5xl">¿Cómo pagas?</h1>
        {error ? <Aviso>{error}</Aviso> : null}

        {ahora.map((m, i) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={pago === m.id}
            onClick={() => onPago(m.id)}
            className={`flex w-full items-center gap-6 rounded-[26px] border-[1.5px] text-left max-sm:gap-3 max-sm:p-4 ${
              i ? "mt-3" : "mt-5"
            } ${ahora.length > 1 ? "px-6 py-4" : "p-6"} ${
              pago === m.id
                ? "border-ink bg-mango shadow-[4px_5px_0_0_var(--color-ink)]"
                : "border-ink/35 bg-white"
            }`}
          >
            <span className="grid h-24 w-20 shrink-0 place-items-center rounded-2xl border-[1.5px] border-ink bg-white max-sm:h-16 max-sm:w-14">
              <Icon name={m.icon} className="h-14 w-14 max-sm:h-9 max-sm:w-9" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="u-display block text-3xl">{m.name}</span>
              <span className="mt-2 block text-xl leading-snug">{m.note}</span>
            </span>
            <Marca on={pago === m.id} />
          </button>
        ))}

        <h2 className={`text-2xl ${ahora.length ? "mt-6" : "mt-5"}`}>
          {ahora.length ? "O paga en la caja con" : "Pagas en la caja con"}
        </h2>
        <div
          className={`mt-3 grid gap-3 max-sm:grid-cols-1 ${enCaja.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}
        >
          {enCaja.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={pago === m.id}
              onClick={() => onPago(m.id)}
              className={`relative flex flex-col justify-between gap-2 rounded-[26px] border-[1.5px] p-5 text-left max-sm:min-h-24 ${
                enCaja.length > 2 ? "min-h-48" : "min-h-40"
              } ${
                pago === m.id
                  ? "border-ink bg-mango shadow-[4px_5px_0_0_var(--color-ink)]"
                  : "border-ink/35 bg-white"
              }`}
            >
              <span className="flex items-start justify-between">
                <Icon name={m.icon} className="h-12 w-12" />
                <Marca on={pago === m.id} />
              </span>
              <span>
                <span className="u-display block text-2xl">{m.name}</span>
                <span className="mt-1.5 block text-lg leading-snug">{m.note}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <Cuenta>
        <p className="mb-auto pb-5 text-xl text-ink/75 portrait:hidden">
          Pedido de
          <span className="u-display block break-words text-3xl text-ink">{nombre}</span>
        </p>
      </Cuenta>
    </div>
  );
}

const Marca = ({ on }: { on: boolean }) => (
  <span
    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border-[1.5px] ${
      on ? "border-ink bg-ink text-paper" : "border-ink/35"
    }`}
    aria-hidden="true"
  >
    {on ? <Icon name="check" className="h-6 w-6" /> : null}
  </span>
);

/** Algo salió mal, y qué hacer. */
export const Aviso = ({ children }: { children: ReactNode }) => (
  <p
    role="alert"
    className="mt-5 rounded-2xl border-[1.5px] border-ink bg-pulp px-5 py-4 text-xl font-medium leading-snug"
  >
    {children}
  </p>
);
