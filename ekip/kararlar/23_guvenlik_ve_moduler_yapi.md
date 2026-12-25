# 23: Güvenlik düzeltmeleri ve modüler yapıya hazırlık

Dayanak: kullanıcı, 2026-12-25: "tüm güvenlik ve kod yapısını incele ve bir plan çıkartarak tüm her şeyi baştan sona bana sormadan düzenlemeye başla."
Sınır: canlıya alma bu isteğin dışındadır, ayrı onay ister. Migrasyon yok. Yığın değişmez, yeni çalışma zamanı kütüphanesi yok.

## Güvenlik işleri

| İş | Karar |
|---|---|
| Ödeme onayı | Şifre onayı ister (son 5 dakikada verilmişse sormaz). |
| Dekont sayısı | Bir ödemeye en çok 10 farklı dosya. Aynı dosyanın tekrarı sayılmaz. |
| Genel istek sınırı | IP başına, bellekte, dakikada 1200 istek (okul gibi tek IP'den çıkan kalabalık takılmasın); girişsiz kart dönüşünde 30. Aşılırsa 429 `COK_ISTEK`. |
| Web kabuğu | CSP başlığı Caddy'de. |
| Oturum süresi | Yönetim (yönetici hesabı) web 3 gün, mobil 7 gün. Diğer hesaplar 14/30 gün. |
| Sunucu imajı | Yalnız çalışma zamanı bağımlılıkları. |
| Araçlar | Bilinen açığı olan pnpm, vite, vitest sürümleri yükseltilir. |

### Ödeme akışına etkisi
Değişen tek şey onayın önündeki kapıdır: `POST /odemeler/:id/onayla` son 5 dakikada şifre girilmemişse 403 `YENIDEN_DOGRULAMA_GEREKLI` döner ve hiçbir kayıt yazmaz. Tutar, hak yazımı, dört göz ve idempotency aynı kalır. iyzico ile gelen ödemeler bu uçtan geçmez, etkilenmez. Finans kullanıcısı arka arkaya onaylarken şifreyi en çok 5 dakikada bir girer.

## Yapı işleri

Tek uygulama ve tek veritabanı kalır. Değişen, API kodunun katman yerine alana göre gruplanmasıdır:

1. Modül sınırları ve izinli bağımlılıklar yazılır; sınırı aşan içe aktarmada düşen bir test eklenir.
2. `depo/arayuzler.ts` alanlara bölünür, servislerdeki SQL depoya iner, tek döngüsel bağımlılık kırılır.
3. Modüller tek tek taşınır; para ve randevu en sonda. Davranış değişmez, her adım testle doğrulanır.

## Bu işin dışında
SMTP, yedek (karar 45) ve deponun GitHub görünürlüğü kullanıcıdadır.
