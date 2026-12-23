import { IADE_KURALLARI, iadeEdilebilirDers } from "@akademi/shared";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { useOturum } from "../../app/oturum";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { finansApi } from "../finans/api";
import { iadeApi, type IadeOnizlemeGorunumu } from "./api";
import { adetCoz, adetMetni, bankaRefHatasi, IZIN, istenenDersCoz, kayitAnahtari, kayitlariSirala, paraYaz, type Kayit } from "./model";

export const IADE_ANAHTARI = "iade-liste";
const DUZELTME_ANAHTARI = "iade-duzeltmeler";
const ONIZLEME_ANAHTARI = "iade-onizleme";

export type IadeIslemi =
  | { tur: "iade-talep"; ogrenciPaketiId: string; istenenDers: number | null; ad: string; onizleme: IadeOnizlemeGorunumu }
  | { tur: "duzeltme-talep"; ogrenciPaketiId: string; adet: number; ad: string }
  | { tur: "onayla" | "reddet" | "iptal"; k: Kayit; ad: string }
  | { tur: "tamamla"; k: Kayit; ad: string; ref: string };

const ozetSatiri = (k: Kayit, ad: string) => (k.tur === "iade" ? `${ad} · ${k.v.istenenDers} ders · ${paraYaz(k.v.hesapKurus)}` : `${ad} · ${adetMetni(k.v.adet)} ders`);

/** Her işlemin onay penceresi: ne olacağı, kimin göreceği. Tutar sunucunun hesabıdır; istemci tutar göndermez. */
export function islemOzeti(i: IadeIslemi): IslemOzeti {
  switch (i.tur) {
    case "iade-talep":
      return {
        baslik: "İade talebi aç",
        onayMetni: "Talebi aç",
        satirlar: [
          `${i.ad} · ${i.onizleme.iadeDers} ders · ${paraYaz(i.onizleme.iadeKurus)}`,
          "Hak şimdi düşmez, para gönderilmez. Başka bir yetkili onaylar, sonra Finans bankadan iade edip referansı girer.",
        ],
      };
    case "duzeltme-talep":
      return {
        baslik: "Hak düzeltme talebi aç",
        onayMetni: "Talebi aç",
        satirlar: [`${i.ad} · ${adetMetni(i.adet)} ders`, "Para etkisi yok. Başka bir yetkili onaylayınca hak defterine düzeltme satırı yazılır."],
      };
    case "onayla":
      return i.k.tur === "iade"
        ? { baslik: "İadeyi onayla", onayMetni: "Onayla", satirlar: [ozetSatiri(i.k, i.ad), "Hesap şimdi yeniden yapılır; talepten sonra değiştiyse onay reddedilir. Onaydan sonra Finans bankadan iade eder."] }
        : { baslik: "Düzeltmeyi onayla", onayMetni: "Onayla", satirlar: [ozetSatiri(i.k, i.ad), "Hak defterine düzeltme satırı yazılır. Kalan hak eksiye düşecekse onay reddedilir."] };
    case "reddet":
      return { baslik: i.k.tur === "iade" ? "İade talebini reddet" : "Düzeltmeyi reddet", onayMetni: "Reddet", satirlar: [ozetSatiri(i.k, i.ad), "Hak ve para değişmez. Gerekçe kayda yazılır."] };
    case "iptal":
      return { baslik: "Talebi iptal et", onayMetni: "İptal et", satirlar: [ozetSatiri(i.k, i.ad), "Talep kapanır; hak ve para değişmez."] };
    case "tamamla":
      return {
        baslik: "İade yapıldı",
        onayMetni: "Kaydı kapat",
        satirlar: [ozetSatiri(i.k, i.ad), `Banka referansı: ${i.ref}`, "Para bankadan gönderildiyse onaylayın. Hak düşer, ödeme “Kısmi/Tam iade” olur. Bu işlem geri alınmaz."],
      };
  }
}

/** Sunucu kuralları (0024 DEFINER işlevleri) için ekran metni. Tanınmayanlar ortak katalogdan. */
export function iadeHataMetni(e: unknown): string {
  if (e instanceof ApiHata) {
    const kural = e.parametreler.kural;
    if (kural === IADE_KURALLARI.hesapDegisti) return "Bu paketin kalan hakkı talepten sonra değişti. Talebi iptal edip güncel hesapla yeniden açın.";
    if (kural === IADE_KURALLARI.acikTalep) return "Bu pakette zaten açık bir iade talebi var.";
    if (kural === IADE_KURALLARI.dersAsimi) return "İstenen ders, iade edilebilir dersi aşıyor.";
    if (kural === IADE_KURALLARI.iadeyeUygunDegil) return "Bu paket iadeye uygun değil (telafi paketi, süresi dolmuş ya da iade edilecek ders kalmamış).";
    if (kural === IADE_KURALLARI.durumUygunDegil) return "Talebin durumu değişti. Liste yenilendi; tekrar bakın.";
    if (e.kod === "HAK_YOK") return "Bu düzeltme kalan hakkı eksiye düşürür; onaylanamaz.";
  }
  return yazmaHataMetni(e);
}

function useIadeCekirdek() {
  const kullanici = useOturum();
  const izinler = kullanici.izinler;
  const cevrimici = useCevrimici();
  const duzeltmeGorur = izinler.includes(IZIN.duzelt) || izinler.includes(IZIN.duzeltOnayla);
  const iadeler = useSorgu(IADE_ANAHTARI, iadeApi.iadeler);
  const duzeltmeler = useSorgu(duzeltmeGorur ? DUZELTME_ANAHTARI : null, iadeApi.duzeltmeler);
  const adlar = useSorgu("finans-ogrenciler", finansApi.ogrenciAdlari);
  const [seciliAnahtar, setSeciliAnahtar] = useState<string | null>(null);
  const [mod, setMod] = useState<"ayrinti" | "yeni-iade" | "yeni-duzeltme">("ayrinti");
  const [bankaRef, setBankaRef] = useState("");
  const [bankaRefHata, setBankaRefHata] = useState<string | undefined>();

  const { acik, kapali } = useMemo(() => kayitlariSirala(iadeler.veri ?? [], duzeltmeler.veri ?? []), [iadeler.veri, duzeltmeler.veri]);
  const hepsi = useMemo(() => [...acik, ...kapali], [acik, kapali]);
  const secili = hepsi.find((k) => kayitAnahtari(k) === seciliAnahtar) ?? acik[0] ?? null;
  const adDe = useCallback((ogrenciId: string) => adlar.veri?.[ogrenciId] ?? "Öğrenci", [adlar.veri]);

  // Seçili açık iadenin güncel hesabı: talepteki dondurulmuş önizlemeyle karşılaştırılır (sapma varsa onay sunucuda reddedilir).
  const canliIade = secili?.tur === "iade" && (secili.v.durum === "bekliyor" || secili.v.durum === "onaylandi") && izinler.includes(IZIN.iadeTalep) ? secili.v : null;
  const guncelHesap = useSorgu(
    canliIade ? `${ONIZLEME_ANAHTARI}/${canliIade.ogrenciPaketiId}:${canliIade.istenenDers}:${canliIade.id}` : null,
    (s) => iadeApi.onizle(canliIade!.ogrenciPaketiId, canliIade!.istenenDers, s),
  );

  const sec = useCallback((anahtar: string) => {
    setSeciliAnahtar(anahtar);
    setMod("ayrinti");
    setBankaRef("");
    setBankaRefHata(undefined);
  }, []);

  const yaz = useYazma(
    async (g: { islem: string; id: string; govde: Record<string, unknown> }, ek) => {
      const a = ek.basliklar["Idempotency-Key"] ?? "";
      const b = g.govde;
      switch (g.islem) {
        case "iade-talep": return iadeApi.iadeTalepEt(b as { ogrenciPaketiId: string; istenenDers?: number; gerekce: string }, a);
        case "duzeltme-talep": return iadeApi.duzeltmeTalepEt(b as { ogrenciPaketiId: string; adet: number; gerekce: string }, a);
        case "iade-onayla": return iadeApi.iadeOnayla(g.id, a);
        case "iade-reddet": return iadeApi.iadeReddet(g.id, String(b.gerekce), a);
        case "iade-iptal": return iadeApi.iadeIptal(g.id, a);
        case "iade-tamamla": return iadeApi.iadeTamamla(g.id, String(b.bankaReferansi), a);
        case "duzeltme-onayla": return iadeApi.duzeltmeOnayla(g.id, a);
        case "duzeltme-reddet": return iadeApi.duzeltmeReddet(g.id, String(b.gerekce), a);
        case "duzeltme-iptal": return iadeApi.duzeltmeIptal(g.id, a);
      }
      throw new Error("bilinmeyen_islem");
    },
    { idempotent: true },
  );

  function yenile() {
    gecersizKil(IADE_ANAHTARI);
    gecersizKil(DUZELTME_ANAHTARI);
    gecersizKil(ONIZLEME_ANAHTARI);
  }

  const hassas = useHassasIslem<IadeIslemi>({
    gerekceIster: (i) => i.tur === "iade-talep" || i.tur === "duzeltme-talep" || i.tur === "reddet",
    yurut: async (i, gerekce) => {
      if (i.tur === "iade-talep") {
        await yaz.calistir({ islem: i.tur, id: "", govde: { ogrenciPaketiId: i.ogrenciPaketiId, ...(i.istenenDers !== null ? { istenenDers: i.istenenDers } : {}), gerekce } });
        yenile();
        setMod("ayrinti");
        return "İade talebi açıldı. Başka bir yetkilinin onayını bekliyor.";
      }
      if (i.tur === "duzeltme-talep") {
        await yaz.calistir({ islem: i.tur, id: "", govde: { ogrenciPaketiId: i.ogrenciPaketiId, adet: i.adet, gerekce } });
        yenile();
        setMod("ayrinti");
        return "Hak düzeltme talebi açıldı. Başka bir yetkilinin onayını bekliyor.";
      }
      const on = i.k.tur === "iade" ? "iade" : "duzeltme";
      const govde = i.tur === "reddet" ? { gerekce } : i.tur === "tamamla" ? { bankaReferansi: i.ref } : {};
      await yaz.calistir({ islem: `${on}-${i.tur}`, id: i.k.v.id, govde });
      yenile();
      if (i.tur === "tamamla") { setBankaRef(""); return "İade kaydı kapandı. Hak düştü, ödeme durumu güncellendi."; }
      if (i.tur === "onayla") return i.k.tur === "iade" ? "İade onaylandı. Sırada banka işlemi var." : "Düzeltme onaylandı, hak defterine yazıldı.";
      return i.tur === "reddet" ? "Talep reddedildi." : "Talep iptal edildi.";
    },
    hataCevir: (e) => {
      const metin = iadeHataMetni(e);
      // Kayıt başkasınca değiştiyse pencere kapanır, liste yenilenir; kullanıcı yeni durumu görür.
      const bayat = e instanceof ApiHata && (e.kod === "CAKISMA" || e.parametreler.kural === IADE_KURALLARI.durumUygunDegil);
      if (bayat) yenile();
      return { metin, kapat: bayat };
    },
  });

  function tamamlaBaslat(k: Kayit) {
    const h = bankaRefHatasi(bankaRef);
    setBankaRefHata(h);
    if (h) return;
    hassas.baslat({ tur: "tamamla", k, ad: adDe(k.v.ogrenciId), ref: bankaRef.trim().replace(/\s+/g, " ") });
  }

  return {
    kullaniciId: kullanici.id,
    izinler,
    cevrimici,
    duzeltmeGorur,
    yukleniyor: iadeler.yukleniyor || (duzeltmeGorur && duzeltmeler.yukleniyor),
    hata: (!iadeler.veri && iadeler.hata) || (duzeltmeGorur && !duzeltmeler.veri && duzeltmeler.hata) || null,
    baglantiYok: iadeler.baglantiYok || !cevrimici,
    yenile: () => { iadeler.yenile(); duzeltmeler.yenile(); },
    acik,
    kapali,
    secili,
    sec,
    adDe,
    adlar: adlar.veri ?? {},
    guncelHesap: guncelHesap.veri,
    mod,
    setMod,
    bankaRef,
    setBankaRef: (d: string) => { setBankaRef(d); setBankaRefHata(undefined); },
    bankaRefHata,
    tamamlaBaslat,
    hassas,
  };
}

export type IadeCekirdek = ReturnType<typeof useIadeCekirdek>;
const Baglam = createContext<IadeCekirdek | null>(null);

export function IadeSaglayici({ children }: { children: ReactNode }) {
  const deger = useIadeCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useIade(): IadeCekirdek {
  const k = useContext(Baglam);
  if (!k) throw new Error("IadeSaglayici eksik");
  return k;
}

/** Yeni talep formu: öğrenci → paket → (iade: ders sayısı + canlı önizleme | düzeltme: adet). Gerekçe ve şifre onayı ortak akışta. */
export function useYeniTalep(tur: "iade" | "duzeltme") {
  const k = useIade();
  const [ogrenciId, setOgrenciId] = useState("");
  const [paketId, setPaketId] = useState("");
  const [istenenHam, setIstenenHam] = useState("");
  const [adetHam, setAdetHam] = useState("");
  const [denendi, setDenendi] = useState(false);

  const paketler = useSorgu(ogrenciId ? `iade-paketler/${ogrenciId}` : null, (s) => iadeApi.paketler(ogrenciId, s));
  const tamOnizleme = useSorgu(paketId ? `${ONIZLEME_ANAHTARI}/${paketId}:tum` : null, (s) => iadeApi.onizle(paketId, null, s));
  const enCok = tamOnizleme.veri ? iadeEdilebilirDers(tamOnizleme.veri) : 0;
  const istenen = istenenDersCoz(istenenHam, Math.max(1, enCok));
  const kismi = tur === "iade" && istenen.deger !== null && istenen.deger !== enCok;
  const kismiOnizleme = useSorgu(paketId && kismi ? `${ONIZLEME_ANAHTARI}/${paketId}:${istenen.deger}` : null, (s) => iadeApi.onizle(paketId, istenen.deger, s));
  const onizleme = kismi ? kismiOnizleme.veri : tamOnizleme.veri;
  const adet = adetCoz(adetHam);
  const adetUyari = adet.deger !== null && adet.deger < 0 && tamOnizleme.veri && Math.abs(adet.deger) > tamOnizleme.veri.kullanilmayanDers
    ? "Düşülen ders kalan haktan fazla görünüyor; onayda reddedilebilir." : undefined;

  const iadeEngeli = !paketId ? "Önce paket seçin."
    : tamOnizleme.hata ? iadeHataMetni(tamOnizleme.hata)
    : tamOnizleme.veri && enCok < 1 ? "Bu pakette iade edilebilecek ders kalmamış."
    : null;

  function gonder() {
    setDenendi(true);
    if (!paketId) return;
    const ad = k.adDe(ogrenciId);
    if (tur === "iade") {
      if (iadeEngeli || istenen.hata || !onizleme) return;
      k.hassas.baslat({ tur: "iade-talep", ogrenciPaketiId: paketId, istenenDers: istenen.deger, ad, onizleme });
    } else {
      if (adet.deger === null) return;
      k.hassas.baslat({ tur: "duzeltme-talep", ogrenciPaketiId: paketId, adet: adet.deger, ad });
    }
  }

  return {
    tur,
    ogrenciler: Object.entries(k.adlar).map(([id, ad]) => ({ deger: id, metin: ad })).sort((a, b) => a.metin.localeCompare(b.metin, "tr")),
    ogrenciId,
    ogrenciSec: (id: string) => { setOgrenciId(id); setPaketId(""); setIstenenHam(""); setDenendi(false); },
    paketler: paketler.veri ?? [],
    paketYukleniyor: paketler.yukleniyor,
    paketId,
    paketSec: (id: string) => { setPaketId(id); setIstenenHam(""); },
    istenenHam,
    setIstenenHam,
    istenenHata: denendi || istenenHam ? istenen.hata : undefined,
    adetHam,
    setAdetHam,
    adetHata: denendi ? adet.hata : undefined,
    adetUyari,
    onizleme,
    tamOnizleme: tamOnizleme.veri,
    iadeEngeli: denendi || paketId ? iadeEngeli : null,
    gonder,
    vazgec: () => k.setMod("ayrinti"),
  };
}
