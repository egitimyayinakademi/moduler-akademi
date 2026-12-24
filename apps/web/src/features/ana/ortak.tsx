import { DerseKatil } from "../baglanti";
import type { RandevuGorunumu } from "../randevu/api";

export function SiradakiKatil({ r, tam }: { r: RandevuGorunumu; tam?: boolean }) {
  if (!r.baglantiAcilisAt) return null;
  return <DerseKatil key={r.id} yol={`/randevularim/${encodeURIComponent(r.id)}/baglanti`} acilisAt={r.baglantiAcilisAt} bitisAt={r.bitisAt} gecersiz="randevularim" {...(tam ? { tam } : {})} />;
}
