# Gözden geçirme: ekranlar, Aranacaklar ve paket isteği (24 Ara 2026)

Kapsam: karar 20, migrasyon 0039. Güvenlik, yetki ve kişisel veri odağıyla okundu. **Gözden geçiren, kodu yazanla aynıdır.**

## Sonuç: açık Kritik/Yüksek bulgu yok
| Bakılan | Bulgu |
|---|---|
| Aranacaklar | Yalnız `ogrenci.duzenle`; hem rotada hem DB işlevinde. Yanıtta telefon ve e-posta yok. Numara yalnız "Ara"ya basınca, denetime yazan eski uçlardan. |
| Paket isteği | Öğrenci yalnız kendisi, veli yalnız ödeme yetkili olduğu 18 yaş altı çocuk için. Başkasının kimliği 404. Çift dokunuş tek istek, tek bildirim (profil kilidi). |
| 0039 | İki yeni tabloya uygulama rolünün hiç yetkisi yok, RLS açık ve politikasız. DEFINER işlevlerde sabit `search_path`, PUBLIC'ten geri alma; izin listeleri `tests/pg` 01 ve 09'da. |
| Finans verisi | Bekleyen ödeme sayısı yalnız `finans.goruntule` ile döner, yoksa null. |
| Para ve hak | Yazan yol değişmedi; yeni işlevler yalnız okur. |

Kalan risk: (1) hazır WhatsApp metni personelin kendi telefonundan gider, metni kişi değiştirebilir, sistem gönderimi görmez. (2) Paket istekleri ve aranacaklar listesi 200 satırla sınırlı.

## Testler (bulut, PostgreSQL 18.6 ICU en-US, Chrome)
- Web birim 711/711, `db:test` 82/82, tip denetimi temiz.
- API: 827 geçti, 5 atlandı, 5 düştü. Dördü yeni alanları beklemiyordu, güncellendi; biri test veritabanının yerel ayarındandı (tr-TR yerine en-US gerekir). Etkilenen dosyalar yeniden geçti. Paket baştan koşulmadı.
- `tests/pg`: düşen 5 testten ikisi bilinen not, ikisi yerel ayar ve PUBLIC yetkisi, biri izin listesiydi; düzeltme sonrası yalnız iki bilinen not kaldı. Migrasyonun son hâliyle 01 ve 09 yeniden koştu: 30/30.
- `tests/guvenlik`: 357 geçti, 1 bilinen not. Edge arayan 24 tarayıcı testi Chrome ile yeniden koştu; ikisi çevrimdışı önbellekte yazı dosyasını tanımıyordu, `woff2` listeye eklendi, geçti.
- e2e: 72 geçti, 4 düştü (yeni ekran metinleri), düzeltilip yeniden geçti. Yeni senaryo: `apps/web/e2e/ortak/aranacak-gercek.spec.ts` (gerçek API, web ve mobil).
- 0039 geri alma ve yeniden uygulama gerçek PostgreSQL'de koştu.

Yapılmayanlar: kapı koşumu (üç tekrar, performans); canlı sunucuda deneme; gerçek telefonda "Telefonla ara" ve WhatsApp bağlantısı. Koyu temada ve tablet genişliğinde yeni ekranlara tek tek gözle bakılmadı (mavi renk taraması koyu temada otomatik koşuyor).
