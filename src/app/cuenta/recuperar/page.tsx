import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RequestReset } from "@/components/account/ResetForms";
import { getCustomer } from "@/lib/customer-session";
import { mailEnabled } from "@/lib/mail";

export const metadata: Metadata = {
  title: "Recuperar contraseña",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function RecuperarPage() {
  if (!mailEnabled()) redirect("/cuenta/entrar");
  // Con sesión también se llega: quien entra con Google y quiere una contraseña.
  const customer = await getCustomer();
  return <RequestReset email={customer?.email} />;
}
