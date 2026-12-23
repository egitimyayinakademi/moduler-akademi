# Gözden geçirme: veli işlemleri, KVKK metni, ders kaydı (23 Ara 2026)

Kapsam: migrasyon 0032-0033, grants, yeni ve değişen uçlar, web ve mobil ekranlar (karar 17). Ayrı turda güvenlik, yetki ve para odağıyla okundu. **Gözden geçiren, kodu yazanla aynıdır.**

## Sonuç: açık Kritik/Yüksek bulgu yok
| Bakılan | Bulgu |
|---|---|
| Çocuk sahipliği | Randevu, dekont, kart ve kayıt uçlarında yoldaki çocuk hem serviste hem DB'de aranır; başkasının çocuğu 404. Yaş ve bağ her istekte yeniden hesaplanır. |
| RLS genişlemesi | `rls_randevu_yaz`, `yer_tutma_ekle`, `dekont_ekle`, `odeme_guncelle` yalnız koşullu veliye açıldı. 13-17 yaş, kapalı yetki ve biten bağ `tests/pg/11` içinde sınanır. |
| Para | Veli ödemeyi yalnız `kontrol` durumuna geçirebilir, notu değiştiremez, onaylayamaz. Hak yazımı aynı işlevdedir. |
| Çift ödeme | Öğrenci ve veli aynı ödeme için ayrı kart sayfası açabilir. İkinci başarılı ödeme hak yazmaz, `cakisma` olarak finansa bildirilir (0030); para iadesi elle yapılır. Kabul edilen risk. |
| Kayıt bağlantısı | Tabloya uygulama rolünün yetkisi yok; bağlantı listede, denetimde ve hata yanıtında yok. İzin her açılışta yeniden denetlenir. |
| Rıza | Sürüm uyuşmazsa reddedilir; geri alma her sürümde çalışır; öğretmen kimin izin vermediğini görmez. |
| Metin | Düz metin olarak çizilir (HTML yok). Yalnız ekleme; yazma izin, gerekçe ve yeniden doğrulama ister. |

Bu işte düzeltilenler: veli Genel Bakış'taki bağlantılar tarayıcı mavisiyle çıkıyordu; iptal edilen randevu veliye "Öğrenci iptal etti" diyordu (iptali veli de yapabilir).

Kalan risk: (1) açılmış Zoom/Drive bağlantısı kopyalanabilir, platform kapatınca video silinmez; (2) kart yolu gerçek iyzico ile denenmedi (anahtar yok); (3) metinler ve rıza düzeni hukuk görüşü bekler.

## Testler
- `db:test` 82/82. API 796/798: düşen ikisi (`oturum-pg` "paralel doğru kodu kaybeden", `duzeltme-is-listesi-pg` "paralel iki yönetim düzeltmesi") bilinen dalgalı yarış testleri; tek başına yeniden koşunca geçti.
- Web birim 649/649. `tests/guvenlik` ve `tests/pg`: düşenler yeni işlev/tablo listeleriydi, güncellendi, ilgili dosyalar yeniden koşuldu. Geriye bulut veritabanına özgü ICU testi (`04_eposta_tekillik`) kalır.
- Tarayıcı: 69 geçti, 5 düştü (Ayarlar taklidinde yeni uç eksikti; düzeltildi, geçti). Kapı koşumu (üç tekrar, performans) yapılmadı.
