import { DUYURU_BASLIK_EN_COK, DUYURU_METIN_EN_COK } from "@akademi/shared";
import { saatYaz, yilliTarihYaz } from "../../shared/tarih";
import { Bildirim, Bos, Dugme, Girdi, Hata, MetinAlani, OnayOzeti, Secim, Yukleniyor } from "../../ui";
import type { DuyuruGorunumu, DuyuruHedefi } from "./api";
import { useDuyuru } from "./hooks";

export const HEDEF_METNI: Record<DuyuruHedefi, string> = { herkes: "Herkes", ogrenciler: "Öğrenciler", veliler: "Veliler", ogretmenler: "Öğretmenler", kurs: "Bir kursun öğrencileri ve velileri" };
export const hedefYaz = (d: DuyuruGorunumu) => (d.hedef === "kurs" ? `${d.kursAd ?? "Kurs"} kursu` : HEDEF_METNI[d.hedef]);

export function Sonuc() {
  const o = useDuyuru();
  return o.sonuc ? <Bildirim ton="ok" kapat={o.sonucuKapat}>{o.sonuc}</Bildirim> : null;
}

export function DuyuruFormu({ tam }: { tam?: boolean }) {
  const o = useDuyuru();
  if (!o.form) return null;
  const f = o.form;
  const hedefler = (Object.keys(HEDEF_METNI) as DuyuruHedefi[]).filter((h) => h !== "kurs" || o.kursGorur);
  return (
    <form className="dy-form" noValidate onSubmit={(e) => { e.preventDefault(); void o.devam(); }}>
      <Secim etiket="Kime" value={f.hedef} secenekler={hedefler.map((h) => ({ deger: h, metin: HEDEF_METNI[h] }))} onChange={(e) => o.formYaz({ hedef: e.target.value as DuyuruHedefi })} />
      {f.hedef === "kurs" && <Secim etiket="Kurs" value={f.kursId} hata={o.hatalar.kursId} secenekler={[{ deger: "", metin: "Kurs seçin" }, ...o.kurslar.map((k) => ({ deger: k.id, metin: k.ad }))]} onChange={(e) => o.formYaz({ kursId: e.target.value })} />}
      <Girdi etiket="Başlık" autoComplete="off" maxLength={DUYURU_BASLIK_EN_COK} value={f.baslik} hata={o.hatalar.baslik} onChange={(e) => o.formYaz({ baslik: e.target.value })} />
      <MetinAlani etiket="Duyuru" rows={5} maxLength={DUYURU_METIN_EN_COK} value={f.metin} hata={o.hatalar.metin} aciklama={`${f.metin.length}/${DUYURU_METIN_EN_COK}. Uygulamadaki Bildirimler ekranında görünür.`} onChange={(e) => o.formYaz({ metin: e.target.value })} />
      {o.hata && o.onay === null && <Bildirim ton="hata">{o.hata}</Bildirim>}
      <div className="dk-eylem">
        <Dugme type="submit" tam={!!tam} disabled={!o.cevrimici} mesgul={o.sayiliyor} mesgulMetni="Hazırlanıyor…">Devam et</Dugme>
        <Dugme tur="metin" tam={!!tam} disabled={o.sayiliyor} onClick={o.kapat}>Vazgeç</Dugme>
      </div>
    </form>
  );
}

export function DuyuruOnayi({ kabuk }: { kabuk: "pencere" | "alt-sayfa" }) {
  const o = useDuyuru();
  if (o.onay === null || !o.form) return null;
  return (
    <OnayOzeti kabuk={kabuk} baslik="Duyuruyu gönder" onayMetni={`${o.onay} kişiye gönder`} onayla={() => void o.gonder()} vazgec={o.onayKapat} vazgecMetni="Geri dön" mesgul={o.gonderiliyor} mesgulMetni="Gönderiliyor…" hata={o.hata}>
      <p><strong>{o.form.baslik.trim()}</strong></p>
      <p className="od-metin">{o.form.metin.trim()}</p>
      <p>{o.onay} kişinin Bildirimler ekranına gider. Gönderilen duyuru geri alınamaz.</p>
    </OnayOzeti>
  );
}

export function Gecmis() {
  const o = useDuyuru();
  const l = o.liste;
  if (l.yukleniyor) return <Yukleniyor />;
  if (!l.veri) return <Hata tekrar={l.yenile}>Duyurular yüklenemedi.</Hata>;
  if (l.veri.length === 0) return <Bos baslik="Henüz duyuru yok">{o.gonderebilir ? "Tatil, saat değişikliği gibi haberleri buradan topluca bildirebilirsiniz." : "Gönderilen duyurular burada görünür."}</Bos>;
  return (
    <ul className="dy-liste" aria-label="Gönderilen duyurular">
      {l.veri.map((d) => (
        <li key={d.id}>
          <strong>{d.baslik}</strong>
          <p className="od-metin">{d.metin}</p>
          <p className="soluk">{hedefYaz(d)}, {d.aliciSayisi} kişi · {yilliTarihYaz(d.olusmaAt)} {saatYaz(d.olusmaAt)} · {d.gonderenAd}</p>
        </li>
      ))}
    </ul>
  );
}
