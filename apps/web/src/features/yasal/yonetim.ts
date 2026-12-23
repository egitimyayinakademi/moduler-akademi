import { useState, type FormEvent } from "react";
import { YASAL_METIN_EN_AZ, YASAL_METIN_EN_COK } from "@akademi/shared";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { yasalApi, type YasalMetinTuru } from "./api";

export const METIN_TURLERI: readonly { tur: YasalMetinTuru; baslik: string; bos: string; etki: string }[] = [
  { tur: "aydinlatma", baslik: "KVKK aydınlatma metni", bos: "Girilmedi. Öğrenci ve velilere hiçbir metin gösterilmiyor.", etki: "Giriş ekranında bağlantısı çıkar; öğrenci ve velilere yeni metin yeniden gösterilir." },
  { tur: "ders_kaydi_rizasi", baslik: "Ders kaydı izin metni", bos: "Girilmedi. Ders kaydı kapalı.", etki: "Daha önce verilen izinler geçersiz olur. Herkes yeni metni okuyup yeniden izin verene kadar derslerin kaydı izlenemez." },
];
export const turBul = (t: YasalMetinTuru) => METIN_TURLERI.find((x) => x.tur === t)!;

interface Islem { tur: YasalMetinTuru; metin: string; surum: number }
interface Form { tur: YasalMetinTuru; metin: string; surum: number; hata?: string }

export const yasalOzeti = (i: Islem): IslemOzeti => {
  const t = turBul(i.tur);
  return { baslik: `${t.baslik}: kaydet`, onayMetni: "Metni kaydet", satirlar: [`${i.metin.length.toLocaleString("tr-TR")} karakterlik metin yeni sürüm olarak kaydedilir. Eski sürüm silinmez.`, t.etki] };
};

/** Ayarlar > Yasal metinler. Kaydetmek gerekçe ve şifre ister; taslak yalnız bellektedir. */
export function useYasalMetinler() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const kayit = useSorgu(izinVarMi(kullanici, "ayar.goruntule") ? "yasal-yonetim" : null, yasalApi.yonetim);
  const [form, setForm] = useState<Form | null>(null);
  const akis = useHassasIslem<Islem>({
    yurut: async (i, gerekce) => {
      await yasalApi.kaydet(i.tur, { metin: i.metin, surum: i.surum, gerekce });
      setForm(null);
      gecersizKil("yasal-yonetim");
      gecersizKil("yasal-aydinlatma");
      return "Metin kaydedildi.";
    },
    // Başkası bu arada kaydettiyse form açık kalır: yazılan metin kaybolmaz, üstüne de yazılmaz.
    hataCevir: (e) => {
      if (e instanceof ApiHata && e.kod === "CAKISMA") {
        gecersizKil("yasal-yonetim");
        return { metin: "Bu metin az önce başka biri tarafından değiştirildi. Yazdığınızı kopyalayın, güncel metni açıp yeniden düzenleyin.", kapat: true };
      }
      return { metin: yazmaHataMetni(e) };
    },
  });
  return {
    gorunur: izinVarMi(kullanici, "ayar.goruntule"), duzenlenebilir: izinVarMi(kullanici, "ayar.duzenle"),
    cevrimici, kayit, form, akis,
    ac: (tur: YasalMetinTuru) => {
      if (!kayit.veri) return;
      const m = kayit.veri.metinler[tur];
      akis.setSonuc(null);
      setForm({ tur, metin: m?.metin ?? "", surum: m?.surum ?? 0 });
    },
    kapat: () => setForm(null),
    yaz: (metin: string) => setForm((f) => (f ? { tur: f.tur, surum: f.surum, metin } : f)),
    devam: (o: FormEvent) => {
      o.preventDefault();
      if (!form) return;
      const metin = form.metin.replace(/\r\n?/g, "\n").trim();
      if (metin.length < YASAL_METIN_EN_AZ) return setForm({ ...form, hata: "Metnin tamamını yapıştırın." });
      if (metin.length > YASAL_METIN_EN_COK) return setForm({ ...form, hata: `Metin en çok ${YASAL_METIN_EN_COK.toLocaleString("tr-TR")} karakter olabilir.` });
      if (kayit.veri?.metinler[form.tur]?.metin === metin) return setForm({ ...form, hata: "Metinde değişiklik yok." });
      akis.baslat({ tur: form.tur, metin, surum: form.surum });
    },
  };
}
export type YasalMetinler = ReturnType<typeof useYasalMetinler>;
