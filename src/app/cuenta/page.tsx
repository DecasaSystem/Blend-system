import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AccountPanel from "@/components/account/AccountPanel";
import ChatWidget from "@/components/ChatWidget";
import { myAddresses, myOrders, myStamps } from "@/actions/account";
import { mailEnabled } from "@/lib/mail";
import { getCustomer, hasPassword } from "@/lib/customer-session";

export const metadata: Metadata = {
  title: "Tu cuenta",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function CuentaPage() {
  const customer = await getCustomer();
  // Por /cuenta/caducada, que borra la cookie vieja si la hay.
  if (!customer) redirect("/cuenta/caducada");

  const [orders, addresses, stamps, password] = await Promise.all([
    myOrders(),
    myAddresses(),
    myStamps(),
    hasPassword(customer.id),
  ]);

  return (
    <>
      <AccountPanel
        customer={customer}
        orders={orders}
        addresses={addresses.map((a) => ({
          id: a.id,
          label: a.label,
          address: a.address,
          notes: a.notes,
        }))}
        stamps={stamps}
        hasPassword={password}
        canRecover={mailEnabled()}
      />
      {/* La misma burbuja de la tienda: aquí ya tiene sesión. */}
      <ChatWidget signedIn />
    </>
  );
}
