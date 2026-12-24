# Planlama tek takvimde (24 Ara 2026)

Dayanak: kullanıcı sesli görüşmede tarihli işlerin takvimde görünmesini ve eklemenin takvimden yapılmasını istedi, "Olur düzenle" dedi. Aşağıdaki ayrıntılar sorulmadan seçildi, geri alınabilir. **Yalnız web kodu: API, izin ve migrasyon değişmedi. 24 Ara 2026 22:05'te kullanıcı onayıyla canlıya alındı (b6a24a8).**

| Konu | Karar |
|---|---|
| Ders ekleme | Web: boş saate ya da (Ay'da) boş güne tıklanır; form o gün ve saatle açılır. Sütun başındaki "+" klavye yoludur. Telefon: Hafta'da her günün "+" düğmesi, Gün'de "Bu güne ders ekle". Geçmişe eklenmez. |
| Dersi yönetme | Takvimde derse basınca Dersler ekranındaki panelin aynısı açılır: yayınla, öğrenci ekle, düzenle, öğretmeni değiştir, iptal. "Dersler'de yönet" bağlantısı kalktı. |
| Öğretmen atama | Hafta blokları öğretmenin adını yazar. Gün görünümünde dersi olmayan öğretmenler de görünür (web sütun, telefon katlı liste); oradan ekleme o öğretmenle açılır ve yalnız verebileceği kurslar listelenir. |
| Yeni öğretmen | "Öğretmen ekleme" iki anlama gelebilir: derse atama ve yeni hesap. İkisi de var. Ders formundaki "Yeni öğretmen ekle" hesabı açar; gerekçe, şifre onayı ve tek seferlik davet bağlantısı Öğretmenler ekranıyla aynıdır. Bitince forma o öğretmen seçili dönülür. |
| Kurs ve branş | Kendi tarihleri yok: takvimde tek "Kurs" süzgeci (branş ya da kurs). Seçili kurs yeni ders formuna dolu gelir. |
| Menü | Kurslar ve Branşlar, Öğretmenler başlığından Takvim başlığına taşındı; adres ve izin aynı. Dersler listesi duruyor. |

Bu arada düzelen hata: telefonda Gün görünümündeyken gün şeridi öbür günleri hep 0 ders gösteriyordu. Sürükle-bırak yok (L-20). Pazar sütunu eskisi gibi yalnız dersi varsa çıkar; Pazar'a ders Ay görünümünden ya da "Yeni ders"ten eklenir.

## Gözden geçirme ve testler (gözden geçiren, kodu yazanla aynıdır)
- Yetki: ekleme ve yönetme düğmeleri `takvim.duzenle`, öğretmen ekleme `ogretmen.duzenle`, boş öğretmen listesi `ogretmen.goruntule` ister; karar yine sunucudadır.
- Web birim 721/721; e2e (gerçek API, PostgreSQL 18, Chrome) 80 geçti, 13 atlandı, 0 düştü. Yeni senaryo: `apps/web/e2e/ortak/takvim-plan-gercek.spec.ts`. Tip denetimi ve derleme temiz. API, `tests/pg`, `tests/guvenlik` koşulmadı: o kod değişmedi.
- Yeni öğretmeni ders formundan ekleme sahte yanıtlı birim testiyle sınandı, gerçek API ile değil (aynı uç Öğretmenler ekranında gerçek API ile sınanıyor).
