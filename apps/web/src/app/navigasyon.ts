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
  baslik: "Bugün" | "Program" | "İnsanlar" | "Para" | "Sistem";
  ogeler: MenuOgesi[];
}

const o = (id: string, baslik: string, yol: string, simge: SimgeAdi, izin: MenuOgesi["izin"] = null): MenuOgesi => ({ id, baslik, yol, simge, izin });

/** Web: gruplu sol menü (Bugün / Program / İnsanlar / Para / Sistem). Hesap türü tabloyu, izinler satırları seçer. */
export const WEB_MENU: Record<HesapTuru, MenuGrubu[]> = {
  ogrenci: [
    { baslik: "Bugün", ogeler: [o("ana", "Ana Sayfam", "/ana", "ev")] },
    { baslik: "Program", ogeler: [o("ders-bul", "Ders Bul", "/ders-bul", "arama", "randevu.kendi.olustur"), o("randevularim", "Randevularım", "/randevularim", "takvim", "randevu.kendi.goruntule")] },
    { baslik: "Para", ogeler: [o("haklarim", "Paketlerim ve Haklarım", "/haklarim", "cuzdan", "hak.kendi.goruntule"), o("odemelerim", "Ödemelerim", "/odemelerim", "cuzdan", "odeme.kendi.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  ogretmen: [
    { baslik: "Bugün", ogeler: [o("ana", "Ana Sayfam", "/ana", "ev"), o("bugun", "Bugünkü Derslerim", "/bugun", "liste", "oturum.kendi.goruntule")] },
    { baslik: "Program", ogeler: [o("program", "Ders Programım", "/program", "takvim", "oturum.kendi.goruntule"), o("gecmis", "Geçmiş Derslerim", "/gecmis", "liste", "oturum.kendi.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  veli: [
    { baslik: "Bugün", ogeler: [o("genel", "Genel Bakış", "/genel", "ev")] },
    { baslik: "Program", ogeler: [o("program", "Ders Programı", "/program", "takvim", "cocuk.randevu.goruntule"), o("katilim", "Katılım ve Geçmiş", "/katilim", "liste", "cocuk.randevu.goruntule")] },
    { baslik: "İnsanlar", ogeler: [o("ogrencilerim", "Öğrencilerim", "/ogrencilerim", "kisi", "cocuk.goruntule")] },
    { baslik: "Para", ogeler: [o("haklar", "Paket ve Haklar", "/haklar", "cuzdan", "cocuk.goruntule"), o("odemeler", "Ödemeler", "/odemeler", "cuzdan", "odeme.cocuk.goruntule")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profil ve İzinler", "/profil", "kisi")] },
  ],
  yonetici: [
    { baslik: "Bugün", ogeler: [o("genel", "Genel Bakış", "/genel", "ev")] },
    { baslik: "Program", ogeler: [o("takvim", "Takvim ve Planlama", "/takvim", "takvim", "takvim.goruntule"), o("dersler", "Dersler", "/dersler", "liste", "takvim.goruntule"), o("kurslar", "Kurslar ve Branşlar", "/kurslar", "liste", "kurs.duzenle"), o("randevular", "Randevular", "/randevular", "liste", "randevu.goruntule")] },
    { baslik: "İnsanlar", ogeler: [o("ogrenciler", "Öğrenciler", "/ogrenciler", "kisi", "ogrenci.goruntule"), o("ogretmenler", "Öğretmenler", "/ogretmenler", "kisi", "ogretmen.goruntule"), o("veliler", "Veliler", "/veliler", "kisi", "veli.goruntule")] },
    { baslik: "Para", ogeler: [o("paketler", "Paketler ve Ücretler", "/paketler", "cuzdan", "paket.goruntule"), o("satis", "Yeni satış", "/satis/yeni", "cuzdan", "paket.duzenle"), o("finans", "Finans", "/finans", "cuzdan", "finans.goruntule"), o("raporlar", "Raporlar", "/raporlar", "cizelge", ["rapor.ders.goruntule", "rapor.finans.goruntule"])] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil", "bildirim.goruntule"), o("personel", "Personel", "/personel", "kisi", "personel.goruntule"), o("ayarlar", "Ayarlar", "/ayarlar", "liste", "ayar.goruntule"), o("ice-aktar", "Veri içe aktar", "/ice-aktar", "liste", "ogrenci.duzenle"), o("denetim", "Denetim Kaydı", "/denetim", "liste", "denetim.oku")] },
  ],
};

/** Mobil: rol başına sabit alt gezinme, 4 sekme + Menü (Menü ayrıca eklenir). */
export const MOBIL_SEKMELER: Record<HesapTuru, MenuOgesi[]> = {
  ogrenci: [o("ana", "Ana", "/ana", "ev"), o("ders-bul", "Ders Bul", "/ders-bul", "arama", "randevu.kendi.olustur"), o("randevularim", "Randevular", "/randevularim", "takvim", "randevu.kendi.goruntule"), o("haklarim", "Haklarım", "/haklarim", "cuzdan", "hak.kendi.goruntule")],
  ogretmen: [o("ana", "Ana", "/ana", "ev"), o("bugun", "Bugün", "/bugun", "liste", "oturum.kendi.goruntule"), o("program", "Program", "/program", "takvim", "oturum.kendi.goruntule"), o("gecmis", "Geçmiş", "/gecmis", "liste", "oturum.kendi.goruntule")],
  veli: [o("genel", "Genel", "/genel", "ev"), o("ogrencilerim", "Öğrenciler", "/ogrencilerim", "kisi", "cocuk.goruntule"), o("program", "Program", "/program", "takvim", "cocuk.randevu.goruntule"), o("odemeler", "Ödemeler", "/odemeler", "cuzdan", "odeme.cocuk.goruntule")],
  yonetici: [o("genel", "Genel", "/genel", "ev"), o("takvim", "Takvim", "/takvim", "takvim", "takvim.goruntule"), o("randevular", "Randevular", "/randevular", "liste", "randevu.goruntule"), o("finans", "Finans", "/finans", "cuzdan", "finans.goruntule")],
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

export function ilkYol(k: Kullanici): string {
  return webMenusu(k)[0]?.ogeler[0]?.yol ?? MENU_YOLU;
}
