import type { Metadata } from "next";
import { NewPassword } from "@/components/account/ResetForms";

export const metadata: Metadata = {
  title: "Contraseña nueva",
  robots: { index: false, follow: false },
};

/** A donde llega el enlace del correo. El código va detrás de `#`: lo lee el navegador. */
export default function NuevaClavePage() {
  return <NewPassword />;
}
