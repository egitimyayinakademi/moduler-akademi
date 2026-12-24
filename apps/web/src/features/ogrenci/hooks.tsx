import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { bugunTR, type OgrenciSuzgeci } from "@akademi/shared";
import { useHassasIslem } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { useDavet } from "../ogretmen/hooks";
import { ogrenciApi, type OgrenciSatiri } from "./api";
import {
  BOS_FORM, BOS_VELI, dogumGecerli, DOGUM_METNI, EPOSTA_METNI, epostaGecerli, islemOzeti, kayitGovdesi, kisiDenetle, kvkkDenetle, KVKK_METNI, TELEFON_METNI, telefonGecerli,
  tumDenetle, veliFormuDenetle, veliGirdisi, type EkleFormu, type FormHatalari, type OgrenciIslemi, type VeliFormu,
  SUZGECLER,
} from "./model";

export { islemOzeti };

export type OgrenciPaneli =
  | { tur: "ekle"; adim: 1 | 2; form: EkleFormu; hatalar: FormHatalari; hata?: string | undefined; yinelenen: boolean }
  | { tur: "iletisim"; ogrenci: OgrenciSatiri; eposta: string; telefon: string; hatalar: FormHatalari; kodHedefiDegisir: boolean }
  | { tur: "dogum"; ogrenci: OgrenciSatiri; dogumTarihi: string; hatalar: FormHatalari }
  | { tur: "veli"; ogrenci: OgrenciSatiri; form: VeliFormu; gerekce: string; hatalar: FormHatalari; hata?: string | undefined }
  | { tur: "veliTel"; veli: { veliId: string; adSoyad: string }; telefon: string; hatalar: FormHatalari }
  | { tur: "hesap"; ogrenci: OgrenciSatiri; eposta: string; telefon: string; kvkk: boolean; hatalar: FormHatalari }
  | { tur: "veliDavet"; veli: { veliId: string; adSoyad: string }; epostaVar: boolean; eposta: string; hatalar: FormHatalari };

/** Yan panel (web) ve alt sayfa (mobil) aynı başlığı ve gönderme düğmesini kullanır. */
export const PANEL_BASLIGI: Record<OgrenciPaneli["tur"], string> = {
  ekle: "Öğrenci ekle", iletisim: "İletişimi düzelt", dogum: "Doğum tarihini düzelt", veli: "İkinci veli ekle", veliTel: "Veli numarasını düzelt", hesap: "Giriş hesabı aç", veliDavet: "Veliyi davet et",
};

/** Görünümlerin üstünde yaşar: yerleşim değişince form ve tek seferlik davet bağlantısı kaybolmaz. Hiçbir şey depolamaya, adrese, konsola yazılmaz. */
function useOgrenciCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const duzenlenebilir = izinVarMi(kullanici, "ogrenci.duzenle");
  const tam = izinVarMi(kullanici, "ogrenci.tam");
  const baglanti = izinVarMi(kullanici, "veli.baglanti");

  const [arama, setArama] = useState("");
  const [uygulanan, setUygulanan] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setUygulanan(arama.trim()), 250);
    return () => clearTimeout(t);
  }, [arama]);
  const [suzgec, setSuzgec] = useState<OgrenciSuzgeci | null>(null);
  const odemeGorur = izinVarMi(kullanici, "finans.goruntule");
  const liste = useSorgu(`ogrenciler?ara=${uygulanan}&suzgec=${suzgec ?? ""}`, (s) => ogrenciApi.hakListesi(uygulanan, suzgec, s));
  const isKalemleri = useSorgu(duzenlenebilir ? "ogrenciler/is-kalemleri" : null, (s) => ogrenciApi.isKalemleri(s));

  const [panel, setPanel] = useState<OgrenciPaneli | null>(null);
  const davet = useDavet();
  const [araniyor, setAraniyor] = useState(false);

  const kayit = useYazma(async (g: { form: EkleFormu; yinelenenOnay: boolean }) => ogrenciApi.kaydet(kayitGovdesi(g.form, g.yinelenenOnay)));
  const veliYaz = useYazma(async (g: { id: string; form: VeliFormu; gerekce: string }) => ogrenciApi.veliEkle(g.id, veliGirdisi(g.form, g.gerekce)), { gecersiz: ["ogrenciler"] });

  const akis = useHassasIslem<OgrenciIslemi>({
    yurut: async (i, gerekce) => {
      switch (i.tur) {
        case "iletisim":
          await ogrenciApi.iletisim(i.ogrenci.id, { ...(i.eposta ? { eposta: i.eposta } : {}), ...(i.telefon ? { telefon: i.telefon } : {}), gerekce });
          setPanel(null);
          gecersizKil("ogrenciler");
          return "İletişim güncellendi. Kişi yeniden giriş yapmalı.";
        case "dogum":
          await ogrenciApi.dogumTarihi(i.ogrenci.id, { dogumTarihi: i.dogumTarihi, gerekce });
          setPanel(null);
          gecersizKil("ogrenciler");
          return "Doğum tarihi güncellendi.";
        case "davet":
          davet.goster(i.ogrenci.adSoyad, await ogrenciApi.davetYenile(i.ogrenci.id));
          return `${i.ogrenci.adSoyad} için yeni davet oluşturuldu.`;
        case "hesap": {
          const b = await ogrenciApi.hesapAc(i.ogrenci.id, { eposta: i.eposta, ...(i.telefon ? { telefon: i.telefon } : {}), kvkkOnay: true, kvkkTarihi: bugunTR(), gerekce });
          setPanel(null);
          gecersizKil("ogrenciler");
          davet.goster(i.ogrenci.adSoyad, b);
          return `${i.ogrenci.adSoyad} için giriş hesabı açıldı.`;
        }
        case "veliDavet": {
          const b = await ogrenciApi.veliDavet(i.veli.veliId, { ...(i.eposta ? { eposta: i.eposta } : {}), gerekce });
          setPanel(null);
          gecersizKil("ogrenciler");
          davet.goster(i.veli.adSoyad, b);
          return `${i.veli.adSoyad} için davet bağlantısı oluşturuldu.`;
        }
        case "sifre":
          davet.sifreGoster(i.ogrenci.adSoyad, await ogrenciApi.sifreBaglantisi(i.ogrenci.id, gerekce));
          return `${i.ogrenci.adSoyad} için şifre yenileme bağlantısı oluşturuldu.`;
        case "veliSifre":
          davet.sifreGoster(i.veli.adSoyad, await ogrenciApi.veliSifreBaglantisi(i.veli.veliId, gerekce));
          return `${i.veli.adSoyad} için şifre yenileme bağlantısı oluşturuldu.`;
        case "birincil":
          await ogrenciApi.birincilYap(i.ogrenci.id, i.veli.veliId, gerekce);
          gecersizKil("ogrenciler");
          return `${i.veli.adSoyad} birincil veli oldu. Öğrencinin oturumları kapandı.`;
        case "kapat":
          await ogrenciApi.bagKapat(i.ogrenci.id, i.veli.veliId, gerekce);
          gecersizKil("ogrenciler");
          return "Veli bağı kapandı.";
        case "veliTel":
          await ogrenciApi.veliTelefon(i.veli.veliId, { telefon: i.telefon, gerekce });
          setPanel(null);
          gecersizKil("ogrenciler");
          gecersizKil("veliler");
          return "Veli numarası güncellendi. Etkilenen öğrencilerin oturumları kapandı.";
      }
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
  });

  const formYaz = <A extends keyof EkleFormu>(alan: A, deger: EkleFormu[A]) =>
    setPanel((p) => {
      if (p?.tur !== "ekle") return p;
      const { [alan as keyof FormHatalari]: _s, ...hatalar } = p.hatalar;
      return { ...p, form: { ...p.form, [alan]: deger }, hatalar, hata: undefined, yinelenen: alan === "adSoyad" || alan === "dogumTarihi" ? false : p.yinelenen };
    });

  /** Veli alanları iki yerde yaşar: kayıt formunun içinde ve ikinci veli paneli. */
  const veliYaz2 = (degis: (v: VeliFormu) => VeliFormu) =>
    setPanel((p) => {
      if (p?.tur === "ekle") return { ...p, form: { ...p.form, veli: degis(p.form.veli) }, hatalar: { ...p.hatalar, veli: undefined, veliAd: undefined, veliTelefon: undefined, veliEposta: undefined } };
      if (p?.tur === "veli") return { ...p, form: degis(p.form), hatalar: {}, hata: undefined };
      return p;
    });

  async function veliAra() {
    const v = panel?.tur === "ekle" ? panel.form.veli : panel?.tur === "veli" ? panel.form : null;
    if (!v) return;
    if (!telefonGecerli(v.arama)) {
      const hatalar = { veliTelefon: TELEFON_METNI };
      setPanel((p) => (p?.tur === "ekle" || p?.tur === "veli" ? { ...p, hatalar: { ...p.hatalar, ...hatalar } } : p));
      return;
    }
    setAraniyor(true);
    try {
      const s = await ogrenciApi.veliAra(v.arama.trim());
      veliYaz2((x) => ({ ...x, teyit: false, bulunan: s.bulundu && s.veliId && s.maskeliAd ? { veliId: s.veliId, maskeliAd: s.maskeliAd } : null, bulunamadi: !s.bulundu, telefon: s.bulundu ? "" : x.arama }));
    } catch (e) {
      setPanel((p) => (p?.tur === "ekle" || p?.tur === "veli" ? { ...p, hatalar: { ...p.hatalar, veli: hataMetniDan(e) } } : p));
    } finally {
      setAraniyor(false);
    }
  }

  async function ekleGonder(yinelenenOnay = false) {
    if (panel?.tur !== "ekle") return;
    const hatalar = tumDenetle(panel.form);
    if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
    try {
      const s = await kayit.calistir({ form: panel.form, yinelenenOnay });
      setPanel(null);
      gecersizKil("ogrenciler");
      if (s.davetBelirteci) davet.goster(s.ogrenci.adSoyad, s.davetBelirteci);
      akis.setSonuc({ tamam: true, mesaj: "Öğrenci kaydedildi. Randevu ve paket ayrı yapılır." });
    } catch (e) {
      if (e instanceof ApiHata && e.parametreler.kural === "YINELENEN_KAYIT") {
        setPanel({ ...panel, yinelenen: true, hata: yazmaHataMetni(e) });
        return;
      }
      setPanel({ ...panel, hata: yazmaHataMetni(e) });
    }
  }

  async function veliEkleGonder() {
    if (panel?.tur !== "veli") return;
    const hatalar: FormHatalari = veliFormuDenetle(panel.form);
    if (panel.gerekce.trim().length < 3) hatalar.gerekce = "Gerekçeyi en az 3 karakterle yazın.";
    if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
    try {
      await veliYaz.calistir({ id: panel.ogrenci.id, form: panel.form, gerekce: panel.gerekce.trim() });
      setPanel(null);
      akis.setSonuc({ tamam: true, mesaj: "Veli bağlandı." });
    } catch (e) {
      setPanel({ ...panel, hata: yazmaHataMetni(e) });
    }
  }

  return {
    duzenlenebilir, tam, baglanti, cevrimici,
    sifreBaglantisi: izinVarMi(kullanici, "hesap.parola_baglantisi"),
    liste, isKalemleri,
    arama, aramaYaz: setArama, suzgec, suzgecYaz: setSuzgec,
    suzgecler: SUZGECLER.filter((x) => x.deger !== "odeme" || odemeGorur),
    baglantiYok: liste.baglantiYok || !cevrimici,
    panel, akis, davet, araniyor,
    kayitMesgul: kayit.mesgul, veliMesgul: veliYaz.mesgul,
    panelKapat: () => {
      setPanel(null);
      kayit.niyetiBitir();
      veliYaz.niyetiBitir();
    },
    ekleAc: () => {
      akis.setSonuc(null);
      setPanel({ tur: "ekle", adim: 1, form: BOS_FORM, hatalar: {}, yinelenen: false });
    },
    formYaz, veliYaz: veliYaz2, veliAra, ekleGonder,
    /** Mobil adım 1 -> 2. */
    kisiDevam: () => {
      if (panel?.tur !== "ekle") return;
      const hatalar = kisiDenetle(panel.form);
      setPanel(Object.keys(hatalar).length ? { ...panel, hatalar } : { ...panel, adim: 2, hatalar: {} });
    },
    adimGeri: () => setPanel((p) => (p?.tur === "ekle" && p.adim === 2 ? { ...p, adim: 1 } : null)),
    kvkkDenetle: () => (panel?.tur === "ekle" ? kvkkDenetle(panel.form) : {}),

    iletisimAc: (o: OgrenciSatiri) => {
      akis.setSonuc(null);
      setPanel({ tur: "iletisim", ogrenci: o, eposta: "", telefon: "", hatalar: {}, kodHedefiDegisir: o.yasSinifi === "yas_13_17" });
    },
    iletisimYaz: (alan: "eposta" | "telefon", deger: string) =>
      setPanel((p) => {
        if (p?.tur !== "iletisim") return p;
        const { [alan]: _s, ...hatalar } = p.hatalar;
        return { ...p, [alan]: deger, hatalar };
      }),
    iletisimDevam: () => {
      if (panel?.tur !== "iletisim") return;
      const eposta = panel.eposta.trim();
      const telefon = panel.telefon.trim();
      const hatalar: FormHatalari = {};
      if (!eposta && !telefon) hatalar.telefon = "Yeni telefon ya da yeni e-posta yazın.";
      if (eposta && !epostaGecerli(eposta)) hatalar.eposta = EPOSTA_METNI;
      if (telefon && !telefonGecerli(telefon)) hatalar.telefon = TELEFON_METNI;
      if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
      akis.baslat({ tur: "iletisim", ogrenci: panel.ogrenci, eposta, telefon, kodHedefiDegisir: !!telefon && panel.ogrenci.yasSinifi === "yas_13_17" });
    },

    dogumAc: (o: OgrenciSatiri) => {
      akis.setSonuc(null);
      setPanel({ tur: "dogum", ogrenci: o, dogumTarihi: "", hatalar: {} });
    },
    dogumYaz: (deger: string) => setPanel((p) => (p?.tur === "dogum" ? { ...p, dogumTarihi: deger, hatalar: {} } : p)),
    dogumDevam: () => {
      if (panel?.tur !== "dogum") return;
      if (!dogumGecerli(panel.dogumTarihi)) return setPanel({ ...panel, hatalar: { dogumTarihi: DOGUM_METNI } });
      akis.baslat({ tur: "dogum", ogrenci: panel.ogrenci, dogumTarihi: panel.dogumTarihi, eskiSinif: panel.ogrenci.yasSinifi });
    },

    veliEkleAc: (o: OgrenciSatiri) => {
      akis.setSonuc(null);
      setPanel({ tur: "veli", ogrenci: o, form: BOS_VELI, gerekce: "", hatalar: {} });
    },
    veliGerekceYaz: (d: string) => setPanel((p) => (p?.tur === "veli" ? { ...p, gerekce: d, hatalar: { ...p.hatalar, gerekce: undefined } } : p)),
    veliEkleGonder,

    veliTelAc: (veli: { veliId: string; adSoyad: string }) => {
      akis.setSonuc(null);
      setPanel({ tur: "veliTel", veli, telefon: "", hatalar: {} });
    },
    veliTelYaz: (d: string) => setPanel((p) => (p?.tur === "veliTel" ? { ...p, telefon: d, hatalar: {} } : p)),
    veliTelDevam: () => {
      if (panel?.tur !== "veliTel") return;
      if (!telefonGecerli(panel.telefon)) return setPanel({ ...panel, hatalar: { telefon: TELEFON_METNI } });
      akis.baslat({ tur: "veliTel", veli: panel.veli, telefon: panel.telefon.trim() });
    },

    hesapAcAc: (ogrenci: OgrenciSatiri) => {
      akis.setSonuc(null);
      setPanel({ tur: "hesap", ogrenci, eposta: "", telefon: "", kvkk: false, hatalar: {} });
    },
    hesapYaz: (d: Partial<{ eposta: string; telefon: string; kvkk: boolean }>) => setPanel((p) => (p?.tur === "hesap" ? { ...p, ...d, hatalar: {} } : p)),
    hesapDevam: () => {
      if (panel?.tur !== "hesap") return;
      const eposta = panel.eposta.trim();
      const telefon = panel.telefon.trim();
      const hatalar: FormHatalari = {};
      if (!epostaGecerli(eposta)) hatalar.eposta = EPOSTA_METNI;
      if (telefon ? !telefonGecerli(telefon) : panel.ogrenci.yasSinifi === "yas_18_ustu") hatalar.telefon = TELEFON_METNI;
      if (!panel.kvkk) hatalar.kvkk = KVKK_METNI;
      if (Object.keys(hatalar).length) return setPanel({ ...panel, hatalar });
      akis.baslat({ tur: "hesap", ogrenci: panel.ogrenci, eposta, telefon });
    },

    veliDavetAc: (v: { veliId: string; adSoyad: string; epostaVar: boolean }) => {
      akis.setSonuc(null);
      setPanel({ tur: "veliDavet", veli: { veliId: v.veliId, adSoyad: v.adSoyad }, epostaVar: v.epostaVar, eposta: "", hatalar: {} });
    },
    veliDavetYaz: (d: string) => setPanel((p) => (p?.tur === "veliDavet" ? { ...p, eposta: d, hatalar: {} } : p)),
    veliDavetDevam: () => {
      if (panel?.tur !== "veliDavet") return;
      const eposta = panel.eposta.trim();
      if (eposta ? !epostaGecerli(eposta) : !panel.epostaVar) return setPanel({ ...panel, hatalar: { eposta: EPOSTA_METNI } });
      akis.baslat({ tur: "veliDavet", veli: panel.veli, eposta });
    },
  };
}

export type OgrenciCekirdek = ReturnType<typeof useOgrenciCekirdek>;

const Baglam = createContext<OgrenciCekirdek | null>(null);

export function OgrenciSaglayici({ children }: { children: ReactNode }) {
  const deger = useOgrenciCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useOgrenciler(): OgrenciCekirdek {
  const o = useContext(Baglam);
  if (!o) throw new Error("OgrenciSaglayici eksik");
  return o;
}

