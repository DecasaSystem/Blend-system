/** Lo que comparten el formulario de /contacto, su acción y la pestaña del equipo. */

export const MOTIVES = [
  "Pedido grande",
  "Catering o evento",
  "Trabajar con ustedes",
  "Otra cosa",
] as const;
export type Motive = (typeof MOTIVES)[number];

export const CONTACT_LIMITS = { name: 80, email: 160, phone: 40, body: 2000 };

export type ContactInput = {
  motive: string;
  name: string;
  email: string;
  phone: string;
  body: string;
};

export type ContactMessage = {
  id: string;
  motive: string;
  name: string;
  email: string;
  phone: string | null;
  body: string;
  createdAt: number;
  /** Cuándo se marcó como atendido y quién; nulo si sigue pendiente. */
  handledAt: number | null;
  handledBy: string | null;
};
