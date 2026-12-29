"use client";

import { useActionState, useSyncExternalStore } from "react";
import Link from "next/link";
import AccountShell from "./AccountShell";
import { Field, Submit } from "./AuthForm";
import { usePasswordEye } from "../PasswordEye";
import { requestPasswordReset, resetPassword, type PasswordState } from "@/actions/password";

/** «¿Olvidaste tu contraseña?»: pedir el enlace. */
export function RequestReset({ email }: { email?: string }) {
  const [state, action] = useActionState<PasswordState, FormData>(requestPasswordReset, {});

  if (state.done) {
    return (
      <AccountShell
        eyebrow="Tu cuenta"
        title="Revisa tu"
        accent="correo"
        lead="Si hay una cuenta con ese correo, te acaba de salir un enlace para escribir una contraseña nueva. Dura 30 minutos."
      >
        <p className="mt-4 leading-relaxed text-ink/65" role="status">
          ¿No llega? Mira en «Spam» o «Promociones» y comprueba que sea el correo con el que te
          registraste.
        </p>
        <Link href="/cuenta/entrar" className="btn btn-paper mt-8">
          ← Volver a entrar
        </Link>
      </AccountShell>
    );
  }

  return (
    <AccountShell
      eyebrow="Tu cuenta"
      title="Recupera tu"
      accent="contraseña"
      lead="Escribe el correo de tu cuenta y te mandamos un enlace para poner una nueva."
    >
      <form action={action} className="mt-8 grid gap-4">
        <Field
          label="Correo"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="camila@correo.com"
          defaultValue={email}
          required
          invalid={Boolean(state.error)}
        />
        <FormError error={state.error} />
        <Submit label="Enviarme el enlace" />
      </form>
      <Link href="/cuenta/entrar" className="btn btn-paper mt-8">
        ← Volver a entrar
      </Link>
    </AccountShell>
  );
}

const onHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** Donde lleva el enlace del correo: escribir la contraseña nueva. */
export function NewPassword() {
  const [state, action] = useActionState<PasswordState, FormData>(resetPassword, {});
  const clave = usePasswordEye();
  // En el servidor no se sabe (no le llega lo que va tras `#`): nulo.
  const token = useSyncExternalStore(
    onHash,
    () => window.location.hash.slice(1),
    () => null,
  );

  if (token === "") {
    return (
      <AccountShell
        eyebrow="Tu cuenta"
        title="Enlace"
        accent="incompleto"
        lead="Ábrelo desde el correo que te mandamos, o pide uno nuevo."
      >
        <AskAgain />
      </AccountShell>
    );
  }

  return (
    <AccountShell
      eyebrow="Tu cuenta"
      title="Tu contraseña"
      accent="nueva"
      lead="Al guardarla entras a tu cuenta y se cierran las sesiones que hubiera en otros aparatos."
    >
      <form action={action} onSubmit={clave.hide} className="mt-8 grid gap-4">
        <input type="hidden" name="token" value={token ?? ""} />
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
        <Submit label="Guardar y entrar" />
      </form>
      <AskAgain />
    </AccountShell>
  );
}

function AskAgain() {
  return (
    <p className="mt-6 text-ink/60">
      ¿El enlace ya no sirve?{" "}
      <Link
        href="/cuenta/recuperar"
        className="font-medium text-ube underline-offset-4 hover:underline"
      >
        Pide otro
      </Link>
    </p>
  );
}

export function FormError({ error }: { error?: string }) {
  return error ? (
    <p id="account-error" className="u-mono text-mango-deep" role="alert">
      {error}
    </p>
  ) : null;
}
