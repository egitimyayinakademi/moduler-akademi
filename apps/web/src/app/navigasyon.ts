import type { Rol } from "./oturum";

export type SimgeAdi = "ev" | "takvim" | "arama" | "cuzdan" | "kisi" | "menu" | "cizelge" | "zil" | "liste";

export interface MenuOgesi {
  id: string;
  baslik: string;
  yol: string;
  simge: SimgeAdi;
}

export interface MenuGrubu {
  baslik: "Bugün" | "Program" | "İnsanlar" | "Para" | "Sistem";
  ogeler: MenuOgesi[];
}

const o = (id: string, baslik: string, yol: string, simge: SimgeAdi): MenuOgesi => ({ id, baslik, yol, simge });

/** Web: gruplu sol menü (Bugün / Program / İnsanlar / Para / Sistem). */
export const WEB_MENU: Record<Rol, MenuGrubu[]> = {
  ogrenci: [
    { baslik: "Bugün", ogeler: [o("ana", "Ana Sayfam", "/ana", "ev")] },
    { baslik: "Program", ogeler: [o("ders-bul", "Ders Bul", "/ders-bul", "arama"), o("randevularim", "Randevularım", "/randevularim", "takvim")] },
    { baslik: "Para", ogeler: [o("haklarim", "Paketlerim ve Haklarım", "/haklarim", "cuzdan"), o("odemelerim", "Ödemelerim", "/odemelerim", "cuzdan")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  ogretmen: [
    { baslik: "Bugün", ogeler: [o("ana", "Ana Sayfam", "/ana", "ev"), o("bugun", "Bugünkü Derslerim", "/bugun", "liste")] },
    { baslik: "Program", ogeler: [o("program", "Ders Programım", "/program", "takvim"), o("gecmis", "Geçmiş Derslerim", "/gecmis", "liste")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profilim", "/profil", "kisi")] },
  ],
  veli: [
    { baslik: "Bugün", ogeler: [o("genel", "Genel Bakış", "/genel", "ev")] },
    { baslik: "Program", ogeler: [o("program", "Ders Programı", "/program", "takvim"), o("katilim", "Katılım ve Geçmiş", "/katilim", "liste")] },
    { baslik: "İnsanlar", ogeler: [o("ogrencilerim", "Öğrencilerim", "/ogrencilerim", "kisi")] },
    { baslik: "Para", ogeler: [o("haklar", "Paket ve Haklar", "/haklar", "cuzdan"), o("odemeler", "Ödemeler", "/odemeler", "cuzdan")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("profil", "Profil ve İzinler", "/profil", "kisi")] },
  ],
  yonetici: [
    { baslik: "Bugün", ogeler: [o("genel", "Genel Bakış", "/genel", "ev")] },
    { baslik: "Program", ogeler: [o("takvim", "Takvim ve Planlama", "/takvim", "takvim"), o("dersler", "Dersler", "/dersler", "liste"), o("randevular", "Randevular", "/randevular", "liste")] },
    { baslik: "İnsanlar", ogeler: [o("ogrenciler", "Öğrenciler", "/ogrenciler", "kisi"), o("ogretmenler", "Öğretmenler", "/ogretmenler", "kisi"), o("veliler", "Veliler", "/veliler", "kisi")] },
    { baslik: "Para", ogeler: [o("paketler", "Paketler ve Ücretler", "/paketler", "cuzdan"), o("finans", "Finans", "/finans", "cuzdan"), o("raporlar", "Raporlar", "/raporlar", "cizelge")] },
    { baslik: "Sistem", ogeler: [o("bildirimler", "Bildirimler", "/bildirimler", "zil"), o("ayarlar", "Personel ve Ayarlar", "/ayarlar", "liste")] },
  ],
};

/** Mobil: rol başına sabit alt gezinme, 4 sekme + Menü (Menü ayrıca eklenir). */
export const MOBIL_SEKMELER: Record<Rol, MenuOgesi[]> = {
  ogrenci: [o("ana", "Ana", "/ana", "ev"), o("ders-bul", "Ders Bul", "/ders-bul", "arama"), o("randevularim", "Randevular", "/randevularim", "takvim"), o("haklarim", "Haklarım", "/haklarim", "cuzdan")],
  ogretmen: [o("ana", "Ana", "/ana", "ev"), o("bugun", "Bugün", "/bugun", "liste"), o("program", "Program", "/program", "takvim"), o("gecmis", "Geçmiş", "/gecmis", "liste")],
  veli: [o("genel", "Genel", "/genel", "ev"), o("ogrencilerim", "Öğrenciler", "/ogrencilerim", "kisi"), o("program", "Program", "/program", "takvim"), o("odemeler", "Ödemeler", "/odemeler", "cuzdan")],
  yonetici: [o("genel", "Genel", "/genel", "ev"), o("takvim", "Takvim", "/takvim", "takvim"), o("randevular", "Randevular", "/randevular", "liste"), o("finans", "Finans", "/finans", "cuzdan")],
};

export const MENU_YOLU = "/menu";

export function ilkYol(rol: Rol): string {
  return WEB_MENU[rol][0]?.ogeler[0]?.yol ?? "/";
}
