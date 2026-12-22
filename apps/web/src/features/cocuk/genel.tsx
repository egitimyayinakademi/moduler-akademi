import { Link } from "react-router";
import { sunucuSimdi } from "../../shared/api";
import { useSorgu } from "../../shared/sorgu";
import { gunBasligi, saatYaz } from "../../shared/tarih";
import { Hata, Yukleniyor } from "../../ui";
import { cocukApi, type CocukDersi, type CocukOdemesi, type CocukOzeti } from "./api";
import { odemeAcik, odemeGorunumu, paraYaz } from "./model";
import { CocukDerseKatil } from "./ortak";

/** Velinin dikkat etmesi gereken ödemeler: karar bekleyen ya da düzeltme istenen. Ödeme eylemleri Ödemeler ekranında. */
export const acikOdemeler = (o: readonly CocukOdemesi[]) => o.filter(odemeAcik);
export const siradakiDers = (d: readonly CocukDersi[], simdiMs: number) => d.find((x) => x.durum === "onaylandi" && Date.parse(x.bitisAt) > simdiMs);

function DersOzeti({ c, tam }: { c: CocukOzeti; tam: boolean }) {
  const s = useSorgu(`cocuk-program?id=${c.id}&kapsam=yaklasan`, (x) => cocukApi.program(c.id, "yaklasan", x));
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Program yüklenemedi.</Hata>;
  const d = siradakiDers(s.veri?.dersler ?? [], sunucuSimdi());
  const dersBul = c.randevuAlabilir && <Link to="/cocuk-ders-bul" state={{ cocukId: c.id }}>Ders bul</Link>;
  if (!d) return <><p className="soluk">Yaklaşan ders yok.</p>{dersBul}</>;
  return (
    <div className="cg-ders">
      <p><strong>{gunBasligi(d.baslangicAt, new Date(sunucuSimdi()))}, {saatYaz(d.baslangicAt)}-{saatYaz(d.bitisAt)}</strong></p>
      <p>{d.kursAd} · {d.ogretmenAd}</p>
      <CocukDerseKatil key={d.id} cocukId={c.id} d={d} tam={tam} />
      {dersBul}
    </div>
  );
}

function OdemeOzeti({ c }: { c: CocukOzeti }) {
  const s = useSorgu(`cocuk-odemeler?id=${c.id}`, (x) => cocukApi.odemeler(c.id, x));
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Ödemeler yüklenemedi.</Hata>;
  const acik = acikOdemeler(s.veri?.odemeler ?? []);
  if (acik.length === 0) return null;
  return <>{acik.map((o) => <p key={o.id}>{paraYaz(o.tutarKurus)} · {odemeGorunumu(o.durum).metin}. <Link to="/cocuk-odemeler">Ödemeler</Link></p>)}</>;
}

/** Veli açılışında çocuk başına bölüm. Çerçeveyi ve sütunları görünüm çizer. */
export function CocukBolumu({ c, tam }: { c: CocukOzeti; tam: boolean }) {
  return (
    <section className="cg-cocuk" aria-label={c.ad}>
      <h2>{c.ad}</h2>
      <DersOzeti c={c} tam={tam} />
      <OdemeOzeti c={c} />
    </section>
  );
}
