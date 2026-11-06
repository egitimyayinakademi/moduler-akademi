import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { izinVarMi, useOturum, useOturumBaglami } from "../../app/oturum";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { personelApi, type Personel } from "./api";
import { ayniRoller, BOS_FORM, davetBaglantisi, formuDenetle, kuralMetni, rollerMetni, rolleriSirala, type EkleFormu, type FormHatalari } from "./katalog";

export const GEREKCE_EN_AZ = 3;

/** Ekleme ya da düzenleme alanı: web'de yan panelin içeriği, mobilde alt sayfanın adımı. */
export type Mod = "ayrinti" | "roller" | "ekle";

type Islem =
  | { tur: "ekle"; form: EkleFormu }
  | { tur: "roller"; kisi: Personel; roller: string[] }
  | { tur: "pasiflestir" | "aktiflestir" | "davet"; kisi: Personel };

export interface IslemOzeti {
  baslik: string;
  onayMetni: string;
  satirlar: string[];
}

function ozetle(i: Islem): IslemOzeti {
  switch (i.tur) {
    case "ekle":
      return {
        baslik: "Personeli ekle",
        onayMetni: "Personeli ekle",
        satirlar: [`${i.form.adSoyad.trim()} eklenecek. Rolleri: ${rollerMetni(i.form.roller)}.`, "Şifresini davet bağlantısıyla kendisi belirler. Bağlantı bir sonraki ekranda bir kez gösterilir."],
      };
    case "roller":
      return {
        baslik: "Rolleri değiştir",
        onayMetni: "Rolleri kaydet",
        satirlar: [`${i.kisi.adSoyad}: ${rollerMetni(i.kisi.roller)} → ${rollerMetni(i.roller)}.`, "Yetkileri hemen değişir. Açık oturumları sürer, yeni yetkilerle çalışır."],
      };
    case "pasiflestir":
      return {
        baslik: "Hesabı pasifleştir",
        onayMetni: "Pasifleştir",
        satirlar: [`${i.kisi.adSoyad} giriş yapamayacak, açık oturumları kapanacak.`, "Kayıtları silinmez; hesabı sonra yeniden aktifleştirebilirsiniz."],
      };
    case "aktiflestir":
      return {
        baslik: "Hesabı aktifleştir",
        onayMetni: "Aktifleştir",
        satirlar: [`${i.kisi.adSoyad} yeniden giriş yapabilecek. Rolleri: ${rollerMetni(i.kisi.roller)}.`, "Daveti hiç kabul etmemişse hesap davet bekler duruma döner; yeni davet gerekir."],
      };
    case "davet":
      return {
        baslik: "Daveti yenile",
        onayMetni: "Yeni bağlantı oluştur",
        satirlar: [`${i.kisi.adSoyad} için yeni davet bağlantısı oluşturulacak; önceki bağlantı geçersiz olur.`, "Bağlantı bir sonraki ekranda bir kez gösterilir."],
      };
  }
}

/**
 * Web ve mobil Personel görünümlerinin ortak çekirdeği: aynı kurallar, aynı akış, farklı yerleşim.
 * Görünümlerin üstünde yaşar: telefon yan çevrilip yerleşim değişse de tek seferlik davet bağlantısı kaybolmaz.
 * Davet bağlantısı yalnız bu bellekte durur; depolamaya, adrese, konsola yazılmaz, ekran kapanınca silinir. Şifre burada tutulmaz.
 */
function usePersonelCekirdek() {
  const { api: oturumApi } = useOturumBaglami();
  const kullanici = useOturum();
  const duzenlenebilir = izinVarMi(kullanici, "personel.duzenle");

  const [durum, setDurum] = useState<"yukleniyor" | "hazir" | "hata">("yukleniyor");
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [personel, setPersonel] = useState<Personel[]>([]);

  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [mod, setMod] = useState<Mod | null>(null);
  const [form, setForm] = useState<EkleFormu>(BOS_FORM);
  const [formHatalari, setFormHatalari] = useState<FormHatalari>({});
  const [hataSayaci, setHataSayaci] = useState(0);
  const [rolTaslak, setRolTaslak] = useState<string[]>([]);
  const [rolHatasi, setRolHatasi] = useState<string | undefined>();

  const [islem, setIslem] = useState<Islem | null>(null);
  const [adim, setAdim] = useState<"onay" | "guvenlik" | null>(null);
  const [gerekce, setGerekce] = useState("");
  const [gerekceHatasi, setGerekceHatasi] = useState<string | undefined>();
  const [mesgul, setMesgul] = useState(false);
  const [akisHatasi, setAkisHatasi] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);

  const [davet, setDavet] = useState<{ adSoyad: string; baglanti: string } | null>(null);
  const [kopya, setKopya] = useState<"bos" | "tamam" | "hata">("bos");

  const canli = useRef(true);

  const yukle = useCallback(async () => {
    try {
      const liste = await personelApi.listele();
      if (!canli.current) return true;
      setPersonel(liste);
      setDurum("hazir");
      return true;
    } catch (e) {
      if (canli.current) {
        setYuklemeHatasi(hataMetniDan(e));
        setDurum((d) => (d === "hazir" ? d : "hata"));
      }
      return false;
    }
  }, []);

  useEffect(() => {
    canli.current = true;
    void yukle();
    return () => {
      canli.current = false;
    };
  }, [yukle]);

  const secili = personel.find((p) => p.id === seciliId);
  const kendiMi = (p: Personel) => p.id === kullanici.id;

  function akisiKapat() {
    setIslem(null);
    setAdim(null);
    setGerekce("");
    setGerekceHatasi(undefined);
    setAkisHatasi(null);
  }

  function sec(id: string) {
    setSeciliId(id);
    setMod("ayrinti");
    setSonuc(null);
    setRolHatasi(undefined);
  }

  function paneliKapat() {
    setSeciliId(null);
    setMod(null);
    setRolHatasi(undefined);
    setFormHatalari({});
  }

  function ekleAc() {
    setSeciliId(null);
    setForm(BOS_FORM);
    setFormHatalari({});
    setSonuc(null);
    setMod("ekle");
  }

  function formYaz<A extends "adSoyad" | "eposta" | "telefon">(alan: A, deger: string) {
    setForm((f) => ({ ...f, [alan]: deger }));
    setFormHatalari(({ [alan]: _silinen, ...kalan }) => kalan);
  }

  function formRolDegistir(kod: string) {
    setForm((f) => ({ ...f, roller: f.roller.includes(kod) ? f.roller.filter((r) => r !== kod) : [...f.roller, kod] }));
    setFormHatalari(({ roller: _silinen, ...kalan }) => kalan);
  }

  function ekleDevam() {
    const hatalar = formuDenetle(form);
    setFormHatalari(hatalar);
    if (Object.keys(hatalar).length > 0) {
      setHataSayaci((s) => s + 1);
      return;
    }
    setIslem({ tur: "ekle", form });
    setAdim("onay");
  }

  function rollerAc() {
    if (!secili || kendiMi(secili)) return;
    setRolTaslak(secili.roller);
    setRolHatasi(undefined);
    setSonuc(null);
    setMod("roller");
  }

  function rolDegistir(kod: string) {
    setRolTaslak((t) => (t.includes(kod) ? t.filter((r) => r !== kod) : [...t, kod]));
    setRolHatasi(undefined);
  }

  function rollerDevam() {
    if (!secili || kendiMi(secili)) return;
    if (rolTaslak.length === 0) return setRolHatasi("En az bir rol seçin.");
    if (ayniRoller(rolTaslak, secili.roller)) return setRolHatasi("Rollerde değişiklik yok.");
    setIslem({ tur: "roller", kisi: secili, roller: rolleriSirala(rolTaslak) });
    setAdim("onay");
  }

  function hesapIste(tur: "pasiflestir" | "aktiflestir") {
    if (!secili || kendiMi(secili)) return;
    setSonuc(null);
    setIslem({ tur, kisi: secili });
    setAdim("onay");
  }

  function davetIste() {
    if (!secili) return;
    setSonuc(null);
    setIslem({ tur: "davet", kisi: secili });
    setAdim("onay");
  }

  /** Davet yanıtı yalnız burada bağlantıya çevrilir ve bu ekranın belleğine girer. */
  function davetiGoster(adSoyad: string, belirtec: string) {
    setKopya("bos");
    setDavet({ adSoyad, baglanti: davetBaglantisi(belirtec) });
  }

  async function calistir(i: Islem, g: string) {
    switch (i.tur) {
      case "ekle": {
        const belirtec = await personelApi.ekle({ adSoyad: i.form.adSoyad.trim(), eposta: i.form.eposta.trim(), telefon: i.form.telefon.trim(), roller: rolleriSirala(i.form.roller), gerekce: g });
        davetiGoster(i.form.adSoyad.trim(), belirtec);
        setForm(BOS_FORM);
        setSeciliId(null);
        setMod(null);
        return `${i.form.adSoyad.trim()} eklendi.`;
      }
      case "roller":
        await personelApi.rollerDegistir(i.kisi.id, { roller: i.roller, surum: i.kisi.surum, gerekce: g });
        setMod("ayrinti");
        return `${i.kisi.adSoyad} için roller güncellendi.`;
      case "pasiflestir":
        await personelApi.pasiflestir(i.kisi.id, { gerekce: g });
        return `${i.kisi.adSoyad} pasifleştirildi.`;
      case "aktiflestir":
        await personelApi.aktiflestir(i.kisi.id, { gerekce: g });
        return `${i.kisi.adSoyad} aktifleştirildi.`;
      case "davet":
        davetiGoster(i.kisi.adSoyad, await personelApi.davetYenile(i.kisi.id, { gerekce: g }));
        return `${i.kisi.adSoyad} için yeni davet oluşturuldu.`;
    }
  }

  async function yurut() {
    if (!islem) return;
    setMesgul(true);
    setAkisHatasi(null);
    try {
      const mesaj = await calistir(islem, gerekce.trim());
      akisiKapat();
      setSonuc({ tamam: true, mesaj });
      await yukle();
    } catch (e) {
      await hatayiIsle(e);
    } finally {
      setMesgul(false);
    }
  }

  async function hatayiIsle(e: unknown) {
    if (e instanceof ApiHata && e.kod === "YENIDEN_DOGRULAMA_GEREKLI") {
      setAdim("guvenlik");
      return;
    }
    if (islem && islem.tur !== "ekle" && e instanceof ApiHata && (e.kod === "CAKISMA" || e.kod === "BULUNAMADI")) {
      // Başkası değiştirdi: güncel kayıt gösterilir, kullanıcı bilerek yeniden dener.
      const mesaj = e.kod === "CAKISMA" ? `${islem.kisi.adSoyad} az önce başka biri tarafından değiştirildi. Güncel bilgileri kontrol edip yeniden deneyin.` : hataMetniDan(e);
      akisiKapat();
      setMod("ayrinti");
      if (e.kod === "BULUNAMADI") paneliKapat();
      setSonuc({ tamam: false, mesaj });
      await yukle();
      return;
    }
    setAdim("onay");
    if (islem?.tur === "ekle" && e instanceof ApiHata && e.kod === "CAKISMA") {
      const alan = e.parametreler.alan === "telefon" ? "telefon" : "e-posta";
      setAkisHatasi(`Bu ${alan} başka bir hesapta kayıtlı. Bilgileri kontrol edip yeniden deneyin.`);
      return;
    }
    const kural = e instanceof ApiHata ? kuralMetni(e.parametreler.kural) : undefined;
    setAkisHatasi(kural ?? hataMetniDan(e));
  }

  async function gonder() {
    if (mesgul) return;
    if (gerekce.trim().length < GEREKCE_EN_AZ) {
      setGerekceHatasi(`Gerekçeyi en az ${GEREKCE_EN_AZ} karakterle yazın.`);
      return;
    }
    setGerekceHatasi(undefined);
    await yurut();
  }

  /** Şifre yalnız bu çağrıya geçer, saklanmaz. Başarısızsa reddeder, adım açık kalır; başarıda bekleyen istek tekrarlanır. */
  async function guvenlikOnayla(parola: string) {
    await oturumApi.yenidenDogrula(parola);
    await yurut();
  }

  async function kopyala() {
    if (!davet) return;
    try {
      await navigator.clipboard.writeText(davet.baglanti);
      setKopya("tamam");
    } catch {
      setKopya("hata");
    }
  }

  return {
    kullaniciId: kullanici.id,
    duzenlenebilir,
    durum,
    yuklemeHatasi,
    yenile: () => {
      setDurum("yukleniyor");
      void yukle();
    },
    personel,
    secili,
    kendiMi,
    mod,
    sec,
    paneliKapat,
    ayrintiyaDon: () => {
      setRolHatasi(undefined);
      setMod("ayrinti");
    },
    ekleAc,
    form,
    formHatalari,
    hataSayaci,
    formYaz,
    formRolDegistir,
    ekleDevam,
    rollerAc,
    rolTaslak,
    rolHatasi,
    rolDegistir,
    rollerDevam,
    hesapIste,
    davetIste,
    ozet: islem ? ozetle(islem) : null,
    adim,
    onayiKapat: akisiKapat,
    guvenliktenDon: () => setAdim("onay"),
    gerekce,
    setGerekce: (d: string) => {
      setGerekce(d);
      if (gerekceHatasi) setGerekceHatasi(undefined);
    },
    gerekceHatasi,
    mesgul,
    akisHatasi,
    gonder,
    guvenlikOnayla,
    sonuc,
    sonucuKapat: () => setSonuc(null),
    davet,
    kopya,
    kopyala,
    davetiKapat: () => {
      setDavet(null);
      setKopya("bos");
    },
  };
}

export type PersonelCekirdek = ReturnType<typeof usePersonelCekirdek>;

const Baglam = createContext<PersonelCekirdek | null>(null);

export function PersonelSaglayici({ children }: { children: ReactNode }) {
  const deger = usePersonelCekirdek();
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function usePersonel(): PersonelCekirdek {
  const p = useContext(Baglam);
  if (!p) throw new Error("PersonelSaglayici eksik");
  return p;
}
