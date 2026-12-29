"use client";

import Logo from "../Logo";

/**
 * Las piezas que se repiten en todas las pantallas del quiosco. Lo que se toca
 * mide 3,5 rem o más y está siempre en el mismo sitio: atrás a la izquierda,
 * seguir a la derecha.
 */

const PATHS = {
  back: "M19 12H5m6-7-7 7 7 7",
  next: "M5 12h14m-6-7 7 7-7 7",
  close: "M5 5l14 14M19 5 5 19",
  check: "m4.5 12.5 5 5 10-11",
  minus: "M5 12h14",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4",
  trash: "M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10.500 11v5m3-5v5",
  home: "M4 11.500 12 4l8 7.500M6 10v10h12V10",
  restart: "M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4.500 4v4h4",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 15h2",
  card: "M3 6h18v12H3zM3 10h18M6.500 14.500h4",
  cash: "M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM6 10v4m12-4v4",
  transfer: "M4 8.500h15m-4-4 4 4-4 4M20 15.500H5m4-4-4 4 4 4",
  /* Dentro del vaso: una gota que cae en él. */
  drop: "M6 10h12l-1.500 11h-9L6 10Zm6-8c1.500 1.700 2.200 2.700 2.200 3.600a2.200 2.200 0 0 1-4.400 0C9.800 4.700 10.500 3.700 12 2Z",
  /* Aparte: una botella al lado del vaso. */
  aside: "M3 11h8l-1 10H4L3 11Zm13.500-8h3v3.500c1.300.8 1.800 1.800 1.800 3.200V21h-6.600V9.700c0-1.400.5-2.400 1.800-3.200V3Z",
  bag: "M5 8h14l1 13H4L5 8Zm3.500 3V7a3.500 3.500 0 0 1 7 0v4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ */

export const STEPS = ["Elige", "Revisa", "Tu nombre", "Paga"] as const;

/** El armazón: barra de arriba con el paso en que se va, contenido que se desliza y acciones abajo. */
export function Frame({
  step,
  tienda,
  salida,
  onRestart,
  footer,
  children,
}: {
  /** En cuál de los cuatro pasos va, desde 0. */
  step: number;
  tienda: string;
  /** El candado para cerrar el quiosco. */
  salida: React.ReactNode;
  /** Sin él no se ofrece empezar de nuevo (al cobrar hay que cancelar el pedido). */
  onRestart?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="kiosk flex h-[calc(100dvh-var(--kiosk-top,0px))] flex-col overflow-hidden bg-paper">
      <header className="flex shrink-0 items-center gap-4 border-b-[1.5px] border-ink bg-[#fffdfb] px-5 py-2.5 max-sm:gap-2 max-sm:px-3">
        <Logo size={40} />
        <span className="leading-tight portrait:max-md:hidden">
          <span className="u-display block text-2xl">BLEND</span>
          <span className="block text-sm text-ink/65">{tienda}</span>
        </span>
        <ol className="mx-auto flex items-center gap-1.5" aria-label="Pasos del pedido">
          {STEPS.map((name, i) => (
            <li
              key={name}
              aria-current={i === step ? "step" : undefined}
              className={`flex h-10 items-center gap-2 rounded-full text-base font-medium ${
                i === step ? "bg-ink pl-1.5 pr-4 text-paper" : "px-1.5 text-ink/65"
              }`}
            >
              <span
                className={`grid h-7 w-7 place-items-center rounded-full border-[1.5px] text-sm font-semibold ${
                  i < step
                    ? "border-ink bg-matcha text-ink"
                    : i === step
                      ? "border-paper bg-paper text-ink"
                      : "border-ink/30"
                }`}
              >
                {i < step ? <Icon name="check" className="h-4 w-4" /> : i + 1}
              </span>
              <span className={i === step ? "whitespace-nowrap" : "sr-only landscape:not-sr-only"}>
                {name}
              </span>
            </li>
          ))}
        </ol>
        {onRestart ? (
          <button
            type="button"
            onClick={onRestart}
            className="flex h-12 items-center gap-2 whitespace-nowrap rounded-full border-[1.5px] border-ink/30 px-4 text-base font-medium max-sm:w-12 max-sm:px-3"
          >
            <Icon name="restart" className="h-5 w-5" />
            <span className="max-sm:sr-only">Empezar de nuevo</span>
          </button>
        ) : null}
        {salida}
      </header>
      {children}
      {footer ? (
        <footer className="shrink-0 border-t-[1.5px] border-ink bg-[#fffdfb] px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] max-sm:px-3">
          <div className="mx-auto flex max-w-[80rem] items-center justify-between gap-4 max-sm:gap-2">
            {footer}
          </div>
        </footer>
      ) : null}
    </main>
  );
}

/** Volver, siempre abajo a la izquierda. */
export function Back({ onClick, children = "Atrás", disabled }: { onClick: () => void; children?: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="btn btn-paper h-16 shrink-0 px-6 max-sm:px-4">
      <Icon name="back" /> {children}
    </button>
  );
}

/** Quitar y poner de a uno. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max,
  name,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max: number;
  name: string;
}) {
  const b =
    "grid h-14 w-14 place-items-center rounded-full border-[1.5px] border-ink bg-white transition-transform active:scale-90 disabled:border-ink/20 disabled:text-ink/30";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" className={b} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Quitar uno de ${name}`}>
        <Icon name="minus" />
      </button>
      <span className="u-price w-11 text-center text-2xl" aria-live="polite">
        {value}
      </span>
      <button type="button" className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Agregar uno de ${name}`}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

/** Una botella: los extras no tienen foto. */
export function SideArt({ className = "" }: { className?: string }) {
  return (
    <span className={`grid place-items-center rounded-2xl border-[1.5px] border-ink bg-pulp ${className}`}>
      <Icon name="aside" className="h-3/5 w-3/5" />
    </span>
  );
}
