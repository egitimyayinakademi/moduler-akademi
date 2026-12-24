import { Link } from "react-router";
import { Bildirim, Doluluk, Dugme, Secim } from "../../ui";
import { DersDurumu } from "../../ui";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { gosterimDurumu, SINIF_METNI, turMetni } from "../ders/ortak";
import type { OturumGorunumu } from "../ders/api";
import { useTakvim, type Gorunum } from "./hooks";

const ayBicimi = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
export const GORUNUMLER: readonly { deger: Gorunum; metin: string }[] = [{ deger: "gun", metin: "Gün" }, { deger: "hafta", metin: "Hafta" }, { deger: "ay", metin: "Ay" }];
export const BOS_AY = "Bu ay planlanmış ders yok.";
export const BOS_HAFTA = "Bu hafta planlanmış ders yok.";
export const BOS_GUN = "Bu gün ders yok.";
export const FILTRE_YOK = "Bu filtreye uyan ders yok.";
export const aralikBasligi = (odak: string, gorunum: Gorunum, gunler?: string[]) =>
  gorunum === "ay" ? ayBicimi.format(new Date(`${odak}T12:00:00Z`)) : gorunum === "gun" ? gunYaz(`${odak}T09:00:00+03:00`) : gunler && gunler.length > 0 ? `${gunYaz(`${gunler[0]}T09:00:00+03:00`)} - ${gunYaz(`${gunler.at(-1)}T09:00:00+03:00`)}` : odak;

/** Blok rengi: bitmiş ama tamamlanmamış ders yoklama bekler, yeşil kalmaz. */
export const renkDurumu = (o: OturumGorunumu, simdi = Date.now()) =>
  o.durum === "yayinda" && Date.parse(o.bitisAt) <= simdi && o.randevuSayisi > 0 ? "min_eksik" : gosterimDurumu(o, simdi);

export function Durum({ o }: { o: OturumGorunumu }) {
  return <DersDurumu durum={gosterimDurumu(o)} planDegisti={!!o.planDegistiAt && o.durum !== "iptal"} />;
}

/** Süzgeç: öğretmen, tür, durum. İstemcide uygulanır (liste zaten haftalık ve sunucuda süzülmüş izinle). */
export function Suzgec({ tam }: { tam?: boolean }) {
  const t = useTakvim();
  return (
    <div className={tam ? "tk-suzgec tk-suzgec-tam" : "tk-suzgec"}>
      <Secim etiket="Öğretmen" value={t.filtre.ogretmenId} secenekler={[{ deger: "", metin: "Tüm öğretmenler" }, ...t.ogretmenler.map((o) => ({ deger: o.id, metin: o.ad }))]} onChange={(e) => t.filtreYaz({ ogretmenId: e.target.value })} />
      <Secim etiket="Tür" value={t.filtre.tur} secenekler={[{ deger: "", metin: "Hepsi" }, { deger: "bireysel", metin: "Bireysel" }, { deger: "grup", metin: "Grup" }]} onChange={(e) => t.filtreYaz({ tur: e.target.value as "" | "bireysel" | "grup" })} />
      <Secim etiket="Durum" value={t.filtre.durum} secenekler={[{ deger: "", metin: "Hepsi" }, { deger: "taslak", metin: "Taslak" }, { deger: "yayinda", metin: "Yayında" }, { deger: "tamamlandi", metin: "Tamamlandı" }, { deger: "iptal", metin: "İptal" }]} onChange={(e) => t.filtreYaz({ durum: e.target.value })} />
      {t.filtreli && <Dugme tur="metin" tam={!!tam} onClick={t.filtreTemizle}>Filtreleri temizle</Dugme>}
    </div>
  );
}

export function Uyari() {
  const t = useTakvim();
  return (
    <>
      {t.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      {t.liste.veri?.kesildi && <p className="soluk">Liste kısaltıldı: aralığı daraltın.</p>}
    </>
  );
}

/** Ders ayrıntısı: zaman, öğretmen, doluluk, öğrenci adları (yaş sınıfıyla). Yönetim eylemleri Dersler ekranında. */
export function Ayrinti({ o }: { o: OturumGorunumu }) {
  const t = useTakvim();
  const l = t.randevular.veri;
  const aktif = (l ?? []).filter((r) => r.durum !== "iptal");
  return (
    <div className="tk-ayrinti">
      <dl className="ayrinti">
        <dt>Zaman</dt><dd>{gunYaz(o.baslangicAt)}, {saatYaz(o.baslangicAt)}-{saatYaz(o.bitisAt)}</dd>
        <dt>Öğretmen</dt><dd>{o.ogretmenAd}</dd>
        <dt>Tür</dt><dd>{turMetni(o.tur)} · {o.sureDk} dk</dd>
        <dt>Doluluk</dt><dd><Doluluk dolu={o.randevuSayisi} max={o.max} min={o.min} /></dd>
        <dt>Durum</dt><dd><Durum o={o} /></dd>
      </dl>
      <h3>Öğrenciler</h3>
      {t.randevular.yukleniyor && <p className="soluk">Yükleniyor…</p>}
      {l && aktif.length === 0 && <p className="soluk">Randevusu olan öğrenci yok.</p>}
      <ul className="dr-ogrenciler">{aktif.map((r) => <li key={r.id}><span><strong>{r.ogrenciAd}</strong> <span className="soluk">{SINIF_METNI[r.yasSinifi]}</span></span></li>)}</ul>
      <Link to="/dersler" className="dugme dugme-ikincil">Dersler'de yönet</Link>
    </div>
  );
}
