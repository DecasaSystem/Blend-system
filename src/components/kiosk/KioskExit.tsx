"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lockKiosk } from "@/actions/kiosk";

/**
 * El candado: la salida del quiosco, siempre en la esquina.
 *
 * Pide la clave. Sin eso, cualquier cliente podría cerrar la pantalla por
 * curiosidad y dejar la tienda sin autopedido hasta que alguien se diera
 * cuenta.
 */
export default function KioskExit({ dark = false }: { dark?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = () => {
    setOpen(false);
    setPassword("");
    setError(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Cerrar el quiosco"
        className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border-[1.5px] ${
          dark ? "border-paper/40 text-paper/75" : "border-ink/30 text-ink/65"
        }`}
      >
        <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
          <path
            d="M3 7V4.5a4 4 0 0 1 8 0V7M2 7h10v7H2z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open ? (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/60 px-6 text-left text-ink">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const res = await lockKiosk(password);
                if ("error" in res) {
                  setError(res.error);
                  setPassword("");
                  return;
                }
                router.refresh();
              });
            }}
            className="w-full max-w-sm rounded-[26px] border-[1.5px] border-ink bg-paper p-6"
          >
            <h2 className="u-display text-2xl">Cerrar el quiosco</h2>
            <p className="mt-2 leading-snug text-ink/70">
              Esto es para el equipo. Escribe la clave del quiosco; si no la recuerdas, un
              administrador pone otra desde el equipo, en «Quiosco».
            </p>
            <input
              type="password"
              value={password}
              autoFocus
              aria-label="Clave del quiosco"
              onChange={(e) => setPassword(e.target.value)}
              className="input mt-4 rounded-2xl"
            />
            {error ? (
              <p role="alert" className="mt-2 font-medium text-mango-deep">
                {error}
              </p>
            ) : null}
            <div className="mt-5 flex gap-2">
              <button
                type="submit"
                disabled={pending || !password}
                className="btn btn-sm btn-mango flex-1 disabled:opacity-40"
              >
                Cerrar
              </button>
              <button type="button" onClick={close} className="btn btn-sm btn-paper">
                Seguir aquí
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
