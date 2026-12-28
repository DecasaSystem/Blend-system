"use client";

import { useState, useTransition } from "react";
import { CupLoader } from "@/components/CupLoader";
import { useRouter } from "next/navigation";
import Logo from "../Logo";
import InkField from "../InkField";
import { unlockKiosk } from "@/actions/kiosk";
import type { Store } from "@/lib/content";

/**
 * La puerta del quiosco: convierte este aparato en la pantalla del mostrador.
 *
 * La pasa alguien del equipo una vez por tablet. Si en este aparato ya entró un
 * administrador no se le pide la clave; y a cualquiera del equipo que llegue
 * sólo por curiosidad se le ofrece probarlo sin convertir nada.
 */
export default function KioskLock({
  stores,
  activo,
  equipo,
}: {
  stores: Store[];
  /** Si ya hay una clave puesta. */
  activo: boolean;
  /** Quien tenga abierta su cuenta de equipo en este aparato. */
  equipo: { name: string; admin: boolean } | null;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [label, setLabel] = useState("Tablet del mostrador");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const sinClave = Boolean(equipo?.admin);

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    empezar(async () => {
      const res = await unlockKiosk(sinClave ? "" : password, storeId, label);
      if ("error" in res) {
        setError(res.error);
        setPassword("");
        return;
      }
      router.refresh();
    });
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-ink text-paper">
      <InkField
        tone="dark"
        blobs={[
          { color: "#7B3FF2", size: 48, x: -12, y: 6, opacity: 0.4 },
          { color: "#FF6A1A", size: 34, x: 68, y: 52, opacity: 0.28 },
        ]}
      />

      <div className="relative mx-auto flex min-h-svh max-w-md flex-col justify-center px-6 py-12">
        <div className="flex items-center gap-3">
          <Logo size={34} />
          <span className="u-display text-3xl">BLEND</span>
        </div>

        {activo ? (
          <>
            <h1 className="u-display mt-8 text-[clamp(2rem,8vw,3rem)]">
              Poner el quiosco en este aparato
            </h1>
            <p className="mt-3 leading-relaxed text-paper/75">
              Se hace una sola vez. Después esta pantalla queda lista para que los clientes pidan
              solos.
            </p>

            <form onSubmit={enviar} className="mt-7 grid gap-4">
              <label className="block">
                <span className="mb-1.5 block font-medium">¿En qué sede está?</span>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className={field}
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id} className="text-ink">
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block font-medium">Nombre de esta tablet</span>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                  maxLength={80}
                  aria-describedby="tablet-nota"
                  className={field}
                />
                <span id="tablet-nota" className="mt-1.5 block text-[0.92rem] text-paper/65">
                  Sólo lo ve el equipo, para saber cuál es cuál.
                </span>
              </label>

              {sinClave ? null : (
                <label className="block">
                  <span className="mb-1.5 block font-medium">Clave del quiosco</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="off"
                    aria-describedby="clave-nota"
                    className={field}
                  />
                  <span id="clave-nota" className="mt-1.5 block text-[0.92rem] text-paper/65">
                    No es la de tu cuenta. La pone un administrador en el equipo, en «Quiosco».
                  </span>
                </label>
              )}

              {error ? (
                <p className="font-medium text-mango" role="alert">
                  {error}
                </p>
              ) : null}

              {equipo ? (
                <p className="rounded-2xl border-[1.5px] border-paper/25 px-4 py-3 leading-snug text-paper/80">
                  {sinClave ? `${equipo.name}, a ti no te pide clave. ` : ""}Al activarlo se cierra
                  tu cuenta de equipo en este aparato, para que un cliente no entre al tablero.
                </p>
              ) : null}

              <button
                type="submit"
                disabled={pendiente}
                className="btn btn-mango w-full disabled:opacity-60"
              >
                {pendiente ? (
                  <>
                    <CupLoader /> Un momento…
                  </>
                ) : (
                  "Activar el quiosco aquí"
                )}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="u-display mt-8 text-[clamp(2rem,8vw,3rem)]">
              Al quiosco le falta la clave
            </h1>
            <p className="mt-3 leading-relaxed text-paper/75">
              Un administrador la pone una sola vez en el equipo, en «Quiosco». Luego se vuelve a
              esta página para dejar la tablet lista.
            </p>
            <a href="/equipo?ver=quiosco" className="btn btn-mango mt-7 self-start">
              Ir a ponerla
            </a>
          </>
        )}

        <p className="mt-6 flex flex-wrap gap-x-6 text-paper/80">
          {equipo ? (
            <a href="/quiosco?prueba=1" className={link}>
              Sólo quiero probarlo
            </a>
          ) : null}
          <a href="/equipo?ver=quiosco" className={link}>
            Ir al equipo
          </a>
        </p>
      </div>
    </main>
  );
}

const field =
  "w-full appearance-none rounded-2xl border-[1.5px] border-paper/40 bg-ink px-4 py-3.5 text-base text-paper outline-none placeholder:text-paper/45 focus:border-paper";
const link = "inline-flex min-h-11 items-center underline underline-offset-4 hover:text-paper";
