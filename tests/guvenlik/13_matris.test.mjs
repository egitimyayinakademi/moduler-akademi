// Faz 1 sahiplik matrisi iskeleti (L-25, QA kapi 3). Kaynak: tartisma/faz1_qa-security-engineer "Kapsam korumasi", karar 04/16, 04/26, 01/6.
// Rota tablosu gercek uygulamadan okunur. Asagidaki listede olmayan uc ve uc olmayan liste satiri testi KIRAR.
// Her uc x 8 kimlik (5 personel, ogretmen, ogrenci, anonim) + veli (yalniz kendi uclari).
// "kendi / yabanci / olmayan" eksen: Faz 1 ders/randevu uclari gelince doldurulur; simdilik "olmayan" kimlikle sinanir, kaynak sahipligi todo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum13, WEB, YOK } from './13_yardimci.mjs';

const S = 'super_yonetici'; const Y = 'yonetici'; const F = 'finans'; const P = 'planlama'; const D = 'destek';
const PERSONEL = [S, Y, F, P, D];
const TUM_KIMLIK = [...PERSONEL, 'ogretmen', 'ogrenci', 'veli'];

// [yontem, yol, izin, izinli roller, secenek]. Roller karardan yazildi, uretim kodundan degil.
const UCLAR = [
  // Acik ve oturum gerektiren uclar: matris disi, ayri testleri var (01_, 02_, 12_davet). Yine de listede olmak zorunda.
  ['GET', '/saglik', null, null, { acik: true }],
  ['POST', '/oturum/giris', null, null, { acik: true }],
  ['POST', '/oturum/kod', null, null, { acik: true }],
  ['POST', '/oturum/davet-kabul', null, null, { acik: true }],
  ['GET', '/oturum/ben', null, null, { oturumGerekli: true }],
  ['GET', '/oturum/profil', null, null, { oturumGerekli: true }],
  ['POST', '/oturum/cikis', null, null, { oturumGerekli: true }],
  ['POST', '/oturum/yeniden-dogrula', null, null, { oturumGerekli: true }],
  // Sifre degistirme ve yenileme (0031): acik uclar API pg testlerinde sinanir
  ['GET', '/oturum/parola-yenileme', null, null, { acik: true }],
  ['POST', '/oturum/parola-kodu', null, null, { acik: true }],
  ['POST', '/oturum/parola-yenile', null, null, { acik: true }],
  ['POST', '/oturum/parola-baglantisi', null, null, { acik: true }],
  ['POST', '/oturum/parola', null, null, { oturumGerekli: true }],
  ['POST', '/ogrenciler/:id/parola-baglantisi', 'hesap.parola_baglantisi', [S, Y], { yeniden: true }],
  ['POST', '/ogretmenler/:id/parola-baglantisi', 'hesap.parola_baglantisi', [S, Y], { yeniden: true }],
  ['POST', '/veliler/:id/parola-baglantisi', 'hesap.parola_baglantisi', [S, Y], { yeniden: true }],
  // Faz 0 yonetim
  ['GET', '/ayarlar', 'ayar.goruntule', [S, Y]],
  ['PUT', '/ayarlar/:anahtar', 'ayar.duzenle', [S, Y], { yeniden: true }],
  ['GET', '/denetim', 'denetim.oku', [S, Y]],
  ['GET', '/denetim/:id', 'denetim.oku', [S, Y]],
  ['GET', '/personel', 'personel.goruntule', [S]],
  ['POST', '/personel', 'personel.duzenle', [S], { yeniden: true }],
  ['PUT', '/personel/:id/roller', 'personel.duzenle', [S], { yeniden: true }],
  ['POST', '/personel/:id/pasiflestir', 'personel.duzenle', [S], { yeniden: true }],
  ['POST', '/personel/:id/aktiflestir', 'personel.duzenle', [S], { yeniden: true }],
  ['POST', '/personel/:id/iletisim', 'personel.duzenle', [S], { yeniden: true }],
  ['POST', '/personel/:id/davet', 'personel.duzenle', [S], { yeniden: true }],
  ['POST', '/ice-aktarim/ogrenci/on-izleme', 'ogrenci.duzenle', [S, Y, D]],
  // Faz 2 dilim 6 (G11, 0025): gercek aktarim ve geri alma yeniden dogrulama ister. DB islevi ayrica finans.duzenle ister: Destek rotadan gecer, DB'de 403 alir (dbRed).
  ['POST', '/ice-aktarim/ogrenci/uygula', 'ogrenci.duzenle', [S, Y, D], { yeniden: true }],
  ['POST', '/ice-aktarim/:id/iptal', 'ogrenci.duzenle', [S, Y, D], { yeniden: true, dbRed: [D] }],
  ['GET', '/ice-aktarim/gecmis', 'ogrenci.duzenle', [S, Y, D]],
  // Faz 1: G-01, karar 04/26. Okuma takvim.goruntule: bes personel rolu.
  ['GET', '/branslar', 'takvim.goruntule', PERSONEL],
  ['POST', '/branslar', 'kurs.duzenle', [S, Y, P]],
  ['PUT', '/branslar/:id', 'kurs.duzenle', [S, Y, P]],
  ['POST', '/branslar/:id/pasiflestir', 'kurs.duzenle', [S, Y, P]],
  ['GET', '/kurslar', 'takvim.goruntule', PERSONEL],
  ['POST', '/kurslar', 'kurs.duzenle', [S, Y, P]],
  ['PUT', '/kurslar/:id', 'kurs.duzenle', [S, Y, P]],
  ['POST', '/kurslar/:id/pasiflestir', 'kurs.duzenle', [S, Y, P]],
  // Faz 1: G-02, karar 04/16, 04/26, L-11. Yazma yeniden dogrulama; branslar degil.
  ['GET', '/ogretmenler', 'ogretmen.goruntule', [S, Y, P, D]],
  ['GET', '/ogretmenler/:id', 'ogretmen.goruntule', [S, Y, P, D]],
  ['POST', '/ogretmenler', 'ogretmen.duzenle', [S, Y, P], { yeniden: true }],
  ['PUT', '/ogretmenler/:id', 'ogretmen.duzenle', [S, Y, P], { yeniden: true }],
  ['PUT', '/ogretmenler/:id/branslar', 'ogretmen.duzenle', [S, Y, P]],
  ['POST', '/ogretmenler/:id/davet', 'ogretmen.duzenle', [S, Y, P], { yeniden: true }],
  ['POST', '/ogretmenler/:id/pasiflestir', 'ogretmen.duzenle', [S, Y, P], { yeniden: true }],
  // Faz 1: G-04..G-08, G-16 (P4, karar 12). Okuma takvim.goruntule, yazma takvim.duzenle; yeniden dogrulama yok. Baglanti degeri ogretmen.goruntule ile (serviste).
  ['GET', '/ders-oturumlari', 'takvim.goruntule', PERSONEL],
  ['GET', '/ders-oturumlari/:id', 'takvim.goruntule', PERSONEL],
  ['POST', '/ders-oturumlari', 'takvim.duzenle', [S, Y, P]],
  ['PUT', '/ders-oturumlari/:id', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-oturumlari/:id/yayinla', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-oturumlari/:id/iptal', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-serileri/onizleme', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-serileri', 'takvim.duzenle', [S, Y, P]],
  // Faz 1 P7: randevu (karar 13). Yazma uclari Idempotency-Key ister (matris testi anahtarsiz 400 alir, 401/403/5xx degil). Istisna: yalniz Super/Yonetici + yeniden dogrulama (04/21).
  ['POST', '/ders-oturumlari/:id/yayindan-al', 'takvim.duzenle', [S, Y, P]],
  ['GET', '/ders-bul', 'randevu.kendi.goruntule', ['ogrenci']],
  ['GET', '/randevularim', 'randevu.kendi.goruntule', ['ogrenci']],
  ['POST', '/randevularim', 'randevu.kendi.olustur', ['ogrenci']],
  ['POST', '/randevularim/:id/iptal', 'randevu.kendi.iptal', ['ogrenci']],
  ['GET', '/randevular', 'randevu.goruntule', PERSONEL],
  ['POST', '/randevular', 'randevu.duzenle', [S, Y, P, D]],
  ['POST', '/randevular/:id/iptal', 'randevu.duzenle', [S, Y, P, D]],
  ['POST', '/randevular/:id/istisna', 'randevu.istisna', [S, Y], { yeniden: true }],
  // Faz 1 P9a: ogretmen kendi dersi (karar 14). Sahiplik serviste (yabanci/olmayan ders 404). Yazmalar Idempotency-Key ister. Yonetim tamamlamasi yoklama.duzenle.
  ['GET', '/ogretmen/dersler', 'oturum.kendi.goruntule', ['ogretmen']],
  ['GET', '/ogretmen/dersler/:id', 'oturum.kendi.goruntule', ['ogretmen']],
  ['POST', '/ogretmen/dersler/:id/tamamla', 'yoklama.kendi.gir', ['ogretmen']],
  ['GET', '/ogretmen/dersler/:id/yapamadim-onizleme', 'oturum.kendi.yapamadi', ['ogretmen']],
  ['POST', '/ogretmen/dersler/:id/yapamadim', 'oturum.kendi.yapamadi', ['ogretmen']],
  ['POST', '/ders-oturumlari/:id/tamamla', 'yoklama.duzenle', [S, Y, P]],
  // Faz 1 P9b (karar 15): yoklama duzeltme G-21 (yoklama.duzenle, Idempotency-Key), is listesi G-22, iptal onizleme G-11, etkilenenler (telefon yalniz ogretmen.goruntule, serviste),
  // randevulu plan degisikligi onizlemesi G-07, ogrenci plan itirazi (randevu.kendi.iptal kalibi, Idempotency-Key). Kalem turu izinleri serviste (is listesi).
  ['POST', '/ders-oturumlari/:id/yoklama-duzelt', 'yoklama.duzenle', [S, Y, P]],
  ['GET', '/is-listesi', 'takvim.goruntule', PERSONEL],
  ['GET', '/ders-oturumlari/:id/iptal-onizleme', 'takvim.duzenle', [S, Y, P]],
  ['GET', '/ders-oturumlari/:id/etkilenenler', 'takvim.goruntule', PERSONEL],
  ['POST', '/ders-oturumlari/:id/degisiklik-onizleme', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/randevularim/:id/plan-itirazi', 'randevu.kendi.iptal', ['ogrenci']],
  // Faz 1 P6 (karar 04/19, 04/28, 04/30, 04/32 K-P6-1): ogrenci ve veli kaydi. Yazmalar Idempotency-Key istemez (davet belirteci donen uclar bilerek idempotent degil).
  // Kod hedefini degistiren uclar (veli kapat/birincil/telefon) ve dogum tarihi yalniz ogrenci.tam (Super, Yonetici); Destek davet uretir, hedef degistiremez.
  ['GET', '/ogrenciler', 'ogrenci.goruntule', PERSONEL],
  ['GET', '/ogrenciler/is-kalemleri', 'ogrenci.duzenle', [S, Y, D]],
  ['GET', '/ogrenciler/:id', 'ogrenci.goruntule', PERSONEL],
  ['POST', '/ogrenciler', 'ogrenci.duzenle', [S, Y, D]],
  ['POST', '/ogrenciler/:id/veliler', 'veli.baglanti', [S, Y, D]],
  ['POST', '/ogrenciler/:id/davet', 'ogrenci.duzenle', [S, Y, D]],
  ['POST', '/ogrenciler/:id/iletisim', 'ogrenci.duzenle', [S, Y, D], { yeniden: true }],
  ['POST', '/ogrenciler/:id/dogum-tarihi', 'ogrenci.tam', [S, Y], { yeniden: true }],
  ['POST', '/ogrenciler/:id/veliler/:veliId/kapat', 'ogrenci.tam', [S, Y], { yeniden: true }],
  ['POST', '/ogrenciler/:id/veliler/:veliId/birincil', 'ogrenci.tam', [S, Y], { yeniden: true }],
  ['POST', '/veliler/:id/telefon', 'ogrenci.tam', [S, Y], { yeniden: true }],
  // Kararlar/19: belirtec donduren iki uc. Veli daveti dar tutulur: baglantiyi alan cocugun odemesini ve programini gorur.
  ['POST', '/ogrenciler/:id/hesap', 'ogrenci.duzenle', [S, Y, D], { yeniden: true }],
  ['POST', '/veliler/:id/davet', 'ogrenci.tam', [S, Y], { yeniden: true }],
  ['POST', '/veliler/ara', 'veli.baglanti', [S, Y, D]],
  ['GET', '/veliler', 'veli.goruntule', [S, Y, D, F]],
  // Numara acma (spec 20.2): ayri istek, yalniz veli.baglanti (Finans acamaz); her acis denetlenir.
  ['GET', '/veliler/:id/iletisim', 'veli.baglanti', [S, Y, D]],
  // Faz 2 dilim 1 (karar 04/34-41): paket tanimi, satis, odeme onayi/reti, finans ayari. Satis ve onay/ret Idempotency-Key ister. Indirimli satis ve ret yeniden dogrulamayi
  // serviste ister (rota yapilandirmasi sabit); finans ayari rotada ister. Satis acma yalniz paket.duzenle (Super, Yonetici); onay ve ret finans.duzenle (Finans dahil).
  ['GET', '/paketler', 'paket.goruntule', PERSONEL],
  ['POST', '/paketler', 'paket.duzenle', [S, Y]],
  ['PUT', '/paketler/:id', 'paket.duzenle', [S, Y]],
  ['POST', '/paketler/:id/pasiflestir', 'paket.duzenle', [S, Y]],
  ['GET', '/satislar', 'finans.goruntule', [S, Y, D, F]],
  ['POST', '/satislar', 'paket.duzenle', [S, Y]],
  ['POST', '/odemeler/:id/onayla', 'finans.duzenle', [S, Y, F], { yeniden: true }],
  ['POST', '/odemeler/:id/reddet', 'finans.duzenle', [S, Y, F]],
  ['POST', '/odemeler/:id/incele', 'finans.duzenle', [S, Y, F]],
  // Faz 2 dilim 2 (0022, karar 04/36): dekont. Personel yukleme odeme.dekont.yukle (Super, Yonetici, Finans); indirme finans.goruntule; ogrenci kendi odemesi (sahiplik RLS ile).
  ['POST', '/odemeler/:id/dekont', 'odeme.dekont.yukle', [S, Y, F]],
  ['GET', '/odemeler/:id/dekont', 'finans.goruntule', [S, Y, D, F]],
  ['GET', '/odemelerim', 'odeme.kendi.goruntule', ['ogrenci']],
  ['POST', '/odemelerim/:id/dekont', 'odeme.kendi.dekont', ['ogrenci']],
  ['GET', '/odemelerim/:id/dekont', 'odeme.kendi.goruntule', ['ogrenci']],
  ['GET', '/finans-ayarlari', 'finans.goruntule', [S, Y, D, F]],
  // Faz 2 dilim 4 (0024, PLAN 3): para iadesi ve hak duzeltme, iki kisi onayi. Personel yazmalari yeniden dogrulama + Idempotency-Key ister; ogrenci uclari kendi paketi icin (sahiplik serviste + DB islevinde).
  ['GET', '/iadeler/onizleme', 'iade.talep', [S, Y, F]],
  ['GET', '/iadeler', 'finans.goruntule', [S, Y, D, F]],
  ['POST', '/iadeler', 'iade.talep', [S, Y, F], { yeniden: true }],
  ['POST', '/iadeler/:id/onayla', 'iade.onayla', [S, Y, F], { yeniden: true }],
  ['POST', '/iadeler/:id/reddet', 'iade.onayla', [S, Y, F], { yeniden: true }],
  ['POST', '/iadeler/:id/iptal', 'iade.talep', [S, Y, F]],
  ['POST', '/iadeler/:id/tamamla', 'finans.duzenle', [S, Y, F], { yeniden: true }],
  ['GET', '/paketlerim', 'hak.kendi.goruntule', ['ogrenci']],
  ['GET', '/paketlerim/:id/iade-onizleme', 'iade.kendi.talep', ['ogrenci']],
  ['POST', '/paketlerim/:id/iade-talebi', 'iade.kendi.talep', ['ogrenci']],
  ['GET', '/iade-taleplerim', 'iade.kendi.talep', ['ogrenci']],
  ['POST', '/iade-taleplerim/:id/iptal', 'iade.kendi.talep', ['ogrenci']],
  ['GET', '/hak-duzeltmeleri', 'hak.duzelt', [S, Y]],
  ['POST', '/hak-duzeltmeleri', 'hak.duzelt', [S, Y], { yeniden: true }],
  ['POST', '/hak-duzeltmeleri/:id/onayla', 'hak.duzelt.onayla', [S, Y], { yeniden: true }],
  ['POST', '/hak-duzeltmeleri/:id/reddet', 'hak.duzelt.onayla', [S, Y], { yeniden: true }],
  ['POST', '/hak-duzeltmeleri/:id/iptal', 'hak.duzelt', [S, Y]],
  ['PUT', '/finans-ayarlari/:anahtar', 'ayar.duzenle', [S, Y], { yeniden: true }],
  // Faz 3 kart odeme (0030): baslatma yalniz kendi odemesi (sahiplik DB'de); geri donus iyzico'nun kimliksiz form POST'u (sonuc sunucudan sunucuya dogrulanir).
  ['POST', '/odemelerim/:id/kart', 'odeme.kendi.goruntule', ['ogrenci']],
  ['POST', '/odemelerim/kart/donus', null, null, { acik: true }],
  // Faz 3 bildirim merkezi (0026): izin anahtari yok, her oturum yalniz kendi bildirimi (sahiplik servis + RLS).
  ['GET', '/bildirimlerim', null, null, { oturumGerekli: true }],
  ['POST', '/bildirimlerim/tumunu-okundu', null, null, { oturumGerekli: true }],
  ['POST', '/bildirimlerim/:id/okundu', null, null, { oturumGerekli: true }],
  // Faz 3 temel raporlar (karar 04/16): ders Super/Yonetici/Planlama, finans Super/Yonetici/Finans.
  ['GET', '/rapor/ders', 'rapor.ders.goruntule', [S, Y, P]],
  ['GET', '/rapor/finans', 'rapor.finans.goruntule', [S, Y, F]],
  // Faz 3 veli paneli (0028): yalniz okuma, yalniz veli; baskasinin cocugu 404 (cocuk-pg.test.ts).
  ['GET', '/cocuklarim', 'cocuk.goruntule', ['veli']],
  ['GET', '/cocuklarim/:id/program', 'cocuk.randevu.goruntule', ['veli']],
  // Ders baglantisi ve banka bilgisi (0031)
  ['POST', '/cocuklarim/:id/dersler/:randevuId/baglanti', 'cocuk.randevu.goruntule', ['veli']],
  ['POST', '/randevularim/:id/baglanti', 'randevu.kendi.goruntule', ['ogrenci']],
  ['POST', '/ogretmen/dersler/:id/baglanti', 'oturum.kendi.goruntule', ['ogretmen']],
  ['GET', '/finans-ayarlari/banka', 'finans.goruntule', [S, Y, D, F]],
  ['PUT', '/finans-ayarlari/banka', 'ayar.duzenle', [S, Y], { yeniden: true }],
  ['GET', '/cocuklarim/:id/odemeler', 'odeme.cocuk.goruntule', ['veli']],
  // Veli islemleri (0032, kararlar/17): 13 yas alti cocuk adina randevu, 18 yas alti cocugun odemesi. Yas ve sahiplik DB'de (veli-kvkk-kayit-pg.test.ts).
  ['GET', '/cocuklarim/:id/ders-bul', 'cocuk.randevu.olustur', ['veli']],
  ['POST', '/cocuklarim/:id/randevular', 'cocuk.randevu.olustur', ['veli']],
  ['POST', '/cocuklarim/:id/randevular/:randevuId/iptal', 'cocuk.randevu.iptal', ['veli']],
  ['POST', '/cocuklarim/:id/randevular/:randevuId/plan-itirazi', 'cocuk.randevu.iptal', ['veli']],
  ['POST', '/cocuklarim/:id/odemeler/:odemeId/dekont', 'odeme.cocuk.yap', ['veli']],
  ['POST', '/cocuklarim/:id/odemeler/:odemeId/kart', 'odeme.cocuk.yap', ['veli']],
  // Yasal metinler ve ders kaydi (0033, kararlar/17). Aydinlatma girissiz okunur; metin degistirmek yeniden dogrulama ister.
  ['GET', '/yasal-metinler/aydinlatma', null, null, { acik: true }],
  ['GET', '/yasal-metinler/yonetim', 'ayar.goruntule', [S, Y]],
  ['PUT', '/yasal-metinler/yonetim/:tur', 'ayar.duzenle', [S, Y], { yeniden: true }],
  ['GET', '/yasal-metinler/durumum', null, null, { oturumGerekli: true }],
  ['POST', '/yasal-metinler/okudum', null, null, { oturumGerekli: true }],
  ['POST', '/yasal-metinler/kayit-izni', null, null, { oturumGerekli: true }],
  ['GET', '/ogretmen/dersler/:id/kayit', 'oturum.kendi.goruntule', ['ogretmen']],
  ['PUT', '/ogretmen/dersler/:id/kayit', 'oturum.kendi.goruntule', ['ogretmen']],
  ['POST', '/ogretmen/dersler/:id/kayit/kaldir', 'oturum.kendi.goruntule', ['ogretmen']],
  ['GET', '/ders-oturumlari/:id/kayit', 'takvim.goruntule', PERSONEL],
  ['PUT', '/ders-oturumlari/:id/kayit', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-oturumlari/:id/kayit/kaldir', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/randevularim/:id/kayit', 'randevu.kendi.goruntule', ['ogrenci']],
  ['POST', '/cocuklarim/:id/dersler/:randevuId/kayit', 'cocuk.randevu.goruntule', ['veli']],
  // Odev, bekleme listesi, duyuru, hakedis (0034-0037, kararlar/18). Yeni izin yok; sahiplik DB islevlerinde (tamamlama-pg.test.ts).
  ['GET', '/ogretmen/dersler/:id/odev', 'oturum.kendi.goruntule', ['ogretmen']],
  ['PUT', '/ogretmen/dersler/:id/odev', 'oturum.kendi.goruntule', ['ogretmen']],
  ['POST', '/ogretmen/dersler/:id/odev/kaldir', 'oturum.kendi.goruntule', ['ogretmen']],
  ['GET', '/ders-oturumlari/:id/odev', 'takvim.goruntule', PERSONEL],
  ['PUT', '/ders-oturumlari/:id/odev', 'takvim.duzenle', [S, Y, P]],
  ['POST', '/ders-oturumlari/:id/odev/kaldir', 'takvim.duzenle', [S, Y, P]],
  ['GET', '/odevlerim', 'randevu.kendi.goruntule', ['ogrenci']],
  ['PUT', '/odevlerim/:id/yapildi', 'randevu.kendi.goruntule', ['ogrenci']],
  ['GET', '/cocuklarim/:id/odevler', 'cocuk.randevu.goruntule', ['veli']],
  ['PUT', '/cocuklarim/:id/odevler/:oturumId/yapildi', 'cocuk.randevu.goruntule', ['veli']],
  ['PUT', '/ders-bul/:id/bekleme', 'randevu.kendi.olustur', ['ogrenci']],
  ['PUT', '/cocuklarim/:id/ders-bul/:oturumId/bekleme', 'cocuk.randevu.olustur', ['veli']],
  ['GET', '/ders-oturumlari/:id/bekleyenler', 'randevu.goruntule', PERSONEL],
  ['GET', '/duyurular', 'bildirim.goruntule', PERSONEL],
  ['POST', '/duyurular/alici-sayisi', 'bildirim.duzenle', [S, Y, D]],
  ['POST', '/duyurular', 'bildirim.duzenle', [S, Y, D]],
  ['GET', '/rapor/hakedis', 'rapor.finans.goruntule', [S, Y, F]],
  ['POST', '/rapor/hakedis/ucretler', 'finans.duzenle', [S, Y, F], { yeniden: true }],
  // Aranacaklar ve paket istegi (0039, kararlar/20). Yeni izin yok; sahiplik DB islevlerinde (aranacaklar-pg.test.ts).
  ['GET', '/ogrenciler/aranacaklar', 'ogrenci.duzenle', [S, Y, D]],
  ['PUT', '/ogrenciler/:id/arandi', 'ogrenci.duzenle', [S, Y, D]],
  ['GET', '/paketler/istekler', 'paket.duzenle', [S, Y]],
  ['PUT', '/paketler/istekler/:id/kapat', 'paket.duzenle', [S, Y]],
  ['GET', '/odemelerim/paket-istegi', 'hak.kendi.goruntule', ['ogrenci']],
  ['PUT', '/odemelerim/paket-istegi', 'hak.kendi.goruntule', ['ogrenci']],
  // Haftalar ve dis bildirim (0040, kararlar/22). Yeni izin yok; abonelikte oturum sahipligi DB islevinde (tamamlama-pg.test.ts).
  ['GET', '/ders-bul/:id/haftalar', 'randevu.kendi.olustur', ['ogrenci']],
  ['GET', '/cocuklarim/:id/ders-bul/:oturumId/haftalar', 'cocuk.randevu.olustur', ['veli']],
  ['GET', '/bildirimlerim/ayarlar', null, null, { oturumGerekli: true }],
  ['POST', '/bildirimlerim/abonelik', null, null, { oturumGerekli: true }],
  ['POST', '/bildirimlerim/abonelik/birak', null, null, { oturumGerekli: true }],
  ['POST', '/bildirimlerim/tercih', null, null, { oturumGerekli: true }],
  ['GET', '/cocuklarim/:id/paket-istegi', 'odeme.cocuk.yap', ['veli']],
  ['PUT', '/cocuklarim/:id/paket-istegi', 'odeme.cocuk.yap', ['veli']],
  // Acik oturumlar: her oturum yalniz kendi hesabini gorur ve kapatir.
  ['GET', '/oturum/oturumlar', null, null, { oturumGerekli: true }],
  ['POST', '/oturum/oturumlar/digerlerini-kapat', null, null, { oturumGerekli: true }],
];
const anahtar = (y, yol) => `${y} ${yol}`;
const MATRIS = UCLAR.filter((u) => u[2]);
const YOL_KUR = (yol) => yol.replace(':id', YOK).replace(':veliId', YOK).replace(':randevuId', YOK).replace(':odemeId', YOK).replace(':oturumId', YOK).replace(':tur', 'aydinlatma').replace(':anahtar', 'iptal.ucretsiz_sure_saat');

const k = new Kosum13();
const oturum = {};
before(async () => {
  await k.baslat();
  await k.sinirlariSifirla();
  for (const rol of TUM_KIMLIK) oturum[rol] = await k.personel([rol]);
}, { timeout: 120000 });
after(async () => { await k.durdur(); });

test('rota tablosu ve matris listesi birebir: yeni uc listede yoksa kirilir, kalkan uc listede kalamaz', async () => {
  const gercek = await k.rotalar();
  const gercekA = gercek.map((r) => anahtar(r.yontem, r.yol)).sort();
  const liste = UCLAR.map((u) => anahtar(u[0], u[1])).sort();
  assert.deepEqual(gercekA, liste);
});

test('her ucun izni, yeniden dogrulamasi ve acikligi listeyle ayni (uretim kodu sessizce gevsemez)', async () => {
  const gercek = new Map((await k.rotalar()).map((r) => [anahtar(r.yontem, r.yol), r]));
  for (const [y, yol, izin, , sec = {}] of UCLAR) {
    const r = gercek.get(anahtar(y, yol));
    assert.ok(r, anahtar(y, yol));
    assert.equal(r.izin ?? null, izin, `${anahtar(y, yol)} izin`);
    assert.equal(r.acik === true, sec.acik === true, `${anahtar(y, yol)} acik`);
    assert.equal(r.oturumGerekli === true, sec.oturumGerekli === true, `${anahtar(y, yol)} oturum`);
    assert.equal(r.yenidenDogrulama === true, sec.yeniden === true, `${anahtar(y, yol)} yeniden dogrulama`);
  }
});

test('izinli roller veritabaniyla ayni (kararlardan yazilan liste = rol_izin)', async () => {
  for (const [y, yol, izin, roller] of MATRIS) {
    const db = await k.m`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${izin} AND rol_kod = ANY(${TUM_KIMLIK})`;
    assert.deepEqual(db.map((x) => x.rol_kod).sort(), [...roller].sort(), anahtar(y, yol));
  }
});

test('yeniden dogrulanmamis izinli rol, isaretli yazmalarda 403 YENIDEN_DOGRULAMA_GEREKLI; yan etki yok', { timeout: 120000 }, async () => {
  for (const [y, yol, , roller, sec = {}] of MATRIS) {
    if (!sec.yeniden) continue;
    const s = oturum[roller[0]];
    const r = await k.y(s, YOL_KUR(yol), y, {});
    assert.equal(r.durum, 403, anahtar(y, yol));
    assert.equal(r.veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI', anahtar(y, yol));
  }
});

test('uc x kimlik: anonim 401; izinsiz 403 izin adi sizmadan; izinli 401/403/5xx almaz (olmayan kimlik ve bos govdeyle yan etkisiz)', { timeout: 300000 }, async () => {
  for (const rol of TUM_KIMLIK) assert.equal((await k.dogrula(oturum[rol])).durum, 204, rol);
  const satir = [];
  for (const [y, yol, izin, roller, sec = {}] of MATRIS) {
    const gidis = YOL_KUR(yol);
    const a = await k.cag(gidis, { yontem: y, baslik: { ...WEB, 'content-type': 'application/json' }, ...(y === 'GET' ? { baslik: WEB } : { ham: '{}' }) });
    assert.equal(a.durum, 401, `${anahtar(y, yol)} anonim`);
    for (const rol of TUM_KIMLIK) {
      const r = await k.y(oturum[rol], gidis, y, y === 'GET' ? undefined : {});
      const iz = roller.includes(rol) && !sec.dbRed?.includes(rol);
      satir.push(`${anahtar(y, yol)} ${rol}=${r.durum}`);
      if (iz) {
        assert.ok(![401, 403].includes(r.durum) && r.durum < 500, `${anahtar(y, yol)} ${rol} izinli ama ${r.durum} ${r.veri?.kod}`);
      } else {
        assert.equal(r.durum, 403, `${anahtar(y, yol)} ${rol} izinsiz ama ${r.durum}`);
        assert.equal(r.veri.kod, 'YETKISIZ');
        assert.ok(!r.metin.includes(izin), `${anahtar(y, yol)} govde izin adi tasiyor`);
      }
    }
  }
  assert.equal(satir.length, MATRIS.length * TUM_KIMLIK.length);
});

test('denemeler yan etki birakmadi: olmayan kimlikli yazmalar satir ve denetim yazmadi', async () => {
  const [{ n }] = await k.m`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE nesne_id = ${YOK}`;
  assert.equal(n, 0);
});

// Sahiplik ekseni (kendi / yabanci / olmayan) gercek veriyle API pg testlerinde sinanir (bayt bayt ayni 404). Burada kapsamin silinmedigi korunur.
test('sahiplik ekseni: ders, randevu, yoklama ve duzeltme uclarinin yabanci/olmayan 404 bayt esitligi testleri yerinde', async () => {
  const { readFileSync } = await import('node:fs');
  const kok = new URL('../../apps/api/test/', import.meta.url);
  const beklenen = [
    ['randevu-pg.test.ts', /yabancı öğrencinin randevusu ve olmayan kimlik bayt bayt aynı 404/],
    ['yoklama-pg.test.ts', /başkasının dersi, olmayan ders ve taslak ders bayt bayt aynı 404/],
    ['qa-p9-pg.test.ts', /yabancı ders 404 baytları olmayan dersle aynı/],
    ['duzeltme-is-listesi-pg.test.ts', /yabancı ve olmayan randevu bayt bayt aynı 404/],
    ['sahiplik-matrisi-pg.test.ts', /plan itirazı: yabancı öğrencinin randevusu ve olmayan kimlik bayt bayt aynı 404/],
    ['acilis-eksikleri-pg.test.ts', /başkasının, olmayan randevu aynı 404/],
    ['sahiplik-matrisi-pg.test.ts', /kendi \/ yabancı \/ olmayan üçlüsü/],
  ];
  for (const [dosya, desen] of beklenen) assert.match(readFileSync(new URL(dosya, kok), 'utf8'), desen, dosya);
});
