/** Las partes de la tienda que se editan en «Contenido», con dónde se ven. */
export const PARTS = [
  {
    id: "carrusel",
    label: "Carrusel",
    what: "Las pantallas grandes que pasan solas al abrir la tienda.",
    where: "Portada, arriba del todo",
    href: "/",
  },
  {
    id: "dia",
    label: "Del día",
    what: "Las tres ofertas de hoy, con el precio de cada medida.",
    where: "Portada",
    href: "/#del-dia",
  },
  {
    id: "menu",
    label: "Menú",
    what: "Las bebidas: nombre, foto, precio y si están agotadas.",
    where: "Página del menú",
    href: "/menu",
  },
  {
    id: "constructor",
    label: "Arma tu blend",
    what: "Las bases y los ingredientes con los que el cliente arma el suyo.",
    where: "Portada",
    href: "/#constructor",
  },
  {
    id: "precios",
    label: "Adicionales, extras y domicilio",
    what: "Lo que se le echa a la bebida, lo que va aparte, los tamaños de vaso y el envío.",
    where: "Ficha de cada bebida y pago",
    href: "/menu",
  },
  {
    id: "textos",
    label: "Textos",
    what: "Los títulos de cada sección, los pasos, los sellos y las preguntas.",
    where: "Portada, tiendas y contacto",
    href: "/",
  },
  {
    id: "tiendas",
    label: "Tiendas",
    what: "Cada sede: dirección, horario, teléfono y su punto en el mapa.",
    where: "Página de tiendas",
    href: "/tiendas",
  },
  {
    id: "marca",
    label: "Marca",
    what: "El logo, los datos de contacto y la cinta de mensajes de arriba.",
    where: "Todas las páginas",
    href: "/",
  },
] as const;

export type PartId = (typeof PARTS)[number]["id"];

export const partFrom = (value: string | null): PartId | null =>
  PARTS.find((p) => p.id === value)?.id ?? null;

/** Una pantalla del carrusel recién creada, a la que nadie le cambió el texto. */
export const isSampleSlide = (s: { title: string; accent: string }) =>
  s.title.trim() === "Título" && s.accent.trim() === "destacado";
