import type { HesapTuru, Kullanici } from "./oturumApi";

export type SimgeAdi = "ev" | "takvim" | "arama" | "cuzdan" | "kisi" | "menu" | "cizelge" | "zil" | "liste";

export interface MenuOgesi {
  id: string;
  baslik: string;
  yol: string;
  simge: SimgeAdi;
  /** Gereken izin anahtarı (packages/shared/src/yetki.ts). Dizi: biri yeter. null: her oturumlu kullanıcı görür. */
  izin: string | readonly string[] | null;
}

export interface MenuGrubu {
  baslik: "Bugün" | "Program" | "Para" | "Sistem" | "Genel Bakış" | "Takvim" | "Öğrenciler" | "Öğretmenler" | "Finans" | "Yönetim" | "Hesap";
  ogeler: MenuOgesi[];
}

const o = (id: string, baslik: string, yol: string, simge: SimgeAdi, izin: MenuOgesi["izin"] = null): MenuOgesi => ({ id, baslik, yol, simge, izin });

/** Web: gruplu sol menü. Hesap türü tabloyu, izinler satırları seçer. */
export const WEB_MENU: Record<HesapTuru, MenuGrubu[]> = {
  ogrenci: [
    { baslik: "Bugün", ogeler: [o("ana", "Ana Sayfam", "/ana", "ev", "randevu.kendi.goruntule")] },
    { baslik: "Program", ogeler: [o("ders-bul", "Ders Bul", "/ders-bul", "arama", "randevu.kendi.olustur"), o("randevularim", "Randevularım", "/randevularim", "takvim", "randevu.kendi.goruntule"), o("odevlerim", "Ödevlerim", "/odevlerim", "liste", "randevu.kendi.goruntule")] },
    { baslik: "Para", ogeler: [o("haklarim", "Paketlerim ve Ödemelerim", "/haklarim", "cuzdan", "hak.kendi.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  ogretmen: [
    { baslik: "Bugün", ogeler: [o("bugun", "Bugünkü Derslerim", "/bugun", "liste", "oturum.kendi.goruntule")] },
    { baslik: "Program", ogeler: [o("program", "Ders Programım", "/program", "takvim", "oturum.kendi.goruntule"), o("gecmis", "Geçmiş Derslerim", "/gecmis", "liste", "oturum.kendi.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  veli: [
    { baslik: "Bugün", ogeler: [o("cocuk-genel", "Genel Bakış", "/cocuk-genel", "ev", "cocuk.goruntule")] },
    { baslik: "Program", ogeler: [o("cocuk-program", "Ders Programı", "/cocuk-program", "takvim", "cocuk.randevu.goruntule"), o("cocuk-ders-bul", "Ders Bul", "/cocuk-ders-bul", "arama", "cocuk.randevu.olustur"), o("cocuk-katilim", "Katılım ve Geçmiş", "/cocuk-katilim", "liste", "cocuk.randevu.goruntule"), o("cocuk-odevler", "Ödevler", "/cocuk-odevler", "liste", "cocuk.randevu.goruntule")] },
    { baslik: "Para", ogeler: [o("cocuk-odemeler", "Ödemeler", "/cocuk-odemeler", "cuzdan", "odeme.cocuk.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  // Yönetimde grup = başlık: web'de tek bağlantı, içindeki kalemler sayfanın üstünde sekme (kararlar/20). Kalemlerin izinleri değişmez.
  yonetici: [
    { baslik: "Genel Bakış", ogeler: [o("genel", "Genel Bakış", "/genel", "ev")] },
    { baslik: "Takvim", ogeler: [o("takvim", "Takvim", "/takvim", "takvim", "takvim.goruntule"), o("dersler", "Dersler", "/dersler", "liste", "takvim.goruntule"), o("kurslar", "Kurslar ve Branşlar", "/kurslar", "liste", "kurs.duzenle")] },
    { baslik: "Öğrenciler", ogeler: [o("ogrenciler", "Öğrenciler", "/ogrenciler", "kisi", "ogrenci.goruntule"), o("veliler", "Veliler", "/veliler", "kisi", "veli.goruntule")] },
    { baslik: "Öğretmenler", ogeler: [o("ogretmenler", "Öğretmenler", "/ogretmenler", "kisi", "ogretmen.goruntule")] },
    { baslik: "Finans", ogeler: [o("finans", "Finans", "/finans", "cuzdan", "finans.goruntule"), o("paketler", "Paketler ve Ücretler", "/paketler", "cuzdan", "paket.goruntule"), o("satis", "Yeni satış", "/satis/yeni", "cuzdan", "paket.duzenle")] },
    { baslik: "Yönetim", ogeler: [o("raporlar", "Raporlar", "/raporlar", "cizelge", ["rapor.ders.goruntule", "rapor.finans.goruntule"]), o("duyurular", "Duyurular", "/duyurular", "zil", "bildirim.goruntule"), o("personel", "Personel", "/personel", "kisi", "personel.goruntule"), o("ayarlar", "Ayarlar", "/ayarlar", "liste", "ayar.goruntule"), o("ice-aktar", "Veri içe aktar", "/ice-aktar", "liste", "ogrenci.duzenle"), o("denetim", "Denetim Kaydı", "/denetim", "liste", "denetim.oku")] },
    { baslik: "Hesap", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil", "bildirim.goruntule"), o("sifre", "Şifremi değiştir", "/sifre", "kisi")] },
  ],
};

/** Mobil: rol başına sabit alt gezinme, 4 sekme + Menü (Menü ayrıca eklenir). */
export const MOBIL_SEKMELER: Record<HesapTuru, MenuOgesi[]> = {
  ogrenci: [o("ana", "Ana", "/ana", "ev", "randevu.kendi.goruntule"), o("ders-bul", "Ders Bul", "/ders-bul", "arama", "randevu.kendi.olustur"), o("randevularim", "Randevular", "/randevularim", "takvim", "randevu.kendi.goruntule"), o("haklarim", "Haklarım", "/haklarim", "cuzdan", "hak.kendi.goruntule")],
  ogretmen: [o("bugun", "Bugün", "/bugun", "liste", "oturum.kendi.goruntule"), o("program", "Program", "/program", "takvim", "oturum.kendi.goruntule"), o("gecmis", "Geçmiş", "/gecmis", "liste", "oturum.kendi.goruntule"), o("bildirimler", "Bildirimler", "/bildirimler", "zil")],
  veli: [o("cocuk-genel", "Genel", "/cocuk-genel", "ev", "cocuk.goruntule"), o("cocuk-program", "Program", "/cocuk-program", "takvim", "cocuk.randevu.goruntule"), o("cocuk-odemeler", "Ödemeler", "/cocuk-odemeler", "cuzdan", "odeme.cocuk.goruntule"), o("bildirimler", "Bildirimler", "/bildirimler", "zil")],
  yonetici: [o("genel", "Bugün", "/genel", "ev"), o("takvim", "Takvim", "/takvim", "takvim", "takvim.goruntule"), o("ogrenciler", "Öğrenciler", "/ogrenciler", "kisi", "ogrenci.goruntule"), o("finans", "Finans", "/finans", "cuzdan", "finans.goruntule")],
};

export const MENU_YOLU = "/menu";

function izinli(k: Kullanici, oge: MenuOgesi): boolean {
  if (oge.izin === null) return true;
  if (typeof oge.izin === "string") return k.izinler.includes(oge.izin);
  return oge.izin.some((i) => k.izinler.includes(i));
}

/** Kullanıcının izinlerine göre süzülmüş web menüsü; boş kalan grup görünmez. */
export function webMenusu(k: Kullanici): MenuGrubu[] {
  return WEB_MENU[k.hesapTuru]
    .map((g) => ({ ...g, ogeler: g.ogeler.filter((oge) => izinli(k, oge)) }))
    .filter((g) => g.ogeler.length > 0);
}

export function mobilSekmeleri(k: Kullanici): MenuOgesi[] {
  return MOBIL_SEKMELER[k.hesapTuru].filter((oge) => izinli(k, oge));
}

/** Yol bu kalemin kendisi ya da altı mı: "/ogretmenler/5" Öğretmenler'e aittir. */
export const yolEslesir = (pathname: string, yol: string): boolean => pathname === yol || pathname.startsWith(`${yol}/`);

export function menuOgesiBul(k: Kullanici, pathname: string): MenuOgesi | undefined {
  return webMenusu(k).flatMap((g) => g.ogeler).find((oge) => yolEslesir(pathname, oge.yol));
}

/** Yönetim menüsünde başlığın kendisi bağlantıdır; "Hesap" kalemleri menünün altında küçük durur. */
export const basliklar = (k: Kullanici): MenuGrubu[] => webMenusu(k).filter((g) => g.baslik !== "Hesap");

/** Açık sayfanın bölümü birden çok kalem taşıyorsa üst sekmeler; tek kalemli bölümde sekme yok. */
export function bolumSekmeleri(k: Kullanici, pathname: string): MenuGrubu | null {
  if (k.hesapTuru !== "yonetici") return null;
  const g = basliklar(k).find((x) => x.ogeler.some((oge) => yolEslesir(pathname, oge.yol)));
  return g && g.ogeler.length > 1 ? g : null;
}

/** Önceki sürümlerin açılış adresleri: yer iminde ya da ana ekrana eklenen kısayolda kalmış olabilir, hesabın ilk sayfasına götürülür. */
/** Kaldırılan sayfalar yeni yerine gider: kaydedilmiş adres ve eski bildirim boşa düşmez (kararlar/22). */
export const TASINAN_YOLLAR = [["/randevular", "/dersler"]] as const;
export const ESKI_ACILIS_YOLLARI = ["/ana", "/genel"] as const;

export function ilkYol(k: Kullanici): string {
  return webMenusu(k)[0]?.ogeler[0]?.yol ?? MENU_YOLU;
}
