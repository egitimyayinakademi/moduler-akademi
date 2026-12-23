# Faz 3 dilim 4: Veli paneli ve veli bildirimleri

Tarih: 2026-11-27. Onay: kullanıcı (2026-11-27): veli çocuğunun **ders programını, devamını ve ödeme durumunu** görsün; öğretmen/yoklama notları görünmesin (karar 09 "veli alanları" bununla kapandı). SMS ve WhatsApp pilotta yok. Min. katılımcı otomatik iptali pilotta baştan AÇIK.

## Ne yapıldı
- **API (yalnız GET, `/cocuklarim`):** `GET /cocuklarim` (çocuk listesi: id + ad), `GET /cocuklarim/:id/program?kapsam=yaklasan|gecmis`, `GET /cocuklarim/:id/odemeler`. İzinler veli rolünün sabit izinleri: `cocuk.goruntule`, `cocuk.randevu.goruntule`, `odeme.cocuk.goruntule`. Sahiplik servis + RLS (`rls_veli_baglisi`, `odeme_oku`): başkasının çocuğu, 18 yaşını doldurmuş çocuk, biten bağlantı ve biçimsiz kimlik aynı 404. Veli çocuğa **yazamaz** (POST yok).
- **Yanıt alanları (izin listesi):** ders: kurs, öğretmen adı, saat, süre, tür, durum, katılım durumu (katıldı/geç/katılmadı/iptal türü). Ödeme: ders sayısı, tür, tutar, yöntem, durum, tarih. **Yok:** soyad, doğum tarihi, telefon, yoklama/öğretmen notu, dekont, referans/makbuz notu, ret nedeni, hak ayrıntısı. Testte alan listesi birebir sabitlenmiştir.
- **Veli bildirimleri (migrasyon 0028):** ders planı değişti, 24/1 saat hatırlatması, ders iptali ve hak bitiş uyarısı, 18 yaş altı çocuğun **aktif velilerine** de gider (hesabı olmayan 13 yaş altı çocukta veli tek alıcıdır). Alıcılar tek DEFINER yardımcıdan gelir (`bildirim.ogrenci_alicilari`; EXECUTE kimseye verilmez). Yetki her seferinde yaştan hesaplanır; biten bağlantı, silinmiş ve pasif veli dışlanır. Metin çocuğun yalnız adını taşır ("Ada: Matematik dersi ..."). İki çocuğu aynı derste olan veli iki ayrı bildirim alır. Öğrencinin kendi bildirim metinleri değişmedi.
- **Ekranlar (web ve mobil ayrı, `apps/web/src/features/cocuk/`):** Ders programı (`/cocuk-program`), Katılım ve geçmiş (`/cocuk-katilim`, özet sayılar + satır durumu), Ödemeler (`/cocuk-odemeler`, ödeme yapma eylemi yok). Birden çok çocukta ad seçimi. Yollar öğretmenin `/program` ekranıyla çakışmasın diye `cocuk-` önekli; veli menüsü (web + mobil sekme) buna göre güncellendi, uygulanmayan "Öğrencilerim" ve "Paket ve Haklar" girdileri kaldırıldı.
- **Min. katılımcı otomatik iptali varsayılan AÇIK:** `worker.ts` yalnız `OTOMATIK_MIN_IPTAL=0` ise kapatır; compose ve env örneği `1`. Canlıya alma notu: `deploy/README.md` "Zamanlı işler".
- Yol listesi: `/cocuklarim` hem `vekil.ts` hem `Caddyfile.web` listesine eklendi (eşitlik testi).

## Dokunulmayanlar
Ödeme dosyaları, hak defteri, DEFINER para kümesi ve iyzico (ayrı oturum). Ödeme DURUMU değişince veliye bildirim **yok** (ödeme tetikleyicisi iyzico işiyle birlikte); veli durumu ekranda görür.

## Test
`pnpm db:test` 75/75 (0028: veli alıcı kuralları, 18 yaş üstü, biten bağlantı, silinmiş/pasif veli, iki çocuk, iptal, yardımcı yetkisi); gerçek PG `cocuk-pg.test.ts` 4/4 (yetki, çocuk listesi, program alan listesi ve 404'ler, ödeme alan listesi ve onay sonrası durum); web `cocuk.test.tsx` 14 (web ve mobil); mevcut bildirim, otomatik iş, rapor, randevu, sahiplik testleri geçti. Tam web 541/541.

## Profilim (22 Ara 2026)
`/profil` (`apps/web/src/features/profil/`, `GET /oturum/profil`): veli, öğrenci ve öğretmen kendi adını, telefonunu, e-postasını görür; velide bağlı öğrenciler de listelenir. Yalnız okuma, kimlik oturumdan gelir. Menü adı "Profil ve İzinler" yerine "Profilim": ayarlanacak bildirim izni yok (dış kanal kapalı).

## Açık / sonra
Veli ödeme yapma (iyzico dilimiyle), yoklama notu görünürlüğü (şimdilik kapalı), çocuğun kalan hak toplamı (karar: veliye gösterilmedi).

**Güncelleme (23 Ara 2026):** veli artık 13 yaş altı çocuğu adına randevu alır ve ödeme yapar: `ekip/kararlar/17_veli_kvkk_kayit.md`.
