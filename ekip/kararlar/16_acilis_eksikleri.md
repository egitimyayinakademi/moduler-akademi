# Açılış eksikleri: ders bağlantısı, ilk sayfa, banka bilgisi, şifre (22 Ara 2026)

Dayanak: rapor 19 madde 1-4; G-16, karar 04/24, 04/35, 09, L-32. Migrasyon **0031** (`db/migrations/0031_acilis_eksikleri.up.sql`, gerekçeleri başında) + `db/grants/akademi_app.sql`. **Canlıya 22 Ara 2026'da alındı.** Aşağıdaki seçimler geliştirmede yapıldı, kullanıcı onayından geçmedi; hepsi geri alınabilir.

## Ders bağlantısı
- Uçlar: `POST /randevularim/:id/baglanti` (öğrenci), `POST /cocuklarim/:id/dersler/:randevuId/baglanti` (veli), `POST /ogretmen/dersler/:id/baglanti`. Liste ve ayrıntı bağlantıyı döndürmez, yalnız `baglantiAcilisAt` / `eylemler.derseGir` taşır. Değer denetime, günlüğe, idempotency kaydına yazılmaz.
- Öğrenci ve veli: onaylı randevu, yayındaki ders, başlangıçtan 30 dk önce ile ders bitişi arası. Kapı serviste ve `ders.baglanti_alindi` içinde ayrı ayrı denetlenir.
- Veli de alır: 13 yaş altı çocuğun kendi girişi yok, derse velisinin ekranından katılır.
- Öğretmen: kendi yayındaki dersi, bitene kadar; 30 dk sınırı yok (odayı hazırlar). Öğretmenin kendi odasını düzenlemesi kapsam dışı.
- L-32: ilk alınma anı `ders.randevu.baglanti_alindi_at`; dolunca plan itirazı `BAGLANTI_ALINDI` ile reddedilir (otomatik telafi yok), karar yönetimin.

## İlk sayfa
Öğrenci `/ana`, veli `/cocuk-genel`, öğretmen `/bugun`. Eski `/ana` ve `/genel` adresleri hesabın ilk sayfasına götürür. `yoklamaEksik` başlamamış derste artık 0 (öğretmenin ilk sayfası gelecek dersi "yoklaması eksik" gösteriyordu).

## Banka bilgisi
- `paket.banka_bilgisi`: tek satır, **boş başlar**. Hesap sahibi, banka, IBAN birlikte dolu ya da birlikte boş; IBAN TR ve mod 97 denetimli.
- `GET/PUT /finans-ayarlari/banka`. Yazma: `ayar.duzenle`, yeniden doğrulama, gerekçe, sürüm. Denetimde yalnız IBAN'ın son dört hanesi.
- Öğrenci, ödeme bekleyen havalesinde görür (`/odemelerim` yanıtında `banka`); personel satış sonunda görür. Girilmemişse "akademiden isteyin" yazar. Veli ekranında gösterilmez (veli ödeme yapamıyor, rapor 19 madde 6).
- Ödeme, hak ve onay akışı değişmedi.

## Şifre
- Değiştirme (`POST /oturum/parola`): mevcut şifre zorunlu, diğer oturumlar kapanır.
- Unuttum, kodla (`/oturum/parola-kodu`, `/oturum/parola-yenile`): yanıt hesabın varlığını söylemez; oturum açmaz. Hesap başına 24 saatte 10 yanlış kod, 15 dakikada 5 kod isteği.
- **`GIRIS_KODU_KAPALI=1` iken kod yolu kapalıdır** (canlı şu an böyle, e-posta gitmiyor): ekran akademiyi aramayı söyler. E-posta düzelip satır silinince kendiliğinden açılır.
- Yönetimin bağlantısı (`POST /{ogrenciler,ogretmenler,veliler}/:id/parola-baglantisi`): yeni izin `hesap.parola_baglantisi`, yalnız Süper yönetici ve Yönetici; gerekçe, yeniden doğrulama, denetim, 24 saat, tek kullanım, hesap sahibine bildirim. Personel rolü olan hesaba ve kişinin kendisine üretilmez. Karar 09'un davet yasağı (sessiz hesap devralma) bu sınırlarla korunur.
- E-postası ya da telefonu değişen hesapta kodla yenileme, kişi kendi şifresiyle yeniden girene kadar kapalıdır: iletişimi değiştirebilen personel kodu kendine çekemez.
- Personel hesabı kod kapalıyken şifresini yenileyemez; oturumdayken değiştirebilir.

## Canlı
Yedek, 0031, grants, api ve web imajı uygulandı (22 Ara 2026, kod b100fd0). Kalan: Ayarlar'dan banka bilgisi girilir.

## Gözden geçirme (ayrı tur, güvenlik/yetki/para)
Bakılan: üç bağlantı ucunun sahipliği ve kapısı, `planItirazi` ile bağlantı alma yarışı (satır kilidi sıralar), DEFINER işlevler ve kolon yetkileri, kod/bağlantı tüketimi ve oturum kapatma, hesap numaralandırma, bağlantı şeması (yalnız https, izinli alan adları), IBAN'ın iz ve günlüğe sızması. Açık bulgu yok. Kalan risk: kodla yenileme, posta kutusu ele geçirilen hesabı (personel dahil) korumaz. Gözden geçiren kodu yazanla aynıdır.

Testler: `apps/api/test/acilis-eksikleri-pg.test.ts`, `apps/web/e2e/ortak/acilis-gercek.spec.ts`, ilgili özelliklerin `*.test.tsx` dosyaları.
