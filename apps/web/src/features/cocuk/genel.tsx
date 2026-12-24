import { Link } from "react-router";
import { izinVarMi, useOturum } from "../../app/oturum";
import { sunucuSimdi } from "../../shared/api";
import { useSorgu } from "../../shared/sorgu";
import { gunBasligi, kisaTarihYaz, saatYaz } from "../../shared/tarih";
import { Etiket, Hata, Yukleniyor } from "../../ui";
import { HakBlogu } from "../aranacak/HakBlogu";
import { EksikKisi } from "../randevu/EksikKisi";
import { OdevOzeti } from "../odev/OdevOzeti";
import { cocukApi, type CocukDersi, type CocukOdemesi, type CocukOzeti } from "./api";
import { katilimGorunumu, odemeAcik, odemeGorunumu, paraYaz } from "./model";
import { CocukDerseKatil } from "./ortak";

/** Velinin dikkat etmesi gereken ödemeler: karar bekleyen ya da düzeltme istenen. Ödeme eylemleri Ödemeler ekranında. */
export const acikOdemeler = (o: readonly CocukOdemesi[]) => o.filter(odemeAcik);
export const siradakiDers = (d: readonly CocukDersi[], simdiMs: number) => d.find((x) => x.durum === "onaylandi" && Date.parse(x.bitisAt) > simdiMs);
/** Yoklaması belli olan son dersler. Dakika yazılmaz: sistem gecikme süresini tutmaz. */
export const sonDersler = (d: readonly CocukDersi[], n = 5) => [...d].filter((x) => x.katilim !== null).sort((a, b) => b.baslangicAt.localeCompare(a.baslangicAt)).slice(0, n);

export function SiradakiDers({ c, tam }: { c: CocukOzeti; tam: boolean }) {
  const s = useSorgu(`cocuk-program?id=${c.id}&kapsam=yaklasan`, (x) => cocukApi.program(c.id, "yaklasan", x));
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Program yüklenemedi.</Hata>;
  const d = siradakiDers(s.veri?.dersler ?? [], sunucuSimdi());
  const dersBul = c.randevuAlabilir && <Link to="/cocuk-ders-bul" state={{ cocukId: c.id }}>Ders bul</Link>;
  if (!d) return <div className="cg-bos"><p>Yaklaşan ders yok.</p>{dersBul}</div>;
  return (
    <div className="og-siradaki">
      <span className="soluk">Sıradaki ders</span>
      <strong className="an-ders">{gunBasligi(d.baslangicAt, new Date(sunucuSimdi()))}, {saatYaz(d.baslangicAt)}</strong>
      <span>{d.kursAd} · {d.ogretmenAd}</span>
      <EksikKisi n={d.eksikKisi} />
      <CocukDerseKatil key={d.id} cocukId={c.id} d={d} tam={tam} />
      {dersBul}
    </div>
  );
}

/** "Dersleri düzenli gidiyor mu?" sorusunun yanıtı: son beş ders ve katılım. */
export function SonDersler({ c }: { c: CocukOzeti }) {
  const s = useSorgu(`cocuk-program?id=${c.id}&kapsam=gecmis`, (x) => cocukApi.program(c.id, "gecmis", x));
  const liste = sonDersler(s.veri?.dersler ?? []);
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Geçmiş dersler yüklenemedi.</Hata>;
  if (liste.length === 0) return null;
  return (
    <section className="cg-son" aria-label="Son dersler">
      <header><h2>Son dersler</h2><Link to="/cocuk-katilim" state={{ cocukId: c.id }}>Hepsi</Link></header>
      <ol>
        {liste.map((d) => {
          const k = katilimGorunumu(d);
          return <li key={d.id}><span className="soluk">{kisaTarihYaz(d.baslangicAt)}</span><span>{d.kursAd}</span><Etiket ton={k.ton}>{k.metin}</Etiket></li>;
        })}
      </ol>
    </section>
  );
}

/** Sayaç, varsa açık ödeme. Açık ödeme varken yeni paket istenmez: önce o tamamlanır. */
export function HakVeOdeme({ c, tam }: { c: CocukOzeti; tam: boolean }) {
  const odeyebilir = izinVarMi(useOturum(), "odeme.cocuk.yap") && c.odemeYapabilir;
  const s = useSorgu(`cocuk-odemeler?id=${c.id}`, (x) => cocukApi.odemeler(c.id, x));
  const acik = acikOdemeler(s.veri?.odemeler ?? []);
  return (
    <>
      <HakBlogu kalan={c.kalanHak} bitisAt={c.hakBitisAt} biten={c.bitenHak} haklar={c.haklar} iste={odeyebilir && !!s.veri && acik.length === 0} cocukId={c.id} tam={tam} />
      {s.hata && !s.veri && <Hata tekrar={s.yenile}>Ödemeler yüklenemedi.</Hata>}
      {acik.map((o) => <Link key={o.id} to="/cocuk-odemeler" state={{ cocukId: c.id }} className="an-odeme"><span>{paraYaz(o.tutarKurus)} · {odemeGorunumu(o.durum).metin}</span><span aria-hidden="true">›</span></Link>)}
    </>
  );
}

export function CocukOdevi({ c }: { c: CocukOzeti }) {
  return <OdevOzeti cocukId={c.id} yol="/cocuk-odevler" />;
}
