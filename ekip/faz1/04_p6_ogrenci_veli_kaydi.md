# P6: Öğrenci ve veli kaydı — gereksinim ve tasarım (taslak, kod yok)
Tarih: 2026-11-19. Dayanak: `01_gereksinim` bölüm 7-8 (G-24..G-27), `03_ekranlar` bölüm 11, 20.2, 21, kullanıcı onayları 19, 20, 28, 30, QA `tartisma/faz1_qa-security-engineer.md` (İ-1, İ-6, K-2 koşulları), lider kararları L-10, L-11, L-12, L-24. Çelişkide 03, 04 ve 10 geçer (L-36). Bu belge plan metnini değiştirmez; tek açık [KARAR] bölüm 8'de.

## 1. Kapsam
**İçinde:** öğrenci arama/ayrıntı (G-24), tek formlu öğrenci kaydı (G-25), telefonla veli bağlama ve ikinci veli (G-26), öğrenci hesabı daveti ve iletişim düzeltme (G-27, B-43 öğrenci kısmı), doğum tarihi düzeltme (L-12), Veliler arama listesi (20.2), 13-17'de kodun birincil veliye gitmesi (K-2, karar 19), B-46, B-49, B-55, B-48, SMS hedef çözümü ve telefon başı kota, yaş dönümü iş listesi kalemleri.
**Dışında:** satış sihirbazı, CSV gerçek aktarımı (Faz 2), veli paneli ve veli girişi (Faz 3), parola sıfırlama kodu (Faz 2; tasarımı bölüm 6'daki hedef kuralını kullanır), gerçek SMS sağlayıcısı (açık karar; adaptör sözleşmesi hazır).

## 2. Yaş sınıfına göre kayıt kuralları (sunucu hesaplar, istemci yalnız önizler)
| Sınıf | Hesap | E-posta | Telefon | Veli | Davet | Kod hedefi |
|---|---|---|---|---|---|---|
| 13 altı | `girissiz`, `kullanici_id` boş | yok | yok | zorunlu | yok | — |
| 13-17 | `davet_bekliyor` → `aktif` | zorunlu (karar 19) | isteğe bağlı | zorunlu | var | kendi numarası varsa o, yoksa birincil veli (bölüm 6) |
| 18+ | `davet_bekliyor` → `aktif` | zorunlu | zorunlu | yok | var | kendi numarası |
Ortak: ad, soyad, doğum tarihi (geçmiş, ≥1900), KVKK onayı alındı + tarih [DOĞRULA: metin hukuktan]. Aynı ad+soyad+doğum tarihi varsa uyarı (engel değil, onayla devam); aynı telefon/e-posta 409 `alan` ile (B-46 sonrası doğru anahtarla). Kayıt tek işlemde: kişi + (hesap) + veli bağı + denetim; biri düşerse hiçbiri yazılmaz. Yazma yanıtı listeleme yapmaz, başka hesabın türünü sızdırmaz.

## 3. Ön koşullar (migrasyon 0016; P10 RLS numarası 0019a kaydı, bkz. bölüm 11)
- **B-46:** `kimlik.telefon_normalize` `+` ile başlayan girdide ülke kodunu korur; yalnız Türkiye biçimleri (`05..`, `5..`, `0090..`, `+90..`) `90` önekli anahtara gider. `+55XXXXXXXX` artık `+90`+aynı rakamlarla çakışmaz. İşlev ve `kullanici_telefon_uq` indeksi birlikte yeniden kurulur; `shared/telefon` aynı kuralı uygular ve iki taraf aynı vektörle test edilir. Çakışma yalnız azalır, mevcut veri bozulmaz; yine de uygulamadan önce dev/test veritabanında çakışma sorgusu.
- **P6-1 uygulama notu (20 Kas):** 0011 CHECK'i `kullanici_davet_telefon` aynı ertelenmiş tetikleyiciye taşındı (K-2 öğrencisinin davet bekleyen hesabı telefonsuz olabilsin); denetim INSERT, `davet_bekliyor`a geçiş ve davet_bekliyor→aktif anında; pasif→aktif (eski satırlar, 0011 kararı) serbest. Eski telefonsuz aktif satırı taklit eden test fikstürleri tetikleyiciyi yalnız o eklemede kapatır.
- **B-49:** `kimlik.kullanici` için ertelenmiş (DEFERRABLE INITIALLY DEFERRED) kısıt tetikleyicisi: `aktif` hesapta telefon dolu olmalı; tek istisna öğrenci hesabı + `yas_13_17` + aktif birincil veli + veli hesabı silinmemiş/pasif değil + veli telefonu geçerli. Ertelenmiş olması kişi, hesap ve bağın tek işlemde sırayla yazılmasına izin verir; kayıtta eksik olan her şey işlem sonunda reddedilir. `davet_bekliyor` hesaplar bu denetimin dışında (mevcut CHECK).
- **B-43 (öğrenci):** iletişim düzeltme ucu (G-27) açık oturum ve bekleyen kodları kapatır, yeniden doğrulama + denetim ister. Öğretmen kısmı P3'te kapandı; aynı servis kalıbı.
- **B-56 ve B-51:** B-56 P3'te işlendi, kapanışı QA kapısında doğrulanır; B-51 (CSP) Faz 1 "bitti" öncesi, bu işin kapısı değil.
- **Yaş sınıfı adları:** `shared/yas.ts` (`13_alti`) ile `kisi.yas_sinifi()` (`yas_13_alti`) tek adlandırmaya iner (DB adı esas; paylaşılan kod eşlenir) ve ikisi aynı sınır tarihleriyle sınanır (29 Şubat, 18. gün, TR saati).
- **`0002` yorumu** ("18'de bağ otomatik kapanmaz") PLAN 4 ile çelişir: yorum düzeltilir, uygulanmış migrasyon değil, yeni migrasyonda `COMMENT`. Yetki yaşla her istekte hesaplanır, worker yok.

## 4. Uçlar (rota → servis → depo; mevcut öğretmen kalıbı)
| Uç | İzin | Not |
|---|---|---|
| `GET /ogrenciler`, `/ogrenciler/:id` | `ogrenci.goruntule` | Doğum tarihi yalnız `ogrenci.tam`; diğerinde yaş sınıfı. Telefon Finans ve Planlama'ya kapalı. Ayrıntı: profil, randevular, veli (ad + ilişki, numara yok), salt okunur hak |
| `POST /ogrenciler` | `ogrenci.duzenle` + `veli.baglanti` | Tek istek: öğrenci + hesap + veli bağları. Idempotency anahtarı zorunlu. Davet belirteci yalnız yanıtta, bir kez |
| `POST /veliler/ara` | `veli.baglanti` | **Tam telefon eşleşmesi**; bulunursa Destek'e maskeli ad ("A*** K.") ve teyit (QA İ-6); hesap türü/ek alan sızmaz; sorgu hız sınırlı, boş sonuçla bulunmayan aynı süre/şekil |
| `POST /ogrenciler/:id/veliler` | `veli.baglanti` | Var olan velinin bağlanması veya yeni veli; ikinci veli gerekçe ister; en fazla 2; her bağ denetimde |
| `POST /ogrenciler/:id/veliler/:bagId/kapat` | `veli.baglanti` | Kod hedefini değiştirebilir → bölüm 6 koşul 1 |
| `POST /ogrenciler/:id/davet` | `ogrenci.duzenle` | Yeni davet; eskisi geçersiz; yalnız 13+ |
| `POST /ogrenciler/:id/iletisim` | `ogrenci.duzenle` + yeniden doğrulama | Telefon/e-posta düzeltme; B-43 |
| `POST /ogrenciler/:id/dogum-tarihi` | `ogrenci.tam` + yeniden doğrulama + gerekçe | Yaş sınıfı değişirse sonuç iş listesine, oturum kapanır (L-12) |
| `GET /veliler` | `veli.goruntule` | `veliKaydiniFiltrele`; Finans maskeli ve yalnız adla arar; doğum tarihi hiçbir rolde yok (karar 28) |
Yeni izin anahtarı gerekmez (hepsi 01/6'da var). Yetki doğrulaması servis katmanında; öğretmen ve öğrenci oturumu bu uçlara 403/404. Yanıtlarda başka kişinin verisi, 23505 `DETAIL`, kısıt adı yok.

## 5. Veri değişiklikleri (0016)
- `kimlik.oturum` (veya mevcut oturum tablosu): `kod_kanali text CHECK IN ('kendi','veli')`, denetime girer.
- Kota: SMS kod gönderimi hem hesap başına hem **telefon başına** sayılır (kardeşin kodu başka hesapta geçmez, üç çocuklu veliye bombalama yok). Mevcut kota tablosu varsa genişler, yoksa küçük sayaç tablosu; hesap ve telefon penceresi `ayar` anahtarlarında.
- İş listesi türleri: "hesap açılabilir" (13'e giren), "18'e giriyor, kendi numarası gerekli" (30 gün önceden), "giriş kodu gönderilemiyor" (veli bağı kapandı/numarasız). Mevcut `is_listesi` altyapısı (P9).
- Eklenen sütun/tablo yok: öğrenci, veli, bağ tabloları 0002'de hazır. KVKK onay tarihi için `ogrenci_profili`de sütun var mı bakılacak; yoksa tek nullable sütun [DOĞRULA kodda].

## 6. K-2 uygulaması (karar 19, QA koşulları)
1. **Hedef çözümü** (`oturum` servisi, kod gönderirken): yaş 13-17, aktif birincil bağ, veli silinmemiş ve pasif değil, geçerli cep. Biri eksik → bugünkü aynı 401, numaralandırma yok. İkinci veli asla hedef olmaz.
2. **Hedefi değiştiren işlemler** (birincil veli değişimi, bağ kapatma, veli telefonu düzeltme, öğrencinin kendi numarasını ekleyip silmesi): yeniden doğrulama + denetim, öğrencinin açık oturumları ve kodları kapanır, iş listesine düşer.
3. **`kod_kanali`**: kod veliye gittiyse oturum `veli`; 18. yaş günü (TR 00:00) `oturumCoz` veli kanalı oturumu reddeder, worker beklemez.
4. **Gösterim**: veli numarası ne yanıtta ne ekranda, maskeli bile. SMS metni "öğrenci hesabı" der, çocuk adı yok. Kod ekranı: "Kod kayıtlı numaraya gönderildi."
5. **B-48:** parola kuralı sıkılaşır (uzunluk/yaygın parola); K-2 seçildiği için zorunlu, öğretmen ve personele de uygulanır; davet kabulünde kontrol.
6. **Parola sıfırlama** (Faz 2) aynı hedef çözümünü kullanır; kodu Faz 2'de yazılır, bu belge onun sözleşmesini sabitler.

## 7. Ekranlar
Metinler ve yerleşim `03_ekranlar` 11, 20.2, 21'de kararlı; web ve mobil ayrı tasarım korunur (web: tablo + `YanPanel` + tek form; mobil: arama öne, `Fab` → 2 adım `AdimKabugu`, tam ekran ayrıntı). Bu iş için yeni ekran kararı gerekmez. Sıra: API ve DB önce, web, sonra mobil; web ve mobil her ekran değişikliğinde önce/sonra görüntü.

## 8. Kullanıcı kararı
**K-P6-1: KARARLAŞTIRILDI (19 Kas 2026): (c).** Kod hedefi değişimi (birincil veli değişimi, bağ kapatma, veli telefonu düzeltme) yalnız Süper/Yönetici; Destek davet üretebilir ama hedefi değiştiremez, iş listesinden yöneticiye iletir. Gerekçe aşağıda.
**QA koşul 1:** Davet bağlantısını gören kişi, aynı öğrencinin kod hedefini (birincil veli) değiştirebilmemeli; yoksa tek personel çocuk hesabını ele geçirebilir. Seçenekler: (a) Davet üreten aynı öğrencide hedef değiştiremez; başka personel yapar. (b) Hedef değişimi ikinci personel onayı ister. (c) Hedef değişimi yalnız Süper/Yönetici, davet Destek'te kalır. **Öneri: (c)** — yeni onay akışı gerektirmez, ek yük yok, Destek'in günlük işini bozmaz; Destek hedef değiştirmek isterse yöneticiye iş listesinden iletir. Pilotta personel az olduğu için (a) uygulanamayabilir.

## 9. Test planı (kod öncesi, kırmızı başlar)
- `tests/pg`: B-46 vektörleri (`+55…` ≠ `+90…`, TR biçimleri tek anahtar), B-49 (telefonsuz aktif ret; K-2 istisnası geçer; veli bağı kopunca işlem sonunda ret), ikinci veli ve en fazla 2, yarış: aynı telefona iki paralel kayıt tek başarı.
- `tests/guvenlik`: matris (öğrenci kaydı uçları × kimlikler), `12_sms` B-49 ve B-55 `todo`ları yeşil; kod hedefi: ikinci veli/pasif veli/silinmiş veli/18 yaş → 401 aynı yanıt; telefon başı kota; hedef değişiminde oturum kapanması; veli numarası hiçbir yanıtta yok; Finans maskesi; Destek doğum tarihi göremez.
- `apps/api` birim/servis: yaş sınıfı sınırları (29 Şubat, 13. ve 18. gün, TR saati), tek işlemde geri alma, idempotency.
- Web ve mobil e2e ayrı (Edge); açık/koyu; mavi ton taraması.

## 10. Dilimler (küçük commit)
P6-1 ön koşullar (0016: B-46, B-49, `kod_kanali`, kota; paylaşılan telefon/yaş; B-48) → P6-2 öğrenci/veli servis ve uçlar (G-24..G-26) → P6-3 K-2 hedef çözümü, G-27, doğum tarihi düzeltme, iş listesi kalemleri → P6-4 web ekranları → P6-5 mobil ekranlar → P6-6 bağımsız güvenlik/finans-dışı gözden geçirme ve rapor. Para/ödeme koduna dokunulmaz (hak tablosu salt okunur); güvenlik ve yetki kodu ajana yazdırılmaz.

## 11. P6-2 ve P6-3 uygulama notları (20 Kas 2026)
Tasarımdan ayrılanlar ve eklenenler; bu bölüm 4. bölümdeki uç tablosunun güncel halidir.
- **Uç adları:** bağ uçları `:bagId` yerine `:veliId` ile (bağ kimliği yanıtta yok): `POST /ogrenciler/:id/veliler/:veliId/kapat`, `.../birincil` (ikinci veliyi birincil yapar, eski birincil ikinciye iner), `POST /veliler/:id/telefon`. Üçü de yeniden doğrulama + gerekçe ister.
- **K-P6-1 uygulaması:** üç uç `veli.baglanti` + `ogrenci.tam` (Süper/Yönetici) ister; servis içinde doğrulanır (Destek 403, değişiklik yok). Hedef değişince (birincil veli değişimi/kapanışı, veli numarası) velinin kod hedefi olduğu **ve kendi numarası olmayan** öğrencilerin oturumları ve bekleyen kodları kapanır; öğrencinin kendi numarası varsa hedef değişmediği için oturumlar açık kalır. 18 altında son veli kapatılamaz (`VELI_GEREKLI`).
- **İletişim (G-27, B-43 öğrenci):** `POST /ogrenciler/:id/iletisim` e-posta/telefon **değiştirir** (Destek dahil, `ogrenci.duzenle`); 13-17 öğrencinin numarasına dokunmak kod hedefini değiştirdiği için `ogrenci.tam` ister (K-P6-1 ruhu). Dolu numara boşaltılamaz (0011 DB kuralı), bu yüzden "numarayı sil" yok. Oturum ve kodlar kapanır. Denetimde değer yok, yalnız alan adı.
- **Davet yenileme:** `POST /ogrenciler/:id/davet` yalnız `davet_bekliyor` hesaba; eski belirteç kapanır, yenisi yanıtta bir kez.
- **Doğum tarihi (L-12):** `POST /ogrenciler/:id/dogum-tarihi`, `ogrenci.tam` + yeniden doğrulama + gerekçe. Sınıf değişirse hesabın oturum ve kodları kapanır; hesabı bozacak geçişler reddedilir (hesaplıyken 13 altı, kendi numarası yokken 18+, velisizken 13-17). Denetimde tarih yok, yalnız eski/yeni sınıf.
- **K-2 kod hedefi:** `oturum/servis.ts` `giris` ve `kodDogrula` `kodHedefiCoz` kullanır (kendi numarası, yoksa 13-17 öğrencinin aktif birincil velisi; ikinci veli asla). Hedef yoksa aynı 401, denetim nedeni `kod_hedefi_yok` (eski `telefon_yok`). `kodDogrula` hedefi kilit altında yeniden çözer ve oturuma `kod_kanali` yazar; `oturumCoz` veli kanalı oturumu öğrenci 18 yaşına girince (TR günü) reddeder. Denetimde kanal var, numara yok.
- **Telefon başı kota:** `kod_telefon` kapsamı, 10 kod / 15 dk (numara başına, parola doğruysa görünür). Üç kardeş aynı veli numarasını paylaşır.
- **Veli arama hız sınırı (0018):** aktör başına 30 arama / 15 dk (`veli_ara`), aşılınca 429; her arama denetime `veli.arandi` (bulundu mu, numara yok).
- **İş listesi:** mevcut G-22 sözleşmesi (ders oturumu kalemleri) değişmedi; öğrenci kalemleri ayrı uçta: `GET /ogrenciler/is-kalemleri` (`ogrenci.duzenle`): `hesap_acilabilir`, `on_sekize_giriyor` (30 gün), `kod_gonderilemiyor`; sorgu tabanlı, tür başına 100. UI'da (P6-4) İş listesi ekranı iki uçtan beslenir.
- **B-48:** `parolaPolitikaIhlali` artık `PAROLA_ZAYIF` döner (5'ten az çeşit karakter, yaygın parola listesi, sondaki rakam/simge atılarak). Davet kabulü, öğretmen ve personel için ortak.
- **Migrasyonlar:** 0016 (B-46, B-49, kod_kanali, kod_telefon), 0017 (KVKK tarihi), 0018 (veli_ara kapsamı). P10 RLS migrasyonu artık **0019**.
- **Açık kalan:** B-43 personel (`/personel` iletişim düzeltme) bu işin dışında, `12_personel` todo'su duruyor. Kod hedefi kalemlerinin yöneticiye "iletme" düğmesi P6-4 ekranında.
