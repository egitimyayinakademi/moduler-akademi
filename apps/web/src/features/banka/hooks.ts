import { useState, type FormEvent } from "react";
import { ibanGecerliMi, ibanNormalize, ibanYaz } from "@akademi/shared";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { gecersizKil, useCevrimici, useSorgu } from "../../shared/sorgu";
import { surumCakismasiMi, yazmaHataMetni } from "../../shared/yazmaHatasi";
import { bankaApi, type BankaBilgisi } from "./api";

export type BankaIslemi = { banka: BankaBilgisi | null; surum: number };
interface Form { hesapSahibi: string; bankaAdi: string; iban: string; surum: number; hatalar: { hesapSahibi?: string; bankaAdi?: string; iban?: string } }
export type BankaAlani = "hesapSahibi" | "bankaAdi" | "iban";

export const bankaOzeti = (i: BankaIslemi): IslemOzeti =>
  i.banka
    ? { baslik: "Havale bilgilerini kaydet", onayMetni: "Bilgileri kaydet", satirlar: [`Hesap sahibi: ${i.banka.hesapSahibi}`, `Banka: ${i.banka.bankaAdi}`, `IBAN: ${ibanYaz(i.banka.iban)}`, "Öğrenciler havaleyi bu hesaba yapar. Kaydetmeden önce IBAN’ı banka belgenizle karşılaştırın."] }
    : { baslik: "Havale bilgilerini kaldır", onayMetni: "Bilgileri kaldır", satirlar: ["Öğrenciler hesap bilgisini göremez; akademiden istemeleri yazılır."] };

/** Ayarlar içindeki havale bilgisi bölümünün çekirdeği. Kaydetme gerekçe ve şifre ister (HassasAkis). */
export function useBankaAyari() {
  const kullanici = useOturum();
  const gorunur = izinVarMi(kullanici, "finans.goruntule");
  const cevrimici = useCevrimici();
  const kayit = useSorgu(gorunur ? "banka" : null, bankaApi.getir);
  const [form, setForm] = useState<Form | null>(null);
  const akis = useHassasIslem<BankaIslemi>({
    yurut: async (i, gerekce) => {
      await bankaApi.kaydet({ ...i, gerekce });
      setForm(null);
      gecersizKil("banka");
      return i.banka ? "Havale bilgileri kaydedildi." : "Havale bilgileri kaldırıldı.";
    },
    hataCevir: (e) => {
      if (!surumCakismasiMi(e)) return { metin: yazmaHataMetni(e) };
      gecersizKil("banka");
      setForm(null);
      return { metin: yazmaHataMetni(e), kapat: true };
    },
  });

  return {
    gorunur,
    duzenlenebilir: izinVarMi(kullanici, "ayar.duzenle"),
    cevrimici,
    kayit,
    akis,
    form,
    ac: () => {
      const k = kayit.veri;
      if (!k) return;
      akis.setSonuc(null);
      setForm({ hesapSahibi: k.banka?.hesapSahibi ?? "", bankaAdi: k.banka?.bankaAdi ?? "", iban: k.banka ? ibanYaz(k.banka.iban) : "", surum: k.surum, hatalar: {} });
    },
    kapat: () => setForm(null),
    yaz: (alan: BankaAlani, deger: string) =>
      setForm((f) => {
        if (!f) return f;
        const { [alan]: _s, ...hatalar } = f.hatalar;
        return { ...f, [alan]: deger, hatalar };
      }),
    devam: (olay: FormEvent) => {
      olay.preventDefault();
      if (!form) return;
      const banka = { hesapSahibi: form.hesapSahibi.trim(), bankaAdi: form.bankaAdi.trim(), iban: ibanNormalize(form.iban) };
      const hatalar: Form["hatalar"] = {};
      if (banka.hesapSahibi.length < 3) hatalar.hesapSahibi = "Hesap sahibinin adını ya da ticari unvanını yazın.";
      if (banka.bankaAdi.length < 2) hatalar.bankaAdi = "Banka adını yazın.";
      if (!ibanGecerliMi(banka.iban)) hatalar.iban = "IBAN geçerli değil. TR ile başlayan 26 karakteri kontrol edin.";
      if (Object.keys(hatalar).length) return setForm({ ...form, hatalar });
      akis.baslat({ banka, surum: form.surum });
    },
    kaldir: () => {
      if (kayit.veri) akis.baslat({ banka: null, surum: kayit.veri.surum });
    },
  };
}
export type BankaAyari = ReturnType<typeof useBankaAyari>;
