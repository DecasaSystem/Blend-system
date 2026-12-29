import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { Clause, Responsible } from "@/components/LegalPage";
import { pageMetadata } from "@/lib/seo";
import { publishedSite } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata({
  title: "Política de privacidad — BLEND Armenia",
  description:
    "Qué datos guarda BLEND cuando pides o creas una cuenta, para qué los usa, con quién los comparte y cómo pedir que los corrija o los borre.",
  path: "/privacidad",
});

/**
 * Política de tratamiento de datos (Ley 1581 de 2012 y Decreto 1377 de 2013,
 * artículo 13). Describe lo que hace el código de verdad: si se añade un
 * servicio que reciba datos de clientes, hay que nombrarlo aquí.
 */
export default async function PrivacidadPage() {
  const site = await publishedSite();
  return (
    <LegalPage
      title="Política de"
      accent="privacidad"
      lead="Qué datos tuyos guardamos, para qué los usamos y cómo pedirnos que los corrijamos o los borremos."
    >
      <Clause title="Quién responde por tus datos">
        <Responsible site={site} />
        <p>
          Para cualquier consulta o reclamo sobre tus datos, escríbenos a esos canales o por el{" "}
          <Link href="/contacto">formulario de contacto</Link>. Los atiende la administración de la
          tienda.
        </p>
      </Clause>

      <Clause title="Qué datos guardamos">
        <ul>
          <li>
            <b>Al pedir:</b> tu nombre y tu teléfono, la dirección si es a domicilio, lo que pediste
            y las notas que escribas.
          </li>
          <li>
            <b>Si creas una cuenta:</b> tu nombre, tu correo, tu teléfono si lo das, tus direcciones
            guardadas y tus pedidos. La contraseña se guarda cifrada de forma que nadie, ni nosotros,
            puede leerla.
          </li>
          <li>
            <b>Si entras con Google:</b> Google nos pasa tu nombre, tu correo y un identificador de
            tu cuenta. No recibimos tu contraseña ni vemos tus correos, contactos o archivos.
          </li>
          <li>
            <b>Si nos escribes:</b> los mensajes del chat y del formulario de contacto, y tu
            ubicación sólo si decides compartirla en el chat del domicilio.
          </li>
          <li>
            <b>Si activas los avisos:</b> el identificador que da tu navegador para poder mandarlos.
          </li>
        </ul>
        <p>
          No guardamos los datos de tu tarjeta: los escribes en la página de Bold, que es quien cobra.
          Tampoco te pedimos datos sensibles. Si en una nota nos cuentas una alergia, es voluntario y
          sólo la usamos para preparar tu pedido.
        </p>
      </Clause>

      <Clause title="Para qué los usamos">
        <ul>
          <li>Preparar, cobrar y entregar tu pedido, y avisarte cómo va.</li>
          <li>Mantener tu cuenta, tus direcciones y tus sellos.</li>
          <li>Responder tus mensajes, consultas y reclamos.</li>
          <li>Cuidar la tienda de fraudes y abusos, y llevar las cuentas del negocio.</li>
        </ul>
        <p>
          Lo que nos llega de Google sólo sirve para crear tu cuenta y reconocerte al entrar. No
          vendemos tus datos ni los usamos para mostrarte publicidad de otros.
        </p>
      </Clause>

      <Clause title="Con quién los compartimos">
        <p>
          Con quien lleva tu domicilio, que ve tu nombre, teléfono y dirección, y con las empresas
          que hacen funcionar la tienda. Cada una recibe sólo lo que necesita:
        </p>
        <ul>
          <li>
            <b>Vercel y Aiven</b> alojan la página y la base de datos.
          </li>
          <li>
            <b>Bold</b> cobra los pagos en línea. Le pasamos el valor, el número del pedido y tu
            correo si tienes cuenta.
          </li>
          <li>
            <b>Google</b> confirma quién eres si entras con su botón.
          </li>
          <li>
            <b>Resend</b> envía los correos de tu contraseña.
          </li>
          <li>
            <b>OpenAI</b> responde en el asistente. Recibe lo que escribes ahí, tu carrito y, si
            entraste a tu cuenta, tu nombre y un resumen de tus últimos pedidos. No escribas en ese
            chat datos que no quieras compartir.
          </li>
          <li>
            <b>OpenFreeMap</b> dibuja los mapas, y el fabricante de tu navegador entrega los avisos.
          </li>
        </ul>
        <p>
          Algunas guardan la información fuera de Colombia. También entregamos datos si una autoridad
          los pide conforme a la ley.
        </p>
      </Clause>

      <Clause title="Cookies y memoria del navegador">
        <p>
          Usamos una cookie para mantener abierta tu cuenta, y la memoria de tu navegador para no
          perder tu carrito ni tu conversación con el asistente. No usamos cookies de publicidad ni
          de seguimiento. El botón de Google puede poner las suyas.
        </p>
      </Clause>

      <Clause title="Cuánto tiempo los guardamos">
        <p>
          Mientras tengas la cuenta o hagan falta para atenderte. Si nos pides borrarlos, los
          borramos, salvo los que la ley nos obligue a conservar, como los soportes de una venta. La
          sesión se cierra sola a los 60 días.
        </p>
      </Clause>

      <Clause title="Tus derechos">
        <p>Según la Ley 1581 de 2012, puedes:</p>
        <ul>
          <li>Conocer, actualizar y corregir tus datos.</li>
          <li>Pedir prueba de la autorización que nos diste.</li>
          <li>Saber qué uso les hemos dado, y consultarlos gratis.</li>
          <li>Retirar tu autorización o pedir que los borremos.</li>
          <li>
            Quejarte ante la{" "}
            <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer">
              Superintendencia de Industria y Comercio
            </a>{" "}
            si no te resolvemos.
          </li>
        </ul>
      </Clause>

      <Clause title="Cómo pedirlo">
        <p>
          Escríbenos desde el correo o el teléfono con el que pediste y cuéntanos qué necesitas. Si es
          un reclamo, dinos también qué pasó y adjunta lo que ayude a entenderlo. Podemos hacerte
          alguna pregunta para confirmar que eres tú.
        </p>
        <ul>
          <li>
            <b>Consultas:</b> respondemos en máximo 10 días hábiles. Si no alcanzamos, te decimos por
            qué y respondemos en los 5 días hábiles siguientes.
          </li>
          <li>
            <b>Reclamos,</b> como corregir o borrar tus datos: respondemos en máximo 15 días hábiles.
            Si no alcanzamos, te avisamos y tenemos hasta 8 días hábiles más.
          </li>
        </ul>
      </Clause>

      <Clause title="Menores de edad">
        <p>
          La tienda es para mayores de edad. Si un menor la usa, debe ser con permiso y acompañamiento
          de sus padres o de quien responda por él.
        </p>
      </Clause>

      <Clause title="Cambios">
        <p>
          Si cambiamos algo importante, lo avisamos en la tienda antes de aplicarlo y actualizamos la
          fecha de arriba.
        </p>
      </Clause>
    </LegalPage>
  );
}
