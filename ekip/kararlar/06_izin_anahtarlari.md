# İki kişi onayı: izin anahtarları

Tarih: 2026-11-05. Sahip: backend-developer. Dayanak: PLAN.md Bölüm 3 matrisi ("İade onayı", "Hak düzeltme" satırları) ve kural "talep eden ≠ onaylayan (tutar fark etmez)".
Kod: `packages/shared/src/yetki.ts` (`IKI_KISI_ONAY_IZINLERI`), dört göz denetimi `packages/shared/src/dort-goz.ts`.

| İzin anahtarı | Anlam | Süper yön. | Yönetici | Finans | Planlama | Destek |
|---|---|---|---|---|---|---|
| `iade.talep` | İade talebi açar | evet | evet | evet | hayır | hayır |
| `iade.onayla` | İade talebini onaylar | evet | evet | evet | hayır | hayır |
| `hak.duzelt` | Hak düzeltme talebi açar | evet | evet | hayır | hayır | hayır |
| `hak.duzelt.onayla` | Hak düzeltmeyi onaylar | evet | evet | hayır | hayır | hayır |

Kural: izin tek başına yetmez; aynı kayıtta talep eden ve onaylayan farklı kişi olmalıdır (`ikinciOnayGerekli`, 403 `IKINCI_ONAY_GEREKLI`). Kimlik karşılaştırması NFC + kenar boşluğu + küçük harfe normalize edilir (büyük/küçük harf farkı atlatma sayılmaz).
Atama kaynağı: matriste ilgili satırda en az "düzenle" olan rol hem talep hem onay izni alır (`iade` ve `hak_duzeltme` alanları). Öğretmen, öğrenci, veli bu izinleri alamaz.

Not (veri mimarı): DB `kimlik.izin` kataloğundaki kodlar (`iade.onay`, `hak.duzeltme_onay` vb.) bu anahtarlarla henüz hizalı değil; migrasyon tarafında bu dört kod eklenip `kimlik.rol_izin` ile yukarıdaki tabloya göre bağlanmalıdır. API yalnız bu dört kodu kullanır.

Yanıt sızıntısı: 403 `YETKISIZ` gövdesi izin anahtarını içermez (`parametreler: {}`); gerekli izin yalnız sunucu günlüğüne yazılır.
