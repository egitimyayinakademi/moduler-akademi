import { Bildirim, Dugme, Girdi, Secim, Segment } from "../../ui";
import { usePaketler } from "./hooks";
import { TUR_SECENEKLERI } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const BOS_METNI = "Henüz paket yok. Önce bir paket tanımlayın; satış bu tanımlardan yapılır.";
export const BRANS_YOK_METNI = "Paket eklemek için önce Kurslar ve Branşlar ekranından bir branş ekleyin.";

/**
 * Form alanları iki yerleşimde aynı; kabuk (yan panel, alt sayfa) ve düğme düzeni görünümde.
 * Branş ve tür yalnız yeni pakette seçilir: hak eşleşmesi bu ikiliye dayanır (karar 23), değişecekse yeni paket açılır.
 */
export function PaketAlanlari({ tam }: { tam?: boolean }) {
  const k = usePaketler();
  const katman = k.katman;
  if (!katman) return null;
  const t = katman.taslak;
  const yeni = !katman.kayit;
  const bransAdi = k.gruplar.find((g) => g.brans?.id === t.bransId)?.bransAdi;
  return (
    <>
      <Girdi data-ilk-odak="" etiket="Paket adı" autoComplete="off" maxLength={80} value={t.ad} hata={katman.hatalar.ad} onChange={(e) => k.alanYaz("ad", e.target.value)} />
      {yeni ? (
        <>
          <Secim etiket="Branş" value={t.bransId} hata={katman.hatalar.bransId} onChange={(e) => k.alanYaz("bransId", e.target.value)}
            secenekler={k.aktifBranslar.map((b) => ({ deger: b.id, metin: b.ad }))} />
          <div className="alan">
            <span className="alan-baslik">Tür</span>
            <Segment etiket="Tür" tam={!!tam} secenekler={TUR_SECENEKLERI} deger={t.tur} degistir={(d) => k.alanYaz("tur", d)} />
          </div>
        </>
      ) : (
        <p className="soluk">{bransAdi ?? "Branş"} · {t.tur === "grup" ? "Grup" : "Bireysel"}. Branş ve tür sonradan değişmez; farklıysa yeni paket tanımlayın.<br />Veri aktarımındaki paket kodu: <strong>{katman.kayit?.kod}</strong></p>
      )}
      <div className="p-cift">
        <Girdi etiket="Ders sayısı" inputMode="numeric" autoComplete="off" value={t.dersSayisi} hata={katman.hatalar.dersSayisi} onChange={(e) => k.alanYaz("dersSayisi", e.target.value)} />
        <Girdi etiket="Geçerlilik (gün)" inputMode="numeric" autoComplete="off" value={t.gecerlilikGun} hata={katman.hatalar.gecerlilikGun} onChange={(e) => k.alanYaz("gecerlilikGun", e.target.value)} />
      </div>
      <Girdi etiket="Liste fiyatı (₺)" inputMode="decimal" autoComplete="off" placeholder="4500" value={t.fiyat} hata={katman.hatalar.fiyat} onChange={(e) => k.alanYaz("fiyat", e.target.value)}
        aciklama="Fiyat ve ders sayısı değişirse daha önce satılan paketler etkilenmez." />
    </>
  );
}

export function FormHatasi() {
  const k = usePaketler();
  return k.yazmaHatasi ? <Bildirim ton="hata">{k.yazmaHatasi}</Bildirim> : null;
}

export const katmanBasligi = (yeni: boolean): string => (yeni ? "Paket ekle" : "Paketi düzenle");

export function KaydetDugmesi({ tam }: { tam?: boolean }) {
  const k = usePaketler();
  return <Dugme type="submit" tam={!!tam} disabled={!k.cevrimici} mesgul={k.kaydediliyor} mesgulMetni="Kaydediliyor…">Kaydet</Dugme>;
}
