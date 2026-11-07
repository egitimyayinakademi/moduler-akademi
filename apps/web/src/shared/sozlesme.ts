import { ApiHata } from "./hata";

/** packages/shared şemalarının gereken kısmı: web zod'a doğrudan bağlanmaz. */
export interface Sema<T> {
  safeParse(veri: unknown): { success: true; data: T } | { success: false };
}

/** Biçim dışı yanıtta tahmin yürütülmez, genel hata verilir. */
export function coz<T>(sema: Sema<T>, veri: unknown): T {
  const s = sema.safeParse(veri);
  if (!s.success) throw new ApiHata("BILINMEYEN");
  return s.data;
}

/** `{ alan: [...] }` yanıtından listeyi şemayla okur. */
export function listeCoz<T>(sema: Sema<T>, veri: unknown, alan: string): T[] {
  const liste = veri && typeof veri === "object" ? (veri as Record<string, unknown>)[alan] : undefined;
  if (!Array.isArray(liste)) throw new ApiHata("BILINMEYEN");
  return liste.map((o) => coz(sema, o));
}
