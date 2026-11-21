# Faz 2 dilim 3: ödemeden önce yer tutma (tasarım)

Durum: dilim 3 kodlanmadan önceki teknik tasarım. Onaylı kararlar: `kararlar/04` madde 34 (24 saat, dekont yüklenince finans incelemesi bitene kadar donar, öğrenci başına en çok 2 açık yer tutma, süre dolunca iptal ve hak iadesi yok). Gereksinim G6, kapı P12-P14, P17, Y18-Y19.
Bu belge **randevu iptal/telafi akışına dokunur** (en riskli nokta, etki analizi bölüm 4).

## 1. Akış
1. Öğrenci (ya da personel öğrenci adına) bir derse randevu ister, **geçerli hak yok** ve öğrencinin bu dersin **branş + türüyle eşleşen açık bir ödemesi var** (satış açılmış, ödeme karara bağlanmamış, havale). Bugünkü `HAK_YOK` yerine: randevu `onay_bekliyor` olarak oluşur (kontenjanı tutar, çakışma denetimi aynen çalışır), hak harcanmaz (`kullanildi` satırı yok), `yer_tutma` kaydı açılır (bitiş = şimdi + 24 saat).
2. Eşleşen açık ödeme yoksa davranış değişmez: `HAK_YOK` (yönetimle görüş / satış gerekir).
3. Ödeme **onaylanınca** (aynı işlemde): ödemeye bağlı açık yer tutmalar ders başlangıcına göre sırayla işlenir; yeni paketin bakiyesi yettiği kadarı `onaylandi` olur ve `kullanildi` -1 yazılır; kalanı yer tutma olarak sürer (kontenjan serbest bırakılmaz, 24 saat kuralı geçerli, bu durumda hak yetmedi bilgisi finans listesinde görünür).
4. Ödeme **reddedilince**: bağlı yer tutmalar iptal olur (kontenjan serbest, iade yok).
5. **Süre dolunca**: ödeme `kontrol` (dekont yüklendi) durumundaysa sayaç **donar** (iptal edilmez); `bekleniyor/eksik_bilgi/tutar_uyusmazligi/yanlis_hesap` durumunda ve süre geçmişse yer tutma iptal olur, kontenjan serbest, iade yok. `eksik_bilgi`ten dekont yeniden yüklenince sayaç kaldığı yerden devam etmez, 24 saat yeniden başlar (kötüye kullanım sınırı: öğrenci başına en çok 2 açık yer tutma bunu sınırlar).
6. Ders başlangıcı yer tutma bitişinden önce gelirse yer tutma dersin başlangıcında biter (rezervasyon kapanışı geçmiş derse yer tutulmaz; mevcut `RANDEVU_KAPALI` kuralı).

## 2. Veri modeli (migrasyon 0023)
`ders.yer_tutma` (randevu_id PK ve FK, odeme_id FK `paket.odeme`, ogrenci_id, bitis_at, durum `acik | onaylandi | suresi_doldu | odeme_reddedildi | iptal`, olusma_at, kapanma_at). Kısmi UNIQUE: öğrenci başına açık yer tutma en çok 2 (kısıt tetikleyicide, öğrenci profili kilidi altında sayılır; UNIQUE ile ifade edilemez). RLS: randevu ile aynı okuma kuralı. Uygulama rolü: ekler ve `durum/kapanma_at` günceller, silemez.
Randevu `durum` kümesi değişmez (`onay_bekliyor` zaten yer tutan küme). Durum geçişi `onay_bekliyor -> onaylandi | iptal` zaten izinli (0015).

## 3. Süre sonu mekanizması (karar gerektirmeyen seçim)
Repoda worker/pg-boss henüz **yok** (PLAN 12'de var, kurulu değil); bağımlılık eklemek yığın değişikliği sayılır ve bu dilimin kapsamı dışındadır. Bu yüzden:
- `yerTutmaSureleriniKapat(simdi)` idempotent servis işlevi: süresi dolmuş, ödemesi `kontrol` olmayan açık yer tutmaları iptal eder.
- **Tembel zorlama:** kontenjan sayımına giren her okuma/yazma yolundan önce (randevu oluşturma, Ders Bul doluluğu) süresi dolmuş yer tutmalar sayıma katılmaz. Bunun için `ders.yer_tutan_sayisi` ve kontenjan tetikleyicisi dolmuş yer tutmayı dışarıda bırakmaz; **bunun yerine** randevu oluşturma ve ödeme onayı öncesi aynı işlem içinde `yerTutmaSureleriniKapat` çağrılır (ilgili ders ve öğrenci kapsamında). Tam doğruluk için API sürecinde dakikada bir çalışan süpürücü eklenir (`setInterval`, tek süreç pilotu; çoklu süreçte `FOR UPDATE SKIP LOCKED`).
- pg-boss gelince aynı işlev iş olarak çağrılır; değişiklik yalnız tetikleyicidir.
Sınır: süpürücü ile ders başlangıcı arası pencerede dolu görünen bir kontenjan en çok bir dakika gecikmeyle açılır; kabul edilmiş sınır (pilot ölçeği).

## 4. Etki analizi
| Konu | Bugün | Değişiklik | Önlem |
|---|---|---|---|
| Randevu oluşturma | hak yoksa `HAK_YOK` | eşleşen açık ödeme varsa yer tutma | servis dallanması; hak yolu aynen |
| Randevu iptali | `onaylandi` iptalinde `iade` +1 (harcama_no eşleşmeli) | yer tutma iptalinde **iade yazılmaz** | `sureIciIptal` yalnız `onaylandi` içindir; `onay_bekliyor` iptali ayrı yol (yer tutma iptali). Test: net hak 0, iade satırı 0 |
| Ders iptali/telafi | `randevulariTelafiyeAl`: yer tutan randevulara telafi üretir | yer tutma randevusuna telafi yazılmaz (hak harcanmadı) | telafi, harcama satırı olmayan randevuyu atlar; yer tutma iptal edilir. Test |
| Kontenjan | `onay_bekliyor` sayar | aynı | değişmez |
| Kilit sırası | profil → oturum → randevu → paket | ödeme onayı: odeme → satış → (paket) → profil → randevu → paket | farklı sıra 40P01 üretebilir; aktör işlemi 3 kez yeniden dener. Test Y18 |
| Hak defteri | `kullanildi` randevu başına tek | yer tutma onayında yeni paketten `kullanildi` | mevcut `hakHarca` yolu |
| Denetim | | `yer_tutma.acildi/onaylandi/suresi_doldu/iptal` | tutar yazılmaz |

## 5. Uçlar
`POST /randevularim` ve `POST /randevular` mevcut; yanıt `yerTutma: {bitisAt, odemeId}` alanı kazanır (randevu görünümüne eklenir, öğrencide personel kimliği yok). `POST /randevularim/:id/iptal` yer tutma için de çalışır (hak iadesiz). Yeni uç yok; Finans listesi satış satırına `yerTutmaSayisi` ekler.

## 6. Testler (kapı P12-P14, P17, Y18, Y19)
P12 süre sınırı ± 1 sn ve iade yok; P13 üçüncü açık yer tutma reddi (yarışta dahil); P14 ödeme onayı yer tutmayı tek işlemde onaylar, hak yetmezse kalanı yer tutma kalır; ret → iptal; `kontrol` iken dolmaz; ders iptali/telafi yer tutmaya telafi yazmaz; Y18 süre sonu işi ile eşzamanlı onay; Y19 son kontenjana yer tutma + hak sahibi randevu (tek kazanan).
