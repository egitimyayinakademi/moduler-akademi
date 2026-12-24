import { Bildirim, Dugme, Secim } from "../../ui";
import { DersDurumu } from "../../ui";
import { gunYaz } from "../../shared/tarih";
import { gosterimDurumu } from "../ders/ortak";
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

/** Süzgeç: branş ve kurs (tek liste), öğretmen, tür, durum. İstemcide uygulanır (liste zaten haftalık ve sunucuda süzülmüş izinle). */
export function Suzgec({ tam }: { tam?: boolean }) {
  const t = useTakvim();
  return (
    <div className={tam ? "tk-suzgec tk-suzgec-tam" : "tk-suzgec"}>
      <Secim
        etiket="Kurs" value={t.filtre.kurs} onChange={(e) => t.filtreYaz({ kurs: e.target.value })}
        secenekler={[{ deger: "", metin: "Tüm kurslar" }, ...t.kursSecenekleri.flatMap((x) => [{ deger: `b:${x.brans.id}`, metin: `${x.brans.ad} (tüm branş)` }, ...x.kurslar.map((k) => ({ deger: `k:${k.id}`, metin: `\u2003${k.ad}` }))])]}
      />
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
