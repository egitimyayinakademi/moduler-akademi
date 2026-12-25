import {
  bugunTR, EPOSTA_BICIMI, telefonNormalize, ICE_AKTARIM_HUCRE_SINIRI, ICE_AKTARIM_SATIR_SINIRI, ICE_AKTARIM_SUTUN_SINIRI, UygulamaHatasi, yasHesapla,
  type IceAktarimDosyaHatasi, type IceAktarimSatirHatasi,
} from "@akademi/shared";

function dosyaHatasi(kural: IceAktarimDosyaHatasi, ek: Record<string, unknown> = {}): UygulamaHatasi {
  return new UygulamaHatasi("DOGRULAMA_HATASI", { kural, ...ek });
}

/**
 * RFC 4180: tırnaklı alan, "" kaçışı, CRLF/LF/CR, tırnak içinde satır sonu. Tek geçiş: bayt sayısıyla doğrusal.
 * Sınırlar burada uygulanır, sonraki işler (regex, normalize, Set) sınırlı girdi görür (B-18): kayıt ve sütun sınırı aşılırsa
 * ayrıştırma dosya hatasıyla durur; hücre, sınırın bir fazlasında kesilir (uzunluk denetimi HUCRE_GECERSIZ üretir).
 */
export function csvAyristir(metin: string, ayirici: string, kayitSiniri: number, sutunSiniri: number = ICE_AKTARIM_SUTUN_SINIRI): string[][] {
  const kayitlar: string[][] = [];
  let kayit: string[] = [];
  let alan = "";
  let tirnakta = false;
  let alanVar = false;
  const alanBitir = () => {
    if (kayit.length >= sutunSiniri) throw dosyaHatasi("SUTUN_SINIRI", { enCok: sutunSiniri });
    kayit.push(alan);
    alan = "";
  };
  const ekle = (c: string) => { if (alan.length <= ICE_AKTARIM_HUCRE_SINIRI) alan += c; };
  const kayitBitir = () => {
    alanBitir();
    kayitlar.push(kayit);
    kayit = [];
    alanVar = false;
    if (kayitlar.length > kayitSiniri) throw dosyaHatasi("SATIR_SINIRI", { enCok: ICE_AKTARIM_SATIR_SINIRI });
  };
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i]!;
    if (tirnakta) {
      if (c !== '"') ekle(c);
      else if (metin[i + 1] === '"') { ekle('"'); i++; }
      else tirnakta = false;
    } else if (c === '"' && alan === "") { tirnakta = true; alanVar = true; }
    else if (c === ayirici) { alanBitir(); alanVar = true; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && metin[i + 1] === "\n") i++;
      kayitBitir();
    } else { ekle(c); alanVar = true; }
  }
  if (tirnakta) throw dosyaHatasi("KAPANMAMIS_TIRNAK");
  if (alanVar) kayitBitir();
  return kayitlar;
}

// Tablo programında formül sayılan başlangıçlar (tam genişlik eşleri dahil). Baştaki boşluk, C0/C1 kontrol ve biçim
// karakteri (U+0085, U+200B, U+202E, U+FEFF vb., \p{C}) gizleyemez (B-29).
const FORMUL = /^[\s\p{C}]*[=+\-@＝＋－＠]/u;
export const formulMu = (h: string) => FORMUL.test(h);
/**
 * Yalnız veli_telefon sütununda: "+90 555 ..." formül sayılmaz. Yalnız rakam, boşluk (U+0020) ve parantez (B-30: \s satır sonu
 * ve egzotik boşluk geçiriyordu). "-" ve "." bu istisnada yok (B-31): "+90-555-123" tablo programında aritmetik olur.
 * Başı "+" olmayan biçimde ("0555-123-45-67") ayraçlar serbesttir, formül başlangıcı yoktur.
 */
const ULUSLARARASI_TELEFON = /^ *\+\d[\d ()]*$/;

// Sekme dışı kontrol, biçim, vekil ve özel kullanım karakterleri; hücre içi satır sonu da yasak (B-32: düz dışa aktarımda
// ikinci satırı formül olabilir). Atanmamış karakterler (\p{Cn}) yeni Unicode sürümlerini kırmamak için serbest.
const YASAK_KARAKTER = /(?!\t)[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/u;
// Görünmez içerik zorunlu alanı dolduramaz (B-29).
const GORUNMEZ = /[\s\p{C}]/gu;
const anlamliMi = (h: string) => h.replace(GORUNMEZ, "") !== "";

function trKucuk(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("tr-TR");
}

function baslikNormalize(b: string): string {
  return trKucuk(b.trim())
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/-/g, "")
    .replace(/\s+/g, "_");
}

const ZORUNLU_BASLIKLAR = ["ad", "soyad", "dogum_tarihi"] as const;

/** "YYYY-AA-GG" ya da Türkçe tablo çıktısı "GG.AA.YYYY" -> "YYYY-AA-GG". Tam tarih değilse null. */
export function dogumTarihiCoz(h: string): string | null {
  const tr = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(h);
  const iso = tr ? `${tr[3]}-${tr[2]}-${tr[1]}` : h;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "1900-01-01") return null;
  try { yasHesapla(iso, "9999-12-31"); } catch { return null; }
  return iso;
}

const telefonGecerliMi = (h: string) => /^\d{10,15}$/.test(h.trim().replace(/^\+/, "").replace(/[ ().-]/g, ""));

const telefonNormalizeEdilebilir = (h: string) => telefonNormalize(h) !== null;

const uzunMu = (h: string) => h.length > ICE_AKTARIM_HUCRE_SINIRI;

/** Ayırıcı ilk satırdan bulunur: ";" sayısı "," sayısından çoksa ";". */
function ayiriciBul(metin: string): string {
  let noktaliVirgul = 0;
  let virgul = 0;
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (c === "\n" || c === "\r") break;
    if (c === ";") noktaliVirgul++;
    else if (c === ",") virgul++;
  }
  return noktaliVirgul > virgul ? ";" : ",";
}

export interface OnIzlemeSatiri {
  satir: number;
  durum: "gecerli" | "hatali";
  hatalar: IceAktarimSatirHatasi[];
}

export interface OnIzlemeSonucu {
  toplam: number;
  gecerli: number;
  hatali: number;
  satirlar: OnIzlemeSatiri[];
}

export interface PaketBilgisi {
  id: string;
  dersSayisi: number;
}

export interface CsvSecenek {
  /** Paket kodu (küçük harf) -> tanım. Verilmezse kod sorgusu yapılmaz (yalnız biçim denetlenir). */
  paketler?: ReadonlyMap<string, PaketBilgisi>;
  /** Uygulama aşaması: 18 yaş altı için veli TELEFONU şart (hesap telefonla açılır). */
  uygula?: boolean;
}

/** Yalnız GEÇERLİ satırlar için ayrıştırılmış değer; bellekte kalır, kayda ve yanıta yazılmaz (KVKK). */
export interface AktarimSatiri {
  satir: number;
  ad: string;
  soyad: string;
  dogum: string;
  veliTelefon: string;
  veliEposta: string;
  veliAdSoyad: string;
  paket: { tanimId: string; kalan: number; bitis: string } | null;
}

/**
 * Saf doğrulama: hiçbir yere yazmaz, sonuçta hücre değeri yoktur. `satir` tablo programındaki satır numarasıdır
 * (başlık 1; boş satırlar numara tüketir ama toplama girmez). Dosya sorunları DOGRULAMA_HATASI + `kural` fırlatır.
 */
export function ogrenciCsvDogrula(ham: string, bugun: string = bugunTR(), secenek: CsvSecenek = {}): OnIzlemeSonucu {
  return ogrenciCsvCoz(ham, bugun, secenek).sonuc;
}

const PAKET_BASLIKLARI = ["paket_kodu", "kalan_hak", "bitis_tarihi"] as const;

export function ogrenciCsvCoz(ham: string, bugun: string = bugunTR(), secenek: CsvSecenek = {}): { sonuc: OnIzlemeSonucu; gecerliSatirlar: AktarimSatiri[] } {
  // Geçersiz UTF-8 baytları çözümde U+FFFD olur (örn. Windows-1254 dosya): sessizce bozuk ad kabul edilmez.
  if (ham.includes("�")) throw dosyaHatasi("KODLAMA_GECERSIZ");
  const metin = ham.replace(/^﻿/, "");
  const ayirici = ayiriciBul(metin);
  // Sınır başlık hariç kayıt sayısıdır; boş satırlar da sayılır (milyonlarca boş satırla bellek şişirilemez).
  const kayitlar = csvAyristir(metin, ayirici, ICE_AKTARIM_SATIR_SINIRI + 1);
  const baslik = kayitlar[0];
  if (!baslik || baslik.every((b) => b.trim() === "")) throw dosyaHatasi("BOS_DOSYA");

  const basliklar = baslik.map(baslikNormalize);
  if (new Set(basliklar).size !== basliklar.length) throw dosyaHatasi("BASLIK_YINELENEN");
  const eksik = ZORUNLU_BASLIKLAR.filter((b) => !basliklar.includes(b));
  if (eksik.length) throw dosyaHatasi("BASLIK_EKSIK", { eksik });
  // Paket sütunları ya üçü birden ya hiç: yarım başlık dosya hatasıdır.
  const paketVar = PAKET_BASLIKLARI.filter((b) => basliklar.includes(b));
  if (paketVar.length > 0 && paketVar.length < PAKET_BASLIKLARI.length) {
    throw dosyaHatasi("BASLIK_EKSIK", { eksik: PAKET_BASLIKLARI.filter((b) => !basliklar.includes(b)) });
  }
  const paketliDosya = paketVar.length === PAKET_BASLIKLARI.length;
  // Sütun yerleri bir kez bulunur: satır başına arama yok.
  const [adSira, soyadSira, dogumSira, telefonSira, epostaSira, veliAdSira, kodSira, kalanSira, bitisSira] =
    ["ad", "soyad", "dogum_tarihi", "veli_telefon", "veli_eposta", "veli_ad_soyad", "paket_kodu", "kalan_hak", "bitis_tarihi"]
      .map((b) => basliklar.indexOf(b)) as [number, number, number, number, number, number, number, number, number];
  const hucre = (k: string[], sira: number) => (sira < 0 ? "" : (k[sira] ?? "").trim());

  const gorulen = new Set<string>();
  const satirlar: OnIzlemeSatiri[] = [];
  const gecerliSatirlar: AktarimSatiri[] = [];
  for (let i = 1; i < kayitlar.length; i++) {
    const k = kayitlar[i]!;
    if (k.every((h) => h.trim() === "")) continue;
    const hatalar = new Set<IceAktarimSatirHatasi>();

    if (k.length !== basliklar.length) hatalar.add("SUTUN_SAYISI");
    for (let j = 0; j < k.length; j++) {
      const h = k[j]!;
      // Uzunluk her şeyden önce: sınırı aşan hücre zaten geçersiz, içeriğine bakılmaz.
      if (uzunMu(h)) { hatalar.add("HUCRE_GECERSIZ"); continue; }
      if (formulMu(h) && !(j === telefonSira && ULUSLARARASI_TELEFON.test(h))) hatalar.add("FORMUL_ENJEKSIYONU");
      if (YASAK_KARAKTER.test(h)) hatalar.add("HUCRE_GECERSIZ");
    }

    const ad = hucre(k, adSira);
    const soyad = hucre(k, soyadSira);
    const dogum = hucre(k, dogumSira);
    const veliTelefon = hucre(k, telefonSira);
    const veliEposta = hucre(k, epostaSira);
    if (!anlamliMi(ad)) hatalar.add("AD_ZORUNLU");
    if (!anlamliMi(soyad)) hatalar.add("SOYAD_ZORUNLU");
    if (veliTelefon && !uzunMu(veliTelefon) && (ULUSLARARASI_TELEFON.test(veliTelefon) || !formulMu(veliTelefon)) && !telefonGecerliMi(veliTelefon)) {
      hatalar.add("VELI_TELEFON_GECERSIZ");
    }
    if (veliEposta && !uzunMu(veliEposta) && !formulMu(veliEposta) && !EPOSTA_BICIMI.test(veliEposta)) hatalar.add("VELI_EPOSTA_GECERSIZ");

    const tarih = dogum ? dogumTarihiCoz(dogum) : null;
    if (!dogum) hatalar.add("DOGUM_TARIHI_ZORUNLU");
    else if (!tarih) hatalar.add("DOGUM_TARIHI_GECERSIZ");
    else {
      try {
        // Yaş kuralı tek yerde: shared. 18 yaş altı veli iletişimi olmadan aktarılamaz.
        if (yasHesapla(tarih, bugun) < 18 && !veliTelefon && !veliEposta) hatalar.add("VELI_ILETISIM_ZORUNLU");
      } catch {
        hatalar.add("DOGUM_TARIHI_GELECEK");
      }
    }

    // Uygulama aşaması: veli hesabı telefonla açılır; yalnız e-posta yetmez.
    if (secenek.uygula && tarih && !veliTelefon) {
      try { if (yasHesapla(tarih, bugun) < 18) hatalar.add("VELI_TELEFON_ZORUNLU"); } catch { /* gelecek tarih zaten hatalı */ }
    }
    if (secenek.uygula && veliTelefon && !hatalar.has("VELI_TELEFON_GECERSIZ") && !telefonNormalizeEdilebilir(veliTelefon)) hatalar.add("VELI_TELEFON_GECERSIZ");

    // Paket: üç alan ya hep dolu ya hep boş.
    let paket: AktarimSatiri["paket"] = null;
    if (paketliDosya) {
      const kod = hucre(k, kodSira);
      const kalanHam = hucre(k, kalanSira);
      const bitisHam = hucre(k, bitisSira);
      const dolu = [kod, kalanHam, bitisHam].filter((h) => h !== "").length;
      if (dolu > 0 && dolu < 3) hatalar.add("PAKET_ALANLARI_EKSIK");
      else if (dolu === 3 && ![kod, kalanHam, bitisHam].some(uzunMu)) {
        const tanim = secenek.paketler?.get(trKucuk(kod));
        if (secenek.paketler && !tanim) hatalar.add("PAKET_KODU_BILINMIYOR");
        const kalan = /^\d{1,4}$/.test(kalanHam) ? Number(kalanHam) : 0;
        if (kalan < 1 || (tanim && kalan > tanim.dersSayisi)) hatalar.add("KALAN_HAK_GECERSIZ");
        const bitis = dogumTarihiCoz(bitisHam);
        if (!bitis || bitis <= bugun) hatalar.add("BITIS_TARIHI_GECERSIZ");
        if (tanim && kalan >= 1 && bitis && bitis > bugun && !hatalar.has("KALAN_HAK_GECERSIZ")) paket = { tanimId: tanim.id, kalan, bitis };
      }
    }

    // Yinelenen: aynı ad + soyad + doğum tarihi. İlk geçen geçerli kalır. Anahtar yalnız bu döngüde bellektedir.
    if (ad && soyad && tarih) {
      const anahtar = [ad, soyad].map((s) => trKucuk(s).replace(/\s+/g, " ")).concat(tarih).join("\u0000");
      if (gorulen.has(anahtar)) hatalar.add("YINELENEN_SATIR");
      gorulen.add(anahtar);
    }

    satirlar.push({ satir: i + 1, durum: hatalar.size ? "hatali" : "gecerli", hatalar: [...hatalar] });
    if (!hatalar.size && tarih) {
      gecerliSatirlar.push({
        satir: i + 1, ad, soyad, dogum: tarih, veliTelefon, veliEposta, veliAdSoyad: hucre(k, veliAdSira), paket,
      });
    }
  }
  const gecerli = satirlar.filter((s) => s.durum === "gecerli").length;
  return { sonuc: { toplam: satirlar.length, gecerli, hatali: satirlar.length - gecerli, satirlar }, gecerliSatirlar };
}
