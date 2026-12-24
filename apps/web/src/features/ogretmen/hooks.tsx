import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useHassasIslem } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { surumCakismasiMi, yazmaHataMetni } from "../../shared/yazmaHatasi";
import { kursApi } from "../kurs/api";
import { personelApi } from "../personel/api";
import { davetBaglantisi, sifreBaglantisi } from "../personel/katalog";
import { ogretmenApi, type Ogretmen, type OgretmenAyrintisi } from "./api";
import { AD_METNI, adGecerli, BAGLANTI_METNI, baglantiGecerli, BOS_FORM, bransDenetle, EPOSTA_METNI, epostaGecerli, ekleGovdesi, kisiDenetle, TELEFON_METNI, telefonGecerli, type EkleFormu, type FormHatalari, type OgretmenIslemi } from "./model";

export type OgretmenPaneli =
  | { tur: "ekle"; adim: 1 | 2; form: EkleFormu; hatalar: FormHatalari }
  | { tur: "bilgi"; ogretmen: Ogretmen; adSoyad: string; sabitLink: string; hatalar: FormHatalari }
  | { tur: "iletisim"; ogretmen: Ogretmen; eposta: string; telefon: string; hatalar: FormHatalari }
  | { tur: "branslar"; ogretmen: Ogretmen; secili: string[]; hatalar: FormHatalari; hata?: string | undefined };

/** Tek seferlik bağlantı ve okunan iletişim yalnız bu bellekte: depolamaya, adrese, önbelleğe, konsola yazılmaz; ekran kapanınca silinir. */
export function useDavet() {
  const [davet, setDavet] = useState<{ adSoyad: string; baglanti: string; sifre: boolean } | null>(null);
  const [kopya, setKopya] = useState<"bos" | "tamam" | "hata">("bos");
  return {
    davet,
    kopya,
    goster: (adSoyad: string, belirtec: string) => {
      setKopya("bos");
      setDavet({ adSoyad, baglanti: davetBaglantisi(belirtec), sifre: false });
    },
    sifreGoster: (adSoyad: string, belirtec: string) => {
      setKopya("bos");
      setDavet({ adSoyad, baglanti: sifreBaglantisi(belirtec), sifre: true });
    },
    kopyala: async () => {
      if (!davet) return;
      try {
        await navigator.clipboard.writeText(davet.baglanti);
        setKopya("tamam");
      } catch {
        setKopya("hata");
      }
    },
    /** Mobil: sistemin paylaşım sayfası; yoksa kopyalar. Kişi vazgeçerse sessiz. */
    paylas: async () => {
      if (!davet) return;
      if (typeof navigator.share !== "function") {
        try {
          await navigator.clipboard.writeText(davet.baglanti);
          setKopya("tamam");
        } catch {
          setKopya("hata");
        }
        return;
      }
      try {
        await navigator.share({ url: davet.baglanti });
      } catch {
        /* Vazgeçildi ya da desteklenmedi: bağlantı ekranda kalır. */
      }
    },
    kapat: () => {
      setDavet(null);
      setKopya("bos");
    },
  };
}

/** Takvimdeki ders formundan açılınca: ekleme formu branşı seçili gelir, eklenen öğretmen çağırana bildirilir. */
export interface OgretmenSaglayiciOnerisi { ilkForm?: Partial<EkleFormu>; onEklendi?: (id: string | null) => void }

/** Görünümlerin üstünde yaşar: yerleşim değişince form ve tek seferlik bağlantı kaybolmaz. Liste adresten bağımsızdır, detay listeden okur (denetime yazmaz). */
function useOgretmenCekirdek({ ilkForm, onEklendi }: OgretmenSaglayiciOnerisi) {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const liste = useSorgu("ogretmenler", ogretmenApi.listele);
  const branslar = useSorgu("branslar", kursApi.branslar);
  const duzenlenebilir = izinVarMi(kullanici, "ogretmen.duzenle");
  const personelSecilebilir = izinVarMi(kullanici, "personel.duzenle");

  const [panel, setPanel] = useState<OgretmenPaneli | null>(ilkForm ? { tur: "ekle", adim: 1, form: { ...BOS_FORM, ...ilkForm }, hatalar: {} } : null);
  const [okuHatasi, setOkuHatasi] = useState<string | null>(null);
  const [iletisim, setIletisim] = useState<OgretmenAyrintisi | null>(null);
  const davet = useDavet();

  const kaynakMevcut = panel?.tur === "ekle" && panel.form.kaynak === "mevcut";
  const personel = useSorgu(kaynakMevcut && personelSecilebilir ? "personel" : null, () => personelApi.listele());
  const ogretmenKullanicilari = new Set((liste.veri ?? []).map((o) => o.kullaniciId));
  const secilebilirPersonel = (personel.veri ?? []).filter((p) => p.durum === "aktif" && p.id !== kullanici.id && !ogretmenKullanicilari.has(p.id));

  const akis = useHassasIslem<OgretmenIslemi>({
    yurut: async (i, gerekce) => {
      switch (i.tur) {
        case "ekle": {
          const { belirtec, id } = await ogretmenApi.ekle(ekleGovdesi(i.form, gerekce));
          setPanel(null);
          gecersizKil("ogretmenler");
          if (belirtec) davet.goster(i.ad, belirtec);
          onEklendi?.(id);
          return `${i.ad} eklendi.`;
        }
        case "bilgi":
          await ogretmenApi.guncelle(i.ogretmen.id, { adSoyad: i.adSoyad, ...(i.odaDegisti ? { sabitLink: i.sabitLink } : {}), surum: i.ogretmen.surum, gerekce });
          setPanel(null);
          gecersizKil("ogretmenler");
          return "Bilgiler güncellendi.";
        case "iletisim":
          await ogretmenApi.guncelle(i.ogretmen.id, { ...(i.eposta ? { eposta: i.eposta } : {}), ...(i.telefon ? { telefon: i.telefon } : {}), surum: i.ogretmen.surum, gerekce });
          setPanel(null);
          setIletisim(null);
          gecersizKil("ogretmenler");
          return "İletişim güncellendi. Kişi yeniden giriş yapmalı.";
        case "davet":
          davet.goster(i.ogretmen.adSoyad, await ogretmenApi.davetYenile(i.ogretmen.id, gerekce));
          return `${i.ogretmen.adSoyad} için yeni davet oluşturuldu.`;
        case "sifre":
          davet.sifreGoster(i.ogretmen.adSoyad, await ogretmenApi.sifreBaglantisi(i.ogretmen.id, gerekce));
          return `${i.ogretmen.adSoyad} için şifre yenileme bağlantısı oluşturuldu.`;
        case "pasif":
          await ogretmenApi.pasiflestir(i.ogretmen.id, gerekce);
          gecersizKil("ogretmenler");
          return `${i.ogretmen.adSoyad} pasifleştirildi.`;
      }
    },
    hataCevir: (e) => {
      if (surumCakismasiMi(e)) {
        gecersizKil("ogretmenler");
        setPanel(null);
        return { metin: yazmaHataMetni(e), kapat: true };
      }
      return { metin: yazmaHataMetni(e) };
    },
  });

  const bransYaz = useYazma(async (k: Extract<OgretmenPaneli, { tur: "branslar" }>) => {
    await ogretmenApi.branslarDegistir(k.ogretmen.id, { branslar: k.secili, surum: k.ogretmen.surum });
  }, { gecersiz: ["ogretmenler"] });

  const [okunuyor, setOkunuyor] = useState(false);

  /** Denetime yazılan okuma (karar 30): yalnız kişi düğmeye basınca. */
  async function ayrintiOku(o: Ogretmen): Promise<OgretmenAyrintisi | null> {
    setOkuHatasi(null);
    setOkunuyor(true);
    try {
      return await ogretmenApi.ayrinti(o.id);
    } catch (e) {
      setOkuHatasi(hataMetniDan(e));
      return null;
    } finally {
      setOkunuyor(false);
    }
  }

  function formYaz<A extends keyof EkleFormu>(alan: A, deger: EkleFormu[A]) {
    setPanel((p) => {
      if (p?.tur !== "ekle") return p;
      const { [alan as keyof FormHatalari]: _silinen, ...hatalar } = p.hatalar;
      return { ...p, form: { ...p.form, [alan]: deger }, hatalar };
    });
  }

  function ekleBaslat(form: EkleFormu) {
    const hazir = secilebilirPersonel.find((p) => p.id === form.kullaniciId);
    akis.baslat({ tur: "ekle", form, ad: form.kaynak === "mevcut" ? hazir?.adSoyad ?? "Seçilen kişi" : form.adSoyad.trim().replace(/\s+/g, " ") });
  }

  function bilgiDevam() {
    if (panel?.tur !== "bilgi") return;
    const hatalar: FormHatalari = {};
    if (!adGecerli(panel.adSoyad)) hatalar.adSoyad = AD_METNI;
    if (panel.sabitLink.trim() && !baglantiGecerli(panel.sabitLink.trim())) hatalar.sabitLink = BAGLANTI_METNI;
    if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
    const sabitLink = panel.sabitLink.trim() || null;
    akis.baslat({ tur: "bilgi", ogretmen: panel.ogretmen, adSoyad: panel.adSoyad.trim(), sabitLink, odaDegisti: !!sabitLink || panel.ogretmen.baglantiVar });
  }

  function iletisimDevam() {
    if (panel?.tur !== "iletisim") return;
    const eposta = panel.eposta.trim();
    const telefon = panel.telefon.trim();
    const hatalar: FormHatalari = {};
    if (!eposta && !telefon) hatalar.telefon = "Yeni telefon ya da yeni e-posta yazın.";
    if (eposta && !epostaGecerli(eposta)) hatalar.eposta = EPOSTA_METNI;
    if (telefon && !telefonGecerli(telefon)) hatalar.telefon = TELEFON_METNI;
    if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
    akis.baslat({ tur: "iletisim", ogretmen: panel.ogretmen, eposta, telefon });
  }

  return {
    kullaniciId: kullanici.id,
    duzenlenebilir,
    personelSecilebilir,
    sifreBaglantisi: izinVarMi(kullanici, "hesap.parola_baglantisi"),
    cevrimici,
    liste,
    baglantiYok: liste.baglantiYok || !cevrimici,
    aktifBranslar: (branslar.veri ?? []).filter((b) => b.aktif),
    secilebilirPersonel,
    personelYukleniyor: personel.yukleniyor,
    panel,
    panelKapat: () => {
      setPanel(null);
      bransYaz.niyetiBitir();
    },
    akis,
    davet,
    okunuyor,
    okuHatasi,
    iletisim,
    bulunan: (id: string | undefined) => liste.veri?.find((o) => o.id === id),
    kendiMi: (o: Ogretmen) => o.kullaniciId === kullanici.id,
    bransKaydediliyor: bransYaz.mesgul,

    ekleAc: () => {
      akis.setSonuc(null);
      setPanel({ tur: "ekle", adim: 1, form: BOS_FORM, hatalar: {} });
    },
    formYaz,
    bransSec: (id: string) =>
      setPanel((p) => {
        if (p?.tur === "ekle") {
          const { branslar: _s, ...hatalar } = p.hatalar;
          return { ...p, hatalar, form: { ...p.form, branslar: p.form.branslar.includes(id) ? p.form.branslar.filter((b) => b !== id) : [...p.form.branslar, id] } };
        }
        if (p?.tur === "branslar") {
          const { branslar: _s, ...hatalar } = p.hatalar;
          return { ...p, hatalar, hata: undefined, secili: p.secili.includes(id) ? p.secili.filter((b) => b !== id) : [...p.secili, id] };
        }
        return p;
      }),
    /** Mobil adım 1 -> 2. */
    kisiDevam: () => {
      if (panel?.tur !== "ekle") return;
      const hatalar = kisiDenetle(panel.form);
      setPanel(Object.keys(hatalar).length ? { ...panel, hatalar } : { ...panel, adim: 2, hatalar: {} });
    },
    adimGeri: () => setPanel((p) => (p?.tur === "ekle" && p.adim === 2 ? { ...p, adim: 1 } : null)),
    /** Web tek ekran ve mobil son adım: tüm alanlar denetlenir, sonra onay özeti. */
    ekleDevam: () => {
      if (panel?.tur !== "ekle") return;
      const hatalar = { ...kisiDenetle(panel.form), ...bransDenetle(panel.form) };
      if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
      ekleBaslat(panel.form);
    },

    bilgiAc: async (o: Ogretmen) => {
      akis.setSonuc(null);
      const a = await ayrintiOku(o);
      if (a) setPanel({ tur: "bilgi", ogretmen: o, adSoyad: a.adSoyad, sabitLink: a.sabitLink ?? "", hatalar: {} });
    },
    bilgiYaz: (alan: "adSoyad" | "sabitLink", deger: string) =>
      setPanel((p) => {
        if (p?.tur !== "bilgi") return p;
        const { [alan]: _s, ...hatalar } = p.hatalar;
        return { ...p, [alan]: deger, hatalar };
      }),
    bilgiDevam,

    iletisimAc: (o: Ogretmen) => {
      akis.setSonuc(null);
      setPanel({ tur: "iletisim", ogretmen: o, eposta: "", telefon: "", hatalar: {} });
    },
    iletisimYaz: (alan: "eposta" | "telefon", deger: string) =>
      setPanel((p) => {
        if (p?.tur !== "iletisim") return p;
        const { [alan]: _s, ...hatalar } = p.hatalar;
        return { ...p, [alan]: deger, hatalar };
      }),
    iletisimDevam,
    iletisimGoster: async (o: Ogretmen) => setIletisim(await ayrintiOku(o)),
    iletisimGizle: () => setIletisim(null),

    branslarAc: (o: Ogretmen) => {
      akis.setSonuc(null);
      setPanel({ tur: "branslar", ogretmen: o, secili: o.branslar.map((b) => b.id), hatalar: {} });
    },
    branslarKaydet: async () => {
      if (panel?.tur !== "branslar") return;
      if (panel.secili.length === 0) return setPanel({ ...panel, hatalar: { branslar: "En az bir branş seçin." } });
      try {
        await bransYaz.calistir(panel);
        setPanel(null);
        akis.setSonuc({ tamam: true, mesaj: "Branşlar güncellendi." });
      } catch (e) {
        if (surumCakismasiMi(e)) gecersizKil("ogretmenler");
        setPanel({ ...panel, hata: e instanceof ApiHata ? yazmaHataMetni(e) : hataMetniDan(e) });
      }
    },
  };
}

export type OgretmenCekirdek = ReturnType<typeof useOgretmenCekirdek>;

const Baglam = createContext<OgretmenCekirdek | null>(null);

export function OgretmenSaglayici({ children, ...oneri }: OgretmenSaglayiciOnerisi & { children: ReactNode }) {
  const deger = useOgretmenCekirdek(oneri);
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

/** Ders formunun içinden açılan ekleme: form, onay ve tek seferlik davet bağlantısı kapanınca biter. Bağlantı görülmeden ders formuna dönülmez. */
export function useEklemeBitince(kapat: () => void) {
  const o = useOgretmenler();
  const bitti = !o.panel && !o.akis.adim && !o.davet.davet;
  const son = useRef(kapat);
  useEffect(() => { son.current = kapat; });
  useEffect(() => { if (bitti) son.current(); }, [bitti]);
}

export function useOgretmenler(): OgretmenCekirdek {
  const o = useContext(Baglam);
  if (!o) throw new Error("OgretmenSaglayici eksik");
  return o;
}
