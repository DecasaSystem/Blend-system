"use client";

import { useActionState } from "react";
import { CupLoader } from "@/components/CupLoader";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import AccountShell from "./AccountShell";
import GoogleButton from "./GoogleButton";
import LegalNote from "../LegalNote";
import { usePasswordEye } from "../PasswordEye";
import { signIn, signUp, type AccountState } from "@/actions/account";

/** Entrar y crear cuenta comparten forma: sólo cambian los campos. */
export default function AuthForm({
  mode,
  next,
  googleClientId,
  canRecover = false,
}: {
  mode: "entrar" | "registro";
  /** A dónde volver al entrar (lo pone el guardia de rutas). */
  next?: string;
  /** Vacío si no está configurado: entonces sólo hay correo y contraseña. */
  googleClientId?: string;
  /** Sólo con el correo configurado: sin él no hay cómo mandar el enlace. */
  canRecover?: boolean;
}) {
  const isSignUp = mode === "registro";
  const [state, action] = useActionState<AccountState, FormData>(isSignUp ? signUp : signIn, {});
  const clave = usePasswordEye();

  return (
    <AccountShell
      eyebrow="Tu cuenta"
      title={isSignUp ? "Crea tu" : "Entra a tu"}
      accent="cuenta"
      lead={
        isSignUp
          ? "Para guardar tus direcciones, ver lo que has pedido y acumular sellos."
          : "Tus pedidos, tus direcciones y tus sellos, donde los dejaste."
      }
    >
      {googleClientId ? (
        <div className="mt-8">
          <GoogleButton clientId={googleClientId} oneTap next={next} />
          <div className="mt-6 flex items-center gap-3" aria-hidden="true">
            <span className="rule flex-1" />
            <span className="u-mono text-ink/35">o con tu correo</span>
            <span className="rule flex-1" />
          </div>
        </div>
      ) : null}

      <form action={action} onSubmit={clave.hide} className="mt-8 grid gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {isSignUp ? (
          <Field
            label="Nombre"
            name="name"
            autoComplete="name"
            placeholder="Camila Ruiz"
            required
          />
        ) : null}

        <Field
          label="Correo"
          name="email"
          type="email"
          autoComplete={isSignUp ? "email" : "username"}
          placeholder="camila@correo.com"
          required
        />

        {isSignUp ? (
          <Field
            label="Teléfono"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="310 123 4567"
            hint="Para avisarte cuando salga tu pedido"
          />
        ) : null}

        <Field
          label="Contraseña"
          name="password"
          type={clave.type}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          placeholder="••••••••"
          required
          hint={isSignUp ? "Mínimo 10 caracteres" : undefined}
          invalid={Boolean(state.error)}
          trailing={clave.eye}
        />

        {canRecover ? (
          <Link
            href="/cuenta/recuperar"
            className="-my-1.5 inline-flex min-h-11 items-center justify-self-start font-medium text-ube underline-offset-4 hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        ) : null}

        {state.error ? (
          <p id="account-error" className="u-mono text-mango-deep" role="alert">
            {state.error}
          </p>
        ) : null}

        <Submit label={isSignUp ? "Crear cuenta" : "Entrar"} />
      </form>

      <LegalNote when="Al crear tu cuenta o entrar con Google" className="mt-4 text-ink/60" />

      <div className="rule my-6" />

      <p className="text-ink/60">
        {isSignUp ? "¿Ya tienes cuenta? " : "¿Primera vez? "}
        <Link
          href={isSignUp ? "/cuenta/entrar" : "/cuenta/registro"}
          className="font-medium text-ube underline-offset-4 hover:underline"
        >
          {isSignUp ? "Entra aquí" : "Crea una cuenta"}
        </Link>
      </p>

      <p className="u-mono mt-4 normal-case tracking-[0.01em] text-ink/40">
        También puedes pedir sin cuenta: solo te pedimos nombre, teléfono y dirección al pagar.
      </p>

      <Link href="/" className="btn btn-paper mt-8">
        ← Volver a la tienda
      </Link>
    </AccountShell>
  );
}

export function Field({
  label,
  name,
  type = "text",
  placeholder,
  autoComplete,
  defaultValue,
  required,
  hint,
  invalid,
  trailing,
}: {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  defaultValue?: string;
  required?: boolean;
  hint?: string;
  invalid?: boolean;
  /** Botón que va dentro del campo, pegado a la derecha. */
  trailing?: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="u-mono mb-2 block text-ink/45">{label}</span>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          required={required}
          aria-describedby={invalid ? "account-error" : undefined}
          // `pr-14` sólo cuando hay botón: si no, el texto pasaría por debajo.
          className={`input ${trailing ? "pr-14" : ""} ${invalid ? "border-mango" : ""}`}
        />
        {trailing}
      </div>
      {hint ? <span className="u-mono mt-1.5 block text-ink/35">{hint}</span> : null}
    </label>
  );
}

export function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-mango mt-2 w-full disabled:opacity-60"
    >
      {pending ? (
        <>
          <CupLoader /> Un momento…
        </>
      ) : (
        label
      )}
    </button>
  );
}
