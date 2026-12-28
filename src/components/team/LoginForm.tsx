"use client";

import { useActionState } from "react";
import { CupLoader } from "@/components/CupLoader";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import Logo from "../Logo";
import { usePasswordEye } from "../PasswordEye";
import { signIn, type SignInState } from "@/actions/auth";
import { STATUS_COLOR, STATUS_LABEL, type BoardStatus } from "@/lib/orders";

/**
 * La entrada del equipo. A un lado se entra; al otro, lo que se hace adentro:
 * el recorrido de un pedido, con los mismos nombres y colores del tablero, para
 * que quien llega el primer día ya lo reconozca.
 */

const STEPS: { status: BoardStatus; what: string }[] = [
  { status: "nuevo", what: "Entra el pedido y suena la campana." },
  { status: "preparando", what: "Alguien lo toma y lo hace." },
  { status: "listo", what: "Espera en la barra o al repartidor." },
  { status: "entregado", what: "Ya lo tiene el cliente." },
];

export default function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState<SignInState, FormData>(signIn, {});
  const clave = usePasswordEye();

  return (
    <main className="team grid min-h-svh bg-paper lg:grid-cols-[1.05fr_1fr]">
      <section className="flex flex-col bg-ink px-5 pb-7 pt-5 text-paper sm:px-10 lg:min-h-svh lg:px-14 lg:py-10">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-3 self-start"
          aria-label="BLEND, volver a la tienda"
        >
          <Logo size={34} />
          <span className="u-display text-3xl">BLEND</span>
        </Link>

        <div className="mt-6 lg:my-auto lg:py-10">
          <p className="u-display max-w-[14ch] text-[clamp(2rem,4.6vw,4rem)] max-lg:max-w-none">
            Así viaja un pedido
          </p>
          {/* En el teléfono, una fila de colores: el formulario es lo primero. */}
          <ol className="mt-5 grid grid-cols-4 gap-1.5 lg:mt-9 lg:max-w-md lg:grid-cols-1 lg:gap-3">
            {STEPS.map((s, i) => (
              <li
                key={s.status}
                className="step-in flex items-center gap-4 rounded-xl px-2 py-2.5 text-ink max-lg:justify-center lg:rounded-2xl lg:px-5 lg:py-3.5"
                style={{
                  background: s.status === "entregado" ? "var(--color-paper)" : STATUS_COLOR[s.status],
                  color: s.status === "preparando" ? "#fff" : undefined,
                  animationDelay: `${60 + i * 70}ms`,
                }}
              >
                <span className="hidden w-5 text-2xl font-semibold leading-none lg:block">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[0.74rem] font-semibold leading-tight min-[400px]:text-[0.82rem] lg:text-xl">
                    {STATUS_LABEL[s.status]}
                  </span>
                  <span className="hidden leading-snug lg:block">{s.what}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="flex flex-col px-5 py-8 sm:px-10 lg:justify-center lg:px-16">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <h1 className="u-display text-[clamp(2.1rem,6vw,3rem)]">Acceso del equipo</h1>
          <p className="mt-3 text-[1.05rem] leading-snug text-ink/70">
            Entra con el correo y la contraseña que te dio el administrador.
          </p>

          <form
            action={action}
            onSubmit={clave.hide}
            className="mt-7 rounded-[26px] border-[1.5px] border-ink bg-white p-5 sm:p-7"
          >
            {/* A dónde volver al entrar; el servidor sólo acepta rutas de /equipo. */}
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <label className="mb-1.5 block font-medium" htmlFor="email">
              Correo
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              placeholder="tu@blend.cafe"
              className="input min-h-13 rounded-2xl text-base"
            />

            <label className="mb-1.5 mt-5 block font-medium" htmlFor="password">
              Contraseña
            </label>
            {/* `relative` para que el ojo se posicione dentro del campo, y `pr-14`
                para que el texto largo no pase por debajo del botón. */}
            <div className="relative">
              <input
                id="password"
                name="password"
                type={clave.type}
                autoComplete="current-password"
                required
                aria-describedby={state.error ? "login-error" : undefined}
                aria-invalid={state.error ? true : undefined}
                className={`input min-h-13 rounded-2xl pr-14 text-base ${state.error ? "border-mango-deep" : ""}`}
              />
              {clave.eye}
            </div>

            <LoginError error={state} />
            <SubmitButton />
          </form>

          <p className="mt-5 leading-snug text-ink/70">
            <b className="font-semibold text-ink">¿Olvidaste la contraseña?</b> Pídele a un
            administrador que te ponga una nueva en «Cuentas».
          </p>
          <Link
            href="/"
            className="mt-3 inline-flex min-h-11 items-center font-medium text-ube-deep underline underline-offset-4"
          >
            Volver a la tienda
          </Link>
        </div>
      </section>
    </main>
  );
}

/** Se quita mientras se vuelve a intentar: si falla otra vez, se sacude otra vez. */
function LoginError({ error }: { error: SignInState }) {
  const { pending } = useFormStatus();
  if (!error.error || pending) return null;
  return (
    <p
      id="login-error"
      className="nudge mt-4 rounded-xl border-[1.5px] border-mango-deep bg-mango/12 px-4 py-2.5 font-medium text-mango-deep"
      role="alert"
    >
      {error.error}
    </p>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-lg btn-mango mt-6 w-full disabled:opacity-60"
    >
      {pending ? (
        <>
          <CupLoader /> Entrando…
        </>
      ) : (
        "Entrar"
      )}
    </button>
  );
}
