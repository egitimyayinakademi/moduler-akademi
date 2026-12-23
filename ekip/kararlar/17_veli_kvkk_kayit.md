# Veli randevusu ve ödemesi, KVKK metni, ders kaydı (23 Ara 2026)

Dayanak: rapor 19 madde 5-8, PLAN 5 ve 13. Migrasyon **0032** ve **0033** (gerekçeleri dosya başlarında) + `db/grants/akademi_app.sql`. **Canlıya 23 Ara 2026'da alındı (kod 6e7e2dc).** Kullanıcı "tüm sistemi bitir, bana bir şey sorma" dedi; aşağıdaki seçimler geliştirmede yapıldı, kendisine bildirildi, hepsi geri alınabilir. Yasal metinler ve kayıt düzeni hukuk görüşünden geçmedi.

## Veli randevusu (0032)
- Yalnız **13 yaş altı** çocuk adına: ders bulma, randevu, iptal, plan itirazı. 13-17 yaş kendi hesabını kullanır, veli izler. Bağlantının `randevu_yetkisi` kapalıysa veli yapamaz.
- Hak, süre, kontenjan ve yer tutma kuralları öğrencininkiyle aynı kod yoludur; denetimde `kaynak: "veli"` yazılır.
- Yeni izinler yalnız veli rolünde: `cocuk.randevu.olustur`, `cocuk.randevu.iptal`.

## Veli ödemesi (0032)
- **Etkisi:** hak ve para yazım yolu değişmedi; yalnız ödemeyi başlatabilen kişi genişledi. Veli onaylayamaz (`odeme_a_app_durum_kilidi`).
- 18 yaş altı çocuğun açık ödemesinde kart (anahtar varsa) ve havale dekontu. 13-17 yaş öğrenci de ödeyebilmeye devam eder. Bağlantının `odeme_yetkisi` aranır.
- Kartta iyzico'ya velinin kendi adı, e-postası ve telefonu gider.
- Veli banka bilgisini görür; eşleştirme kodunu ve finansın notunu yalnız ödeme açıkken görür. Yüklenen dekontu indiremez, ret gerekçesini görmez.

## KVKK metni (0033)
- Ayarlar > Yasal metinler: `ayar.duzenle`, gerekçe, yeniden doğrulama. **Metin boş başlar, uydurulmaz**; boşken hiçbir ekranda görünmez. Her kayıt yeni sürümdür, eskisi silinmez.
- Aydınlatma bilgilendirmedir, onay değildir: öğrenci ve velide şerit çıkar, "Okudum" kişi ve sürümle saklanır, hiçbir işlemi engellemez. Girişsiz sayfa `/aydinlatma`; giriş, davet ve Profilim'den bağlantı.
- Yönetimin öğrenci kaydındaki KVKK kutusu değişmedi.

## Ders kaydı (0033)
- Yalnız bağlantı tutulur (https, Zoom ya da Google Drive); video platforma yüklenmez. Ekleyen: dersin öğretmeni ya da `takvim.duzenle`; ders başladıktan sonra.
- **Açık rıza:** 18+ kendisi, 18 yaş altı için velisi, Profilim'den verir ve geri alır. İzin metni girilmemişse özellik kapalıdır. Metin değişince yeniden sorulur. 18 yaşını dolduranda velinin izni geçmez.
- Bir katılımcının izni eksikse kayıt eklenemez; sonradan geri alınırsa kayıt herkese kapanır. Öğretmen yalnız eksik sayısını görür, kim olduğunu görmez.
- Derse gelmeyen izleyemez. Ders bitiminden 30 gün sonra bağlantı kapanır ve günlük işle silinir. **Zoom/Drive'daki video elle silinir.**
- Bağlantı istek anında verilir ve görüntüleme denetime yazılır; değeri denetime, günlüğe yazılmaz.

## Canlıya alma (ayrı onay ister)
Yedek → 0032, 0033 → grants → api, worker ve web imajı (web şart: `Caddyfile.web` yol listesine `/yasal-metinler` eklendi). Yeni ortam değişkeni ve kuyruk yok. Sonra kullanıcı Ayarlar'dan iki metni ve banka bilgisini girer. 0033 down, girilen metinleri ve izin kayıtlarını siler; canlıda kullanılmaz.

Testler: `apps/api/test/veli-kvkk-kayit-pg.test.ts`, `apps/web/e2e/ortak/veli-kvkk-kayit-gercek.spec.ts`, `cocuk`, `yasal` özellik testleri. Gözden geçirme: `ekip/raporlar/20_veli_kvkk_kayit_inceleme.md`.
