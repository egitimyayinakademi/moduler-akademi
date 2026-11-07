# QA ve Güvenlik Raporu — Tur 1 (bağımsız analiz)

Hazırlayan: qa-security-engineer. Kaynaklar: CLAUDE.md, PROTOKOL.md, PLAN.md v4, MOBIL_PLAN.md, prototip-v3. Kod/dosya değiştirilmedi.

## 1. Test stratejisi
| Katman | Kapsam | Araç önerisi | Kapı |
|---|---|---|---|
| Birim | Hak defteri bakiyesi, iade formülü (kalan hak x paket fiyatı / ders sayısı), iptal süresi, yaş/veli kuralları, çakışma, yetki matrisi fonksiyonları, durum geçişleri | Vitest | PR'da zorunlu, çekirdek modüllerde dal kapsamı >= %90 |
| Entegrasyon | Gerçek PostgreSQL (test veritabanı), transaction/kilit, webhook idempotensi, kuyruk işleri (hatırlatma, min kontrolü), API yetki testleri (her uç nokta x her rol matrisi) | Vitest + test DB, iyzico sandbox ve sahte WhatsApp/SMS | Her birleştirmede |
| Uçtan uca | Kritik akışlar web (Playwright masaüstü) ve mobil (Playwright iPhone/Android emülasyonu + gerçek cihaz turu) ayrı koşar | Playwright | Gece + sürüm öncesi |
| Özel | Eşzamanlılık (yarış) testi, güvenlik taraması (OWASP ASVS L2 listesi, bağımlılık taraması), yük (pilot ölçeği x3), erişilebilirlik (axe + tema denetimi), yedekten geri dönme tatbikatı | k6, axe, npm audit | Faz 4 |
İlke: Ödeme ve hak defteri için mutlaka gerçek DB ile test; mock'a güvenme. Kritik doğruluk kuralları (PLAN 14) otomatik testle korunur, atlanamaz. Zaman bağımlı kurallar için sahte saat (clock injection) şart.

## 2. Kritik akışlar: kabul/test ölçütleri
Her akışta web (W) ve mobil (M) ayrı geçer; sonuç aynı (işlev eşitliği), düzen farklı.

### 2.1 Kayıt (yönetim açar, MVP)
- Ortak: doğum yılından yaş hesaplanır; <18 için veli zorunlu, veli yoksa kayıt tamamlanmaz; <13 için giriş hesabı açılmaz; KVKK/izin kaydı tarihli saklanır; kod doğrulama; çift kayıt (aynı telefon/e-posta) engellenir; ikinci veli en fazla 2, gerekçe + denetim kaydı.
- W: sihirbaz adım doğrulaması, taslak saklama, Ctrl+K ile bulma. M: tam ekran adımlar, klavye açıkken alan görünür, 16 px yazı, taslak uygulama kapanınca korunur.
- Negatif: doğum yılı 1900/gelecek, 3. veli, 13 yaş altına şifre, veli hesabı olmayan <18 kaydı, kodu 5 kez yanlış girme, kodun süresi dolması.
- Sınır: tam 13 ve tam 18. yaş günü geçişi (yaş değişince hesap/veli bağı ne olur?).

### 2.2 Ödeme (iyzico + havale/dekont)
- iyzico: hak yalnız doğrulanmış webhook ile; aynı webhook 2 kez/eş zamanlı gelse tek hak satırı; imza/ödeme kimliği/tutar sunucuda doğrulanır (istemci "başarılı" demesi geçersiz); belirsiz sonuçta tekrar ödemeye yönlendirmeden önce sorgulama; 3D doğrulama yarıda kopma; sandbox hata kodları.
- Dekont: yükleme tür/boyut/içerik doğrulaması; onay yalnız finans/yönetim; ara durumlar (eksik bilgi, tutar uyuşmazlığı, yanlış hesap, reddet); onaylayan kendi bildirdiği ödemeyi onaylayamaz; onay sonrası tek hak tanımı; geçerlilik başlangıcı = onay tarihi.
- W: dekont dosya seç, tablo + panel. M: kamera/galeri, iş kuyruğu kartı, onayda biyometrik yeniden doğrulama; web'de eşdeğer yeniden doğrulama (şifre/kod) olmalı.
- Negatif: tutarı değiştirilmiş istek, başkasının ödeme kimliği, 18 yaş altı için öğrencinin ödeme yapması (kural: veli öder).

### 2.3 Yoklama ve ders tamamlama
- Tüm katılım girilmeden "tamamla" reddedilir (sunucuda); yalnızca dersin öğretmeni girer; yönetim düzeltmesi denetim kaydıyla; 24 saat içinde girilmezse yönetici uyarısı ve ders "tamamlandı" sayılmaz; "Katılmadı" hak düşürür, "Öğretmen yapamadı" düşürmez ve telafi doğurur; tamamlanmış yoklamanın sonradan değişimi hak defterine düzeltme satırı yazar (satır silinmez).
- W: tablo, toplu işaretleme. M: öğrenci başına 3 büyük düğme, "Hepsi katıldı", sabit "Dersi tamamla"; geri alma 6 sn.
- Negatif: başka öğretmenin dersine yoklama, iptal edilmiş derse yoklama, roster dışı öğrenciye yoklama, aynı yoklamanın çift gönderimi.

### 2.4 İptal / telafi / iade
- Öğrenci iptali: süre içinde (varsayılan 6 saat) iade/aktarım/fark seçeneği, dışında reddedilir; sunucu saatiyle karar verilir (istemci saati güvenilmez); sınırda (tam 6:00:00) davranış tanımlı olmalı.
- Akademi/öğretmen iptali: hak kaybolmaz, 60 gün telafi otomatik; toplu iptal öncesi etkilenen liste + gerekçe + onay; tekrar çalıştırma çift telafi üretmez.
- Min katılımcı otomatik iptali (24 saat önce): iş tam bir kez çalışır, bildirim bir kez gider, telafi tanımlanır; iş sırasında son anda kayıt olan öğrenci tutarlı.
- İade: tutar formülü, kısmi/tam iade durumları, iyzico iade API hatasında hak/ödeme/ekran tutarsızlığı oluşmaz (saga/telafi işlemi).
- Tutarlılık testi: iptal/telafi/iade sonrası ödeme, paket, hak, randevu, bildirim ekranları W ve M'de aynı sayıyı gösterir.

### 2.5 Ders hakkı (hak defteri)
- Defter yalnız satır ekler (UPDATE/DELETE DB düzeyinde engelli); bakiye satırlardan türer; bir hak iki randevuda harcanmaz; çoklu pakette bitiş tarihi en yakın olandan düşer; süre dolunca hak yanar, 7 ve 1 gün öncesi bildirim; elle düzeltme yalnız Süper yönetici/Yönetici, gerekçeli.
- Yarış: son kontenjana 2 kişi, son hakka 2 randevu isteği (iki sekme/iki cihaz); biri başarılı, diğerine açık mesaj. Test 100 paralel istekle tekrarlanır.
- Çakışma: öğretmen ve öğrenci çakışması sessizce geçmez; seri (tekrar) oluştururken tek oturum çakışması tüm seriyi mi bozar, kısmi mi oluşur? (bkz. belirsizlikler).

## 3. Rol/yetki sızıntı senaryoları (her biri otomatik API testi)
1. Öğrenci A, B'nin randevu/hak/ödeme/dekont/bildirim/profil kimliğini (IDOR) URL ve API'den dener: 403/404 beklenir (404 tercih, varlık sızdırma yok).
2. Veli yalnız bağlı çocuğu görür; bağ kaldırılınca (ikinci veli çıkarılınca) erişim anında kesilir; 13+ çocuğun kendi iç notları/yazışmaları veliye açılır mı sınırı belirlenmeli.
3. Veli, 13 yaş üstü çocuk adına randevu almayı dener: reddedilmeli (kural); 13 altı için izinli.
4. Öğretmen yalnız kendi derslerinin rosterını görür; öğrenci telefon/veli bilgisi gerekmedikçe maskelenir; başka öğretmenin yoklamasını değiştiremez; kendi müsaitliğini giremez (yalnız yönetim).
5. Planlama rolü finans verisini, Destek rolü ödeme onayını, Finans rolü hak düzeltmeyi yapamaz; matris her satır x her rol için üretilmiş testle doğrulanır (PLAN 3 tablosu test verisi olur). "Personel ve yetkiler" yalnız Süper yönetici.
6. Yetki yükseltme: kullanıcı kendi rolünü/yetkisini PATCH ile değiştiremez; kitle atama (mass assignment) alanları beyaz liste.
7. Yetkisiz rol URL'yi elle yazar / gizli menü ucunu çağırır (PLAN 14 kuralı); mobilde derin bağlantı (WhatsApp/push) ile yetkisiz ekran açma; derin bağlantı sonrası oturum yoksa girişe, sonra hedefe yönlendirme (açık yönlendirme açığı yok).
8. Ders kaydı linki: yalnız o dersin katılımcısı, rıza vermeyen hariç; 30 gün sonra erişim kapanır; link paylaşıldığında üçüncü kişi izleyememeli (imzalı, süreli, kullanıcıya bağlı URL).
9. Dekont dosyaları: kimlik doğrulamalı, kısa ömürlü imzalı URL; yol gezinmesi (path traversal); dosya adı tahmin edilemez; başkasının dekontu indirilemez.
10. Oturum: rol değişince/hesap askıya alınınca açık oturumlar düşer; uzaktan çıkış; eski mobil sürümde yetkisiz uç nokta.
11. Denetim kaydı: hassas işlemler (iade, hak düzeltme, ödeme reddi, yetki, toplu iptal) kayıtlı; kayıt silinemez/değiştirilemez; kaydı yalnız yetkili okur.

## 4. Ödeme ve kişisel veri güvenlik riskleri
- Webhook sahteciliği: imza + kaynak doğrulama, tekrar saldırısı (replay), idempotensi anahtarı veritabanında benzersiz kısıt.
- Tutar/para birimi istemciden alınmaz; kuruş yuvarlama (ondalık yerine tamsayı kuruş); indirim negatif/aşırı olamaz.
- Kart verisi tutulmaz; günlüklere (log), hata izlemeye (Sentry vb.) ve WhatsApp mesajlarına kişisel veri/ödeme verisi sızmamalı (log temizleme testi).
- 18 yaş altı veri: KVKK özel dikkat; veri minimizasyonu, saklama/silme süresi [DOĞRULA]; hesap silme ve veri dışa aktarma yolu testli.
- Kaba kuvvet: giriş, kod doğrulama (OTP), parola sıfırlama için hız sınırı + hesap bazlı kilit; OTP en az 6 hane, tek kullanımlık, kısa ömürlü; SMS/WhatsApp pompalama (maliyet saldırısı) için telefon başına limit.
- Yönetim hesaplarında 2FA [ÖNERİ: zorunlu] -> zorunlu olmalı; kurtarma akışı sosyal mühendisliğe kapalı olmalı.
- CSV içe aktarım: formül enjeksiyonu (=, +, -, @), kodlama (Türkçe karakter, BOM), mükerrer, hatalı satır raporu, geri alma; dışa aktarımda da formül kaçışı. Yetkisiz kullanıcı içe aktaramaz.
- Web: CSRF, XSS (öğrenci notu, ders adı, destek metni), güvenlik başlıkları (CSP, HSTS), CORS, rate limit, SSRF (ders linki elle girilir: yalnız http/https, javascript: reddi, açık oturumlu panelde link açılırken noopener).
- Mobil: Capacitor WebView'da token güvenli depolama (Keychain/Keystore, localStorage değil), ekran görüntüsü/önbellek içinde kişisel veri, çevrimdışı önbellekte kişisel verinin çıkışta silinmesi, biyometrik atlatma (yalnız yerel kapı olmamalı; sunucu yeniden doğrulamayı da istemeli), sertifika sabitleme düşünülmeli.
- Yedek: şifreli, sunucu dışı, geri dönme testi; yedekte kişisel veri erişim denetimi.
- Bildirim: yanlış alıcıya WhatsApp (veli/öğrenci telefon değişimi), ticari ileti ayrımı ve İYS [DOĞRULA], onaysız gönderim engeli.

## 5. Belirsizlik ve çelişkiler (karar/yanıt gerekli)
1. **13 yaş altı politikası çelişkisi:** PLAN Bölüm 5 kesin "13 altı girişsiz, veli üzerinden", ama MOBIL_PLAN Bölüm 8 ve 11 hâlâ "netleştirilmeli / 13 yaş altı politikası" açık diyor; MOBIL_PLAN "karanlık tema gerekli mi?" ve "salt okunur yeterli mi?" da hâlâ açık yazıyor, oysa PLAN kararlı. Belgeler arası tutarsızlık, test ölçütü yazmadan önce temizlenmeli.
2. **Veli kapsamı:** Bölüm 4 "veli yalnız 18 yaş altı" (CLAUDE.md sabit karar); 18 yaşına giren öğrencinin velisi ne olur (erişim otomatik kesilir mi, bekleyen ödemeler/bildirimler)? Tanımsız.
3. **İptal/kontrol sırası:** Min kontrolü 24 saat önce, ücretsiz iptal 6 saat; ama "ders saati değişikliği 24 saate kadar" ve hatırlatma 24 saatle aynı anda; olay çakışması (aynı dakikada iptal + min kontrolü) sıralaması tanımsız.
4. **"Süre dışında iptal yapılamaz" ile "geç iptal -> hak düşer" ve "yönetim istisna tanıyabilir"** çelişkiye açık: iptal reddi mi, yoksa iptal ama hak yanması mı? Prototipte metin netleştirilmeli.
5. **Hak düzeltme yetkisi:** Matris "Yönetici: düzenle", "Hassas işlemler onay ister"; ancak "düzenle" ile "tam" arasındaki fark (iade onayında 'düzenle' = onaylayabilir mi?) belirsiz. Dört göz ilkesi (talep eden != onaylayan) yok; önerilir.
6. **Çoklu paket + iade:** İade formülü paket başına mı, hangi paketin hakkından düşülmüş sayılacak (en yakın bitiş sırası)? İndirimli satışta "paket fiyatı" liste mi ödenen mi? Tutar farkı hatasına açık [DOĞRULA muhasebe].
7. **Telafi hakkı:** Hangi branş/öğretmenle kullanılır, süre sonunda yanar mı, telafiye telafi olur mu? Telafi 60 gün; paket süresinden uzunsa?
8. **Kısmi ödeme:** Durum sözlüğünde "Kısmi ödeme/Kısmi iade" var, MVP'de kısmi ödeme/taksit yok; dekont "tutar uyuşmazlığı" durumunda kısmi tutar akıbeti belirsiz.
9. **Eşitleme:** "Saniyeler içinde" için SLA yok; çakışma uyarısı ("kayıt az önce değişti") iyimser kilit mi? Ölçülebilir kabul ölçütü eksik (öneri: p95 < 5 sn).
10. **Biyometrik yeniden doğrulama** yalnız mobilde tanımlı; web eşdeğeri (şifre/OTP) PLAN'da yok -> işlev eşitliği testi yazılamıyor. Biyometri başarısız/yoksa yedek yol da tanımsız.
11. **Çevrimdışı:** Salt okunur önbellekte eski ders linki/hak gösterilebilir; bayat veri ile yanlış karar riski (ör. iptal edilmiş ders). Önbellek yaşı ve "güncel olmayabilir" uyarısı gerek.
12. **Ölçek, bütçe, tarih [AÇIK]:** Performans hedefi koyamıyoruz; yük testi eşiklerini ölçek gelene kadar varsayımla (örn. 500 öğrenci, 30 öğretmen) yazacağım.
13. **Zaman dilimi/yaz saati:** Türkiye UTC+3 sabit; yine de saatler UTC saklanıp TR gösterilmeli, ders yarısı gece geçişi (23:00-00:00 dersi, HOURS 08-00) test edilmeli.
14. **Seri (tekrarlı) ders:** Tek oturum değişikliği/iptali "yalnız bu / bu ve sonrası / tüm seri" davranışı tanımsız; hak ve telafi etkisi belirsiz.
15. **İkinci veli:** Bildirim her ikisine; ödeme yetkisi ve randevu yetkisi iki veli arasında nasıl paylaşılıyor, ihtilaf (biri iptal eder, diğeri alır)? Tanımsız.
16. **Prototip uyarıları:** Prototipte 12 yaşındaki Defne bir velinin altında (doğru), ancak ekranlarda "Kimin için?" ayrımı test verisi olmalı. Yetki yalnız istemcide (sahte veri): prototip hiçbir güvenlik kanıtı vermez; "prototipte gizli" = "güvenli" varsayımı yapılmamalı.

## 6. Önerilen sonraki adımlar
1. Lider 5. bölümdeki 1, 4, 5, 10, 14 numaralı maddelere karar versin (kabul ölçütlerini bunlar bloklar).
2. data-architect: hak defteri için DB kısıtları (append-only, benzersiz idempotensi anahtarı, kontenjan/hak kilitleri) tasarlasın; QA bunlara özel yarış testini yazar.
3. backend-developer: rol x uç nokta yetki matrisini makine okunur (JSON/TS) yazsın; QA testleri buradan üretir.
4. Faz 0'a test altyapısı dahil: CI, test DB, sahte saat, iyzico sandbox, Playwright web+mobil profili.
5. "Bitti" kapısı: her görev için önce senaryo listesi (bu belgedeki ölçütlerin ayrıntısı) yazılır, sonra uygulama.
