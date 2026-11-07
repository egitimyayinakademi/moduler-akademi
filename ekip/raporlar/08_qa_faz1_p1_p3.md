# QA raporu: Faz 1 P1-P3 (kırmızı testler ve hak defteri incelemesi)

Tarih: 2026-11-07. Kapsam: `ekip/kararlar/11_faz1_cekirdek.md` bölüm 2, 3, 6.

## 1. Düzeltilen testler
- `tests/guvenlik/06_yetki_yeniden_dogrulama.test.mjs` DB izin testi: dört personel izni (`kurs.duzenle`, `ogretmen.duzenle`, `yoklama.duzenle`, `randevu.istisna`) KARAR listesinde zaten vardı. Eksik iki izin (`oturum.kendi.yapamadi`, `ogretmen.kendi.baglanti`) öğretmen rolüne aittir (faz1/01 bölüm 6, G-20). Beklenti personel döngüsüne konsa test patlıyordu (`ogretmen` anahtarı yok); bunun yerine ayrı kontrol eklendi: ikisi `ogretmen` rolünde VAR, başka hiçbir rolde YOK. İzin matrisi gevşetilmedi, yalnız beklenti kanıtlı karara hizalandı. Sonuç 25/25 yeşil.
- `tests/guvenlik/11_sozlesme_urun` bu koşuda 14/14 yeşil. Test, `packages/shared` `HATA_KODLARI` içindeki her kodun `apps/web/src/shared/hata.ts` içinde `KOD:` şablonu olmasını bekler. Eksik kod listesi boş (web metinleri o arada eklenmiş). Bu dosyaya dokunmadım.

## 2. P1/P2 finans etkisi (`apps/api/src/depo/pg-hak-defteri.ts`)
`git diff 9b0f15c~1..HEAD` incelendi. Değişen yalnız hata adı (`BAKIYE_YETERSIZ` -> `HAK_YOK`) ve çeviri (`pgHataCevir`). Doğrulananlar:
- SQL aynı: hak satırı INSERT, bakiye `sum(adet)` sorgusu, tekrar harcama (`randevu_id` + `kullanildi`) denetimi, paket durum/bitiş denetimi değişmedi. Kilit/tetikleyici/migrasyon değişmedi.
- Çeviri eşdeğer: 23514 + "bakiye" -> `HAK_YOK` (tetikleyici `hak_bakiye_negatif_olmasin`), diğer 23514 -> `DOGRULAMA_HATASI`, 23505 -> `CAKISMA`, 23503 -> `BULUNAMADI`. Fark: `CAKISMA` yanıtından kısıt adı çıktı (bilinçli sızıntı kapatma, iyi). `ogrenciPaketiId` parametresi `HAK_YOK` için korunuyor.
- `BAKIYE_YETERSIZ` kodu başka yerde kullanılmıyor (yalnız "katalogda yok" testi).
- Sonuç: **finans etkisi yok.** Depo henüz hiçbir uca bağlı değil. data-architect ayrıca bakmak isterse bu rapor kanıttır.
- Not (risk, açık): bilinmeyen 23505 artık kısıt adı olmadan genel `CAKISMA`; ders/randevu uçları gelince çağıranlar kısıt ayrımına güvenmemeli.

## 3. Test sonuçları (tek tek koşuldu)
- `pnpm test`: web 337/337, api 389 geçti + 1 todo (G-02, beklenen).
- `pnpm db:test`: 47/47. `tests/pg/02_hak_defteri_yaris`: 10/10.
- `tests/guvenlik/06`: 25/25; `11_sozlesme_urun`: 14/14.
- Tam `tests/guvenlik/*` (concurrency=1) ve `tests/pg/*`: sonuç aşağıda "Son durum" satırında.

## 4. Açık sorunlar (kod sahiplerine)
- B-46 (telefon `+55...` / `+90...` aynı normalize anahtar, hatalı 409) ve B-49 (telefonsuz `aktif` hesap) kapanmadı; L-24 gereği veli bağlamadan önce kapanmalı (backend-developer, data-architect).
- Numaralandırma: `POST /ogretmenler` 409 `alan: eposta|telefon` ve 403 `PERSONEL_HEDEFI` / 404 farkı hesap varlığını Planlama rolüne sızdırıyor; ürün kararı gerekir (QA İ-6).
- Liste sayfalama yok; yeniden aktifleştirme yok (ürün).
- `akademi_dev`'e 0012 uygulanmadı (lider).

Son durum: `tests/guvenlik/*` (concurrency=1) 341 test, 329 geçti, 0 kırmızı (kalan 12 todo/atlanan; ayrı sayaç satırı yok). `tests/pg/*` 70 test, 66 geçti, 0 kırmızı, 4 todo. Kırmızı test kalmadı. `pnpm e2e` bu görevde koşulmadı.
