# P11: Faz 1 "bitti" kapısı, mevcut durum (20 Kas 2026)

Kaynak: `ekip/tartisma/faz1_qa-security-engineer.md` "Faz 1 bitti kapısı" (13 madde). Bu belge ölçüm değil, bu oturumun gördüğü durumdur; kapıyı QA kendi koşar.
Son koşumlar (commit 93fa67f): db:test 60/60, tests/pg 135, API 563/563, güvenlik 357 geçti 0 kırmızı 8 todo, shared 202, web birim 357, e2e 49 geçti 1 dalgalı (ders-gercek web, yük altında 120 sn aşımı; tek başına 1,6 dk geçti) 1 atlandı.

| # | Kapı maddesi | Durum | Not |
|---|---|---|---|
| 1 | Tek committe sırayla tüm paketler | Kapandı (63fcf1d, 2026-11-21) | Ardışık tam koşum: typecheck temiz; shared, api, web, db:test geçti; pg 137 test (135 geçti, 0 başarısız, 2 todo, `--test-concurrency=1`); güvenlik 379 (378 geçti, 0 başarısız, 1 todo B-25); e2e 58 geçti, 3 atlandı, 2 mobil giriş adımında düştü (kod girişi ekranı), ikisi tek başına geçti: dalgalı. Not: pg paketi paralel koşunca 75 sahte hata verir (deadlock), ardışık koşulmalı |
| 2 | Güvenlikte `todo` 0 (ön koşullar yeşil) | Açık | todo: B-25 (bilinçli sınır). B-53 kapandı (`scripts/ilk-super.mjs` davetli betik, deploy/README bölümü, `14_ilk_super` testi). Güvenlikte todo yalnız B-25 (bilinçli sınır). B-51 kapandı (nginx CSP, tema betiği dış dosya). B-54 bilinçli sınır olarak belgelendi (yanıtta ms düzeyinde eski rol görünebilir, yetki sonraki istekte ve sunucuda doğru; test yeşil). Kapandı: B-43 (`POST /personel/:id/iletisim`, yalnız Süper, yeniden doğrulama, gerekçe, oturum ve kodlar kapanır), B-47, B-50 (SMS zaman aşımı 8 sn), sahiplik ekseni (API pg testlerinde, 13_matris kapsam korur); tests/pg: 03, 04, 09 içinde birer todo. B-46, B-49, B-55, B-48 yeşil |
| 3 | Sahiplik matrisi %100 (kendi/yabancı/olmayan) | Kapandı (2026-11-21) | `11_p11_uc_kosum.md` Kapı 3: uç -> test eşlemesi; yeni `sahiplik-matrisi-pg` (plan itirazı, randevu listesi, öğretmen üçlüsü), `13_matris` koruması genişledi |
| 4 | Y1-Y13 üç koşum geçer | Kapandı (2026-11-21) | `11_p11_uc_kosum.md`: pg ve api yarış paketleri üç ardışık turda yeşil (135 + 118, 0 başarısız); Y4, Y11, Y13 için testler yazıldı ve 3 turda yeşil |
| 5 | Defter değişmezi, hak sayısı sorgu = API = ekran | Kapandı (2026-11-21) | `11_p11_uc_kosum.md` Kapı 5: yeni `hak-esitligi-gercek.spec.ts` web+mobil; DB görünümü = API = "Kalan hak" ekranı üç adımda, net hak yalnız -1/0. Öğrenci kendi ekranında toplam yok (uç işi açık) |
| 6 | Web ve mobil e2e: dikey dilim, iptal dalı, ders iptali dalı, açık/koyu, mavi tarama | Kapandı (2026-11-21; ürün işleri hariç) | 21 Kas: web ve mobil ayrı dosya (apps/web/e2e/web|mobil/dikey-gercek.spec.ts), gerçek API: randevu al/iptal, ders iptali, öğretmen yoklama, açık/koyu mavi tarama 0, yatay taşma. Takvim ve Genel Bakış e2e eklendi (`takvim-genel-gercek.spec.ts`, web+mobil, mavi tarama, taşma). Kalan ürün işleri (Takvim Ay, boş hücre sihirbazı) kapsam dışı |
| 7 | Link taraması (yanıt, önbellek, SW, günlük, denetim, idempotency) | Kapandı | `tests/guvenlik/14_tarama.test.mjs` M7: gerçek Faz 1 akışı, işaretçi bağlantı değerleri; yanıtta yalnız ayrıntı uçlarında ve izinli 4 rolde, Finans/öğretmen/öğrenci yanıtında 0, günlük/denetim/idempotency 0. SW önbelleği yalnız derleme çıktısı (11_web_pwa, pwa.test) |
| 8 | Tohum ret senaryoları, derleme taraması | Kapandı (2026-11-21) | `11_p11_uc_kosum.md` Kapı 8 bölümü: 08_uretim_betik (14), QA-B7, yeni `15_tohum_derleme` (3, üç koşum yeşil); API derleme adımı yok |
| 9 | Gizlilik: günlük/denetim/hata gövdesinde kişi verisi 0 | Kapandı | `14_tarama` M9: günlük, denetim, idempotency, 20+ hata gövdesi (biçim, telefon deseni, kısıt/SQL/23P01 izi 0), hiçbir listede (veli listesi dahil) telefon, e-posta, doğum tarihi yok; veli numarası yalnız `GET /veliler/:id/iletisim` ucunda ve yalnız Süper, Yönetici, Destek yanıtında. Karar 09 ile spec 20.2 çelişkisi 2026-11-21'de spec lehine kapandı |
| 10 | Performans (500 ders + 5000 randevu, p95 eşikleri, EXPLAIN) | Kapandı (2026-11-21) | `10_p11_performans.md`: RLS açık ölçümde takvim 933 -> 40 ms, Ders Bul 1872 -> 97 ms (iki sorgu düzeltildi); tüm eşikler geçti. Eşzamanlı yazma ve gerçek HTTP ölçülmedi |
| 11 | Migrasyon 0012-0019 üç DB'de up/down + yedek/doğrula | Kapandı (2026-11-21) | `11_p11_uc_kosum.md` Kapı 11: üç DB 0001-0019 uygulanmış; db:test ve sifirla down/up; yedek al + doğrula 29 tablo, 395 satır aynı. Sunucu yedeği (WAL, RPO/RTO) VPS ile pilot öncesi |
| 12 | Kararlar, PLAN güncel, Kritik/Yüksek 0 | Kısmen (2026-11-21) | `11_p11_uc_kosum.md` Kapı 12: Kritik 0, Yüksek 0 açık; açık Normal: P4-B4, Y1 30 günlük sayaç (bilinçli), P9 N5 (belirsiz). PLAN.md güncelliği ve B-25 kararı kullanıcıda |
| 13 | Denenmeyenler listesi | Hazır | Gerçek cihaz, SMS, Nginx/TLS, veli uçları (Faz 3) |

## Sonuç
Kapı bugün geçmez. Asıl engel madde 6 (Faz 1 web/mobil ekranları) ve onu izleyen 5, 10. Maddeler 2-4, 7-9, 11 testle kapatılabilir.

## Önerilen sıra
1. **Faz 1 ekranları** (web + mobil ayrı): Dersler/Takvim (G-04..G-08), Randevular (yönetim), Ders Bul + Randevularım (öğrenci), öğretmen Bugün/Yoklama, iş listesi. Vekil yolları da eklenir.
2. **Dikey dilim e2e** (web ve mobil ayrı dosya) + açık/koyu + mavi tarama.
3. **Testle kapanan maddeler:** sahiplik ekseni, link taraması, gizlilik taraması, Y1-Y13 üç koşum, B-43 `/personel`, B-51 CSP, todo temizliği.
4. **Performans:** tohum + ölçüm + EXPLAIN (RLS açıkken).
5. **Tek commit kapı koşumu** ve bu belgenin güncellenmesi; QA bağımsız koşar.
