import { useState, type FormEvent } from "react";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { gecersizKil, useCevrimici, useSorgu } from "../../shared/sorgu";
import { surumCakismasiMi, yazmaHataMetni } from "../../shared/yazmaHatasi";
import { FINANS_AYAR_ANAHTARI, finansAyarApi, type FinansAyarAnahtari } from "./api";

export const ONAY_BASLIGI = "Ödemeyi ikinci kişi onaylar";
export const ONAY_ACIKLAMASI = "Açıkken satışı kaydeden kişi aynı ödemeyi onaylayamaz. Tek yöneticiyle çalışıyorsanız kapatın.";
export const TAVAN_BASLIGI = "En yüksek indirim";
export const TAVAN_ACIKLAMASI = "Satışta liste fiyatına göre yapılabilecek en yüksek indirim.";

export interface FinansAyarIslemi { anahtar: FinansAyarAnahtari; once: number; deger: number; surum: number }

export function finansAyarOzeti(i: FinansAyarIslemi): IslemOzeti {
  if (i.anahtar === "satis.indirim_tavan_yuzde") {
    return { baslik: "İndirim sınırını değiştir", onayMetni: "Sınırı kaydet", satirlar: [`${TAVAN_BASLIGI}: %${i.once} yerine %${i.deger}`, "Kaydedilmiş satışlar değişmez."] };
  }
  return i.deger === 1
    ? { baslik: "İkinci kişi onayını aç", onayMetni: "Onayı aç", satirlar: ["Satışı kaydeden kişi aynı ödemeyi onaylayamaz.", "Bekleyen ödemeler için de hemen geçerli olur."] }
    : { baslik: "İkinci kişi onayını kapat", onayMetni: "Onayı kapat", satirlar: ["Satışı kaydeden kişi ödemeyi kendisi onaylayabilir.", "İade ve hak düzeltme yine iki farklı kişi ister."] };
}

/** Yüzde alanı: 0-100 tam sayı. Son söz sunucunundur. */
export function yuzdeCoz(ham: string): number | null {
  const t = ham.trim().replace(/^%/, "").trim();
  return /^\d{1,3}$/.test(t) && Number(t) <= 100 ? Number(t) : null;
}

/** Ayarlar içindeki satış ve ödeme kuralları bölümünün çekirdeği. Kaydetme gerekçe ve şifre ister (HassasAkis). */
export function useFinansAyari() {
  const kullanici = useOturum();
  const gorunur = izinVarMi(kullanici, "finans.goruntule");
  const cevrimici = useCevrimici();
  const kayit = useSorgu(gorunur ? FINANS_AYAR_ANAHTARI : null, finansAyarApi.getir);
  const [form, setForm] = useState<{ metin: string; hata?: string } | null>(null);
  const akis = useHassasIslem<FinansAyarIslemi>({
    yurut: async (i, gerekce) => {
      await finansAyarApi.kaydet(i.anahtar, { deger: i.deger, surum: i.surum, gerekce });
      setForm(null);
      gecersizKil(FINANS_AYAR_ANAHTARI);
      if (i.anahtar === "satis.indirim_tavan_yuzde") return `En yüksek indirim %${i.deger} oldu.`;
      return i.deger === 1 ? "İkinci kişi onayı açıldı." : "İkinci kişi onayı kapatıldı.";
    },
    hataCevir: (e) => {
      if (!surumCakismasiMi(e)) return { metin: yazmaHataMetni(e) };
      gecersizKil(FINANS_AYAR_ANAHTARI);
      setForm(null);
      return { metin: yazmaHataMetni(e), kapat: true };
    },
  });
  const onay = kayit.veri?.["odeme.dort_goz"];
  const tavan = kayit.veri?.["satis.indirim_tavan_yuzde"];

  return {
    gorunur,
    duzenlenebilir: izinVarMi(kullanici, "ayar.duzenle"),
    cevrimici,
    kayit,
    akis,
    onayAcik: onay?.deger === 1,
    tavan: tavan?.deger,
    onayiDegistir: () => {
      if (onay) akis.baslat({ anahtar: "odeme.dort_goz", once: onay.deger, deger: onay.deger === 1 ? 0 : 1, surum: onay.surum });
    },
    form,
    tavaniAc: () => {
      if (!tavan) return;
      akis.setSonuc(null);
      setForm({ metin: String(tavan.deger) });
    },
    tavanYaz: (metin: string) => setForm({ metin }),
    formuKapat: () => setForm(null),
    tavanDevam: (olay: FormEvent) => {
      olay.preventDefault();
      if (!form || !tavan) return;
      const deger = yuzdeCoz(form.metin);
      if (deger === null) return setForm({ ...form, hata: "0 ile 100 arasında tam sayı yazın." });
      if (deger === tavan.deger) return setForm(null);
      akis.baslat({ anahtar: "satis.indirim_tavan_yuzde", once: tavan.deger, deger, surum: tavan.surum });
    },
  };
}
export type FinansAyariCekirdek = ReturnType<typeof useFinansAyari>;
