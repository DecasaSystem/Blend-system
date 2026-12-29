"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Field, Submit } from "./AuthForm";
import { FormError } from "./ResetForms";
import { usePasswordEye } from "../PasswordEye";
import { changePassword, type PasswordState } from "@/actions/password";

/** «Tu contraseña» en la cuenta: cambiarla, o crear una si entra con Google. */
export default function PasswordSection({
  hasPassword,
  canRecover,
  open,
  onOpen,
}: {
  hasPassword: boolean;
  /** Hay correo configurado: se puede ofrecer el enlace. */
  canRecover: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const [state, action] = useActionState<PasswordState, FormData>(async (prev, form) => {
    const res = await changePassword(prev, form);
    if (res.done) onOpen(false);
    return res;
  }, {});
  const clave = usePasswordEye();

  return (
    <section className="mt-10">
      <div className="flex items-center justify-between gap-3">
        <h2 className="u-display text-4xl">Tu contraseña</h2>
        {hasPassword && !open ? (
          <button
            type="button"
            onClick={() => onOpen(true)}
            className="u-mono min-h-11 rounded-full border-[1.5px] border-ink/25 px-3.5 text-ink/60 transition-colors hover:border-ink hover:text-ink"
          >
            Cambiar
          </button>
        ) : null}
      </div>

      {!hasPassword ? (
        <p className="mt-3 text-ink/60">
          Entras con Google, no necesitas contraseña.{" "}
          {canRecover ? (
            <Link
              href="/cuenta/recuperar"
              className="font-medium text-ube underline-offset-4 hover:underline"
            >
              Crear una de todos modos
            </Link>
          ) : null}
        </p>
      ) : null}

      {state.done && !open ? (
        <p className="mt-3 text-ink/70" role="status">
          Listo, tu contraseña cambió y se cerraron las demás sesiones. Si tenías los avisos
          activados, actívalos otra vez arriba.
        </p>
      ) : null}

      {hasPassword && open ? (
        <form
          action={action}
          onSubmit={clave.hide}
          className="card-ink mt-4 grid gap-4 p-5 hover:translate-x-0 hover:translate-y-0 hover:shadow-[4px_5px_0_0_var(--color-ink)]"
        >
          <Field
            label="Contraseña actual"
            name="current"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            required
          />
          <Field
            label="Contraseña nueva"
            name="password"
            type={clave.type}
            autoComplete="new-password"
            placeholder="••••••••"
            required
            hint="Mínimo 10 caracteres"
            invalid={Boolean(state.error)}
            trailing={clave.eye}
          />
          <FormError error={state.error} />
          <Submit label="Guardar contraseña" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpen(false)}
              className="u-mono min-h-11 rounded-full border-[1.5px] border-ink/25 px-3.5 text-ink/60"
            >
              Cancelar
            </button>
            {canRecover ? (
              <Link
                href="/cuenta/recuperar"
                className="font-medium text-ube underline-offset-4 hover:underline"
              >
                No recuerdo la actual
              </Link>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
