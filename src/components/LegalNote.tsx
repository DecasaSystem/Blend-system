import Link from "next/link";

/**
 * «Al … aceptas …», junto al botón que manda los datos. Los enlaces abren aparte:
 * leerlos no puede vaciar un formulario a medio llenar.
 */
export default function LegalNote({ when, className = "" }: { when: string; className?: string }) {
  const link = "underline underline-offset-4";
  return (
    <p className={`text-[0.9rem] leading-relaxed ${className}`}>
      {when} aceptas los{" "}
      <Link href="/terminos" target="_blank" className={link}>
        términos
      </Link>{" "}
      y que usemos tus datos como dice la{" "}
      <Link href="/privacidad" target="_blank" className={link}>
        política de privacidad
      </Link>
      .
    </p>
  );
}
