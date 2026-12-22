import { DerseKatil } from "../baglanti";
import type { RandevuGorunumu } from "../randevu/api";
import { kisaTarihYaz } from "../../shared/tarih";
import type { HakOzeti } from "./model";

export function SiradakiKatil({ r, tam }: { r: RandevuGorunumu; tam?: boolean }) {
  if (!r.baglantiAcilisAt) return null;
  return <DerseKatil key={r.id} yol={`/randevularim/${encodeURIComponent(r.id)}/baglanti`} acilisAt={r.baglantiAcilisAt} bitisAt={r.bitisAt} gecersiz="randevularim" {...(tam ? { tam } : {})} />;
}

export function HakMetni({ hak }: { hak: HakOzeti }) {
  if (hak.ders === 0 && hak.telafi === 0) return <p className="an-hak">Kullanılabilir ders hakkınız yok. Paket almak için akademiyle görüşün.</p>;
  return (
    <p className="an-hak">
      {hak.ders > 0 && <><strong>{hak.ders}</strong> ders hakkınız{hak.telafi > 0 ? " ve " : " var."}</>}
      {hak.telafi > 0 && <><strong>{hak.telafi}</strong> telafi hakkınız var.</>}
      {hak.enYakinBitis && <span className="soluk"> İlk bitiş: {kisaTarihYaz(hak.enYakinBitis)}</span>}
    </p>
  );
}
