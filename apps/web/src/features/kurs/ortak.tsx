import { Bildirim, Dugme, Girdi, IsaretListesi, Segment } from "../../ui";
import { useKurslar, type KursKatmani } from "./hooks";
import { SURE_SECENEKLERI, TUR_SECENEKLERI } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";

/**
 * Form alanları iki yerleşimde aynı; kabuk (yan panel, alt sayfa) ve eylem düğmesi görünümde.
 * `tam`: mobilde tam genişlik seçim, sayısal klavye.
 */
export function BransAlani({ katman }: { katman: Extract<KursKatmani, { tur: "brans" }> }) {
  const k = useKurslar();
  return <Girdi data-ilk-odak="" etiket="Branş adı" autoComplete="off" maxLength={120} value={katman.ad} hata={katman.hata} onChange={(e) => k.bransAdYaz(e.target.value)} />;
}

export function KursAlanlari({ katman, tam }: { katman: Extract<KursKatmani, { tur: "kurs" }>; tam?: boolean }) {
  const k = useKurslar();
  const t = katman.taslak;
  return (
    <>
      <Girdi data-ilk-odak="" etiket="Kurs adı" autoComplete="off" maxLength={120} value={t.ad} hata={katman.hatalar.ad} onChange={(e) => k.kursYaz("ad", e.target.value)} />
      <div className="alan">
        <span className="alan-baslik">Tür</span>
        <Segment etiket="Tür" tam={!!tam} secenekler={TUR_SECENEKLERI} deger={t.tur} degistir={(d) => k.kursYaz("tur", d)} />
      </div>
      <div className="alan">
        <span className="alan-baslik">Süre</span>
        <Segment etiket="Süre" tam={!!tam} secenekler={SURE_SECENEKLERI} deger={t.sureDk} degistir={(d) => k.kursYaz("sureDk", d)} />
      </div>
      {t.tur === "grup" ? (
        <div className="k-kontenjan">
          <Girdi etiket="En az kişi" inputMode="numeric" autoComplete="off" value={t.min} hata={katman.hatalar.min} onChange={(e) => k.kursYaz("min", e.target.value)} />
          <Girdi etiket="En çok kişi" inputMode="numeric" autoComplete="off" value={t.max} hata={katman.hatalar.max} onChange={(e) => k.kursYaz("max", e.target.value)} />
        </div>
      ) : (
        <p className="soluk">Bireysel derste kontenjan 1 kişidir.</p>
      )}
      <p className="soluk">Bu değerler yeni dersin başlangıç değeridir; açılmış dersler değişmez.</p>
    </>
  );
}

export function AtamaListesi({ katman }: { katman: Extract<KursKatmani, { tur: "atama" }> }) {
  const k = useKurslar();
  return (
    <IsaretListesi
      etiket="Bu branşı verebilecek öğretmenler"
      aramaEsik={0}
      bosMetni="Henüz aktif öğretmen yok. Önce Öğretmenler ekranından ekleyin."
      secenekler={k.atanabilir.map((o) => ({ id: o.id, metin: o.adSoyad, alt: o.branslar.map((b) => b.ad).join(", ") }))}
      secili={katman.secili}
      degistir={k.atamaDegistir}
    />
  );
}

export function FormHatasi() {
  const k = useKurslar();
  return k.yazmaHatasi ? <Bildirim ton="hata">{k.yazmaHatasi}</Bildirim> : null;
}

export function katmanBasligi(k: KursKatmani): string {
  if (k.tur === "brans") return k.kayit ? "Branşı düzenle" : "Branş ekle";
  if (k.tur === "kurs") return k.kayit ? "Kursu düzenle" : "Kurs ekle";
  return "Öğretmen ata";
}

export function KaydetDugmesi({ tam }: { tam?: boolean }) {
  const k = useKurslar();
  return <Dugme type="submit" tam={!!tam} disabled={!k.cevrimici} mesgul={k.kaydediliyor} mesgulMetni="Kaydediliyor…">Kaydet</Dugme>;
}
