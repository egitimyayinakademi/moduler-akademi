import { DerseKatil } from "../baglanti";
import { EksikKisi } from "../randevu/EksikKisi";
import type { RandevuGorunumu } from "../randevu/api";

export function SiradakiKatil({ r, tam }: { r: RandevuGorunumu; tam?: boolean }) {
  return <><EksikKisi n={r.eksikKisi} />{r.baglantiAcilisAt && <DerseKatil key={r.id} yol={`/randevularim/${encodeURIComponent(r.id)}/baglanti`} acilisAt={r.baglantiAcilisAt} bitisAt={r.bitisAt} gecersiz="randevularim" {...(tam ? { tam } : {})} />}</>;
}
