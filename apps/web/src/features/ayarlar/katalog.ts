/**
 * Ayar anahtarlarının arayüz karşılığı. Sözleşme ve aralıklar: packages/shared/src/ayar.ts (AYAR_TANIMLARI);
 * son söz sunucunundur, buradaki denetim yalnız kullanıcıyı boşuna göndermekten kurtarır.
 * Bir test, buradaki anahtarların sözleşmeyle aynı kaldığını doğrular.
 */
export type AyarDegeri = number | number[];

export interface AyarTanimi {
  anahtar: string;
  baslik: string;
  aciklama: string;
  enAz: number;
  enCok: number;
  /** true: virgülle ayrılmış 1-5 değer ("24, 1"). */
  liste?: boolean;
}

export interface AyarGrubuTanimi {
  baslik: string;
  ayarlar: AyarTanimi[];
}

export const AYAR_GRUPLARI: AyarGrubuTanimi[] = [
  {
    baslik: "İptal ve telafi",
    ayarlar: [
      { anahtar: "iptal.ucretsiz_sure_saat", baslik: "Ücretsiz iptal süresi", aciklama: "Öğrenci dersten en geç bu kadar önce ücretsiz iptal eder.", enAz: 1, enCok: 168 },
      { anahtar: "telafi.gecerlilik_gun", baslik: "Telafi hakkının geçerliliği", aciklama: "Telafi hakkı tanımlandıktan sonra bu süre içinde kullanılır.", enAz: 1, enCok: 365 },
    ],
  },
  {
    baslik: "Ders kuralları",
    ayarlar: [
      { anahtar: "min_katilimci.kontrol_saat", baslik: "En az öğrenci kontrolü", aciklama: "Grup dersinde öğrenci sayısı dersten bu kadar önce kontrol edilir. Ücretsiz iptal süresinden uzun olmalı.", enAz: 1, enCok: 336 },
      { anahtar: "katilim.girme_sure_saat", baslik: "Katılım girme süresi", aciklama: "Öğretmen katılımı ders bitiminden sonra bu süre içinde girer.", enAz: 1, enCok: 168 },
    ],
  },
  {
    baslik: "Hatırlatmalar",
    ayarlar: [
      { anahtar: "hatirlatma.saat", baslik: "Ders hatırlatmaları", aciklama: "Dersten bu kadar önce hatırlatma gönderilir. Birden çok değeri virgülle ayırın.", enAz: 1, enCok: 168, liste: true },
      { anahtar: "hak.bitis_bildirim_gun", baslik: "Hak bitiş uyarıları", aciklama: "Paket bitmeden bu kadar önce uyarı gönderilir. Birden çok değeri virgülle ayırın.", enAz: 1, enCok: 90, liste: true },
    ],
  },
];

export const TUM_AYARLAR: AyarTanimi[] = AYAR_GRUPLARI.flatMap((g) => g.ayarlar);

export const ayarTanimi = (anahtar: string) => TUM_AYARLAR.find((t) => t.anahtar === anahtar);

export const ANAHTAR_IPTAL = "iptal.ucretsiz_sure_saat";
export const ANAHTAR_MIN_KONTROL = "min_katilimci.kontrol_saat";

const BIRIM_METNI: Record<string, string> = { saat: "saat", gun: "gün" };
export const birimMetni = (birim: string) => BIRIM_METNI[birim] ?? birim;

/** Form alanındaki hâli: 24 veya "24, 1". */
export const degerMetni = (d: AyarDegeri) => (Array.isArray(d) ? d.join(", ") : String(d));

/** Okunan hâli: "24 saat", "24 ve 1 saat", "7, 3 ve 1 gün". */
export function degerYaz(d: AyarDegeri, birim: string): string {
  const b = birimMetni(birim);
  if (!Array.isArray(d)) return `${d} ${b}`;
  if (d.length < 2) return `${d[0] ?? ""} ${b}`;
  return `${d.slice(0, -1).join(", ")} ve ${d[d.length - 1]} ${b}`;
}

export const ayniDeger = (a: AyarDegeri, b: AyarDegeri) => JSON.stringify(a) === JSON.stringify(b);

export type Cozum = { deger: AyarDegeri; hata?: undefined } | { hata: string; deger?: undefined };

/** Alandaki metni değere çevirir. Liste yinelenmesiz ve büyükten küçüğe sıralanır (sunucu da öyle saklar). */
export function metniCoz(tanim: AyarTanimi, metin: string): Cozum {
  const parcalar = metin.split(/[,;\s]+/).filter(Boolean);
  if (parcalar.length === 0) return { hata: "Bir değer girin." };
  if (!tanim.liste && parcalar.length > 1) return { hata: "Tek bir sayı girin." };
  if (!parcalar.every((p) => /^\d+$/.test(p))) return { hata: "Yalnız tam sayı girin." };
  const sayilar = parcalar.map(Number);
  if (sayilar.some((s) => s < tanim.enAz || s > tanim.enCok)) return { hata: `Değer ${tanim.enAz} ile ${tanim.enCok} arasında olmalı.` };
  if (!tanim.liste) return { deger: sayilar[0]! };
  if (new Set(sayilar).size !== sayilar.length) return { hata: "Aynı değeri iki kez yazmayın." };
  if (sayilar.length > 5) return { hata: "En çok 5 değer girebilirsiniz." };
  return { deger: [...sayilar].sort((a, b) => b - a) };
}

export const kuralMetni = (minKontrol: number | string, iptal: number | string) =>
  `En az öğrenci kontrolü (${minKontrol} saat), ücretsiz iptal süresinden (${iptal} saat) uzun olmalı.`;
