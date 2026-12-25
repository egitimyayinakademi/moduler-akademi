# 25: Güvenlik düzeltmeleri ve modüler yapı incelemesi (2026-12-25)

Kapsam: `ekip/kararlar/23`. İki birleştirme: PR 27 (güvenlik, araçlar, CI) ve modül taşıması. Migrasyon yok. 25 Ara 2026'da canlıya alındı (6844a52).

İnceleme ayrı bir turda, aynı oturumda yapıldı; başka bir kişi ya da ikinci bir model bakmadı.

## Modül taşıması davranışı değiştirdi mi?
| Denetim | Sonuç |
|---|---|
| Taşınan 111 dosya, içe aktarma ve yorum satırları dışında satır satır karşılaştırıldı | 110'u aynı; `app.ts` içinde yalnız bir dinamik içe aktarma yolu değişti |
| Rota listesi (179 kayıt) | aynı |
| İzin ve yeniden doğrulama kullanımı | aynı |
| Taşımadan önceki hazırlık (SQL'in depoya inmesi, `rota/index` bölünmesi) | fark elle okundu; sorgular ve sıraları aynı |
| Sınır testi | beş ayrı ihlal eklenerek denendi, beşini de yakaladı |

## Güvenlik değişiklikleri
Ödeme onayı kapısı, dekont kilidi, istek sınırı, oturum süresi ve CSP yeniden okundu; düzeltme gerektiren bulgu çıkmadı. Bilinen sınırlar:
- İstek sayacı bellektedir. API birden çok süreçle çalıştırılırsa sınır süreç başına olur.
- Mobil oturum süresi istemcinin kendini mobil diye tanıtmasına bağlıdır; yönetici için üst sınır her durumda 7 gündür.
- Süre değişikliği yalnız yeni girişlerde geçerlidir; açık oturumlar eski süresini tamamlar.

## Testler
- Taşınmış kodla yerelde API (861 test; bir yarış testi düzeltilip yeniden koşuldu), `tests/pg` ve `tests/guvenlik`, e2e (web 40, mobil 34, yatay 6) geçti. `tests/guvenlik` içindeki B-25 bilinen ve bilerek açık bırakılmış kayıttır.
- PR 27 birleştikten sonra `yayin-faz2` üzerindeki GitHub koşusu uçtan uca testlerle birlikte yeşil.
- Rastlantıya bağlı dört test düzeltildi (`oturum-pg`, `duzeltme-is-listesi-pg`, `aranacaklar-pg`, `yoklama-pg`). Hepsinde ürün davranışı doğruydu; beklenti istek sırasına ya da rastgele kimlik sırasına bağlıydı.
- API ve worker, üretim imajı üzerinde yeni kaynakla başlatıldı.

## Denenmedi
Gerçek iyzico dönüşü; canlıda oturum açılmış ekranlar ve ödeme onayındaki şifre adımı. İmaj, yeni kodla canlı sunucuda sıfırdan derlendi.
