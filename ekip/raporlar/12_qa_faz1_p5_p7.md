# QA Faz 1 P5 (0014) finans etkisi + P7 (randevu) kapısı
Tarih: 2026-11-19. QA/güvenlik. Kapsam: `0014_randevu`, `pg-randevu.ts`, `servis/randevu.ts`, `rota/randevu.ts`, `pg-hak-defteri.ts`, `shared/randevu.ts`, `ders-oturumu.iptalEt`.

## Sonuç
- **Finans etkisi: ONAYLANDI** (koşullu; aşağıda N1-N7 Faz 1 kapısına kadar kapanacak, para/hak sızıntısı bugün yalnız servis disiplinine bağlı, API'de bu yola açılan uç yok: `satirEkle` yalnız iki serviste çağrılıyor).
- **Kapı P5+P7: GEÇTİ** (Kritik 0, Yüksek 0 P7'yi durduracak; Yüksek-kapı 1, Normal 6).

## Finans/hak kanıtları (gerçek PG, `tests/pg/09_qa_randevu_finans.test.mjs`)
- Değişmezlik: UPDATE/DELETE/TRUNCATE hak_defteri uygulama rolünde 42501, sahip rolünde de tetikleyiciyle reddedildi; `hak_bakiye` ve negatif bakiye tetikleyicisi çalışıyor (A1).
- Kolon yetkisi: `ogrenci_paketi` için `akademi_app` yalnız `hak_surum, durum` UPDATE; tutar, süre, öğrenci, telafi kolonları ve DELETE 42501 (A2).
- Çift harcama: aynı randevuya iki ayrı paketten 30 paralel `kullanildi` -> 1 başarılı, 23505, 40P01 yok, toplam bakiye -1 (A3). Çift iade: 30 paralel (ayrı iptal olaylarıyla) -> 1 başarılı, net 0, bakiye tam +1 (A4). Paralel iade + telafi -> tek dönüş, çift hak yok (A5).
- Başkasının paketi: kullanildi/iade/telafi hepsi `hak_defteri_randevu_ogrenci` 23514 (A6).
- Telafi paketi 0 TL: özgün paket satırları ve bakiyesi değişmiyor (08 testi + API testi 586); `telafiPaketiEkle` SQL'i doğru (tanım koduna bağlı, `bitis = clock_timestamp + gün`, tür/branş/kaynak yazılıyor). İade formülü kodda henüz yok: Faz 2 iade tabanı `kaynak_randevu_id IS NULL` paketleri saymalı (not).
- API düzeyi (`apps/api/test/randevu-qa-pg.test.ts`): aynı randevuya öğrenci iptali + Destek iptali + istisna + ders iptali, 4'er paralel, 3 tur: 5xx yok; tam bir pozitif defter satırı (iade XOR telafi), net 0, öğrenci toplam bakiyesi sabit, tek iptal olayı.

## DEFINER tetikleyicileri (B)
`ders` şemasındaki tüm SECURITY DEFINER işlevleri: dönüş `trigger`, argümansız, `search_path=pg_catalog, pg_temp`, sahip superuser/BYPASSRLS değil, doğrudan çağrı reddedilir (C1). `hak_defteri_randevu_bagla` INVOKER, sabit search_path, `a_randevu_bag` bakiye tetikleyicisinden önce (C2). `akademi_app` temp tablo/public işlev oluşturamaz, randevu kolonlarını (zaman_araligi, oturum_id, ogrenci_id) yazamaz (C3). Yükseltme yolu bulunmadı. Not: 0015 RLS'te sahip rolün BYPASSRLS olmaması şart (test bunu izliyor).

## Yetki/sızıntı, eşzamanlılık, iş kuralları (C, D, E)
Mevcut 23 test + matris (9 uç, izin başına rol) kodu doğruladı; yeni: Idempotency-Key başka aktörce yeniden kullanılınca A'nın randevusu/yanıtı dönmüyor, A'nın randevusu etkilenmiyor; yedi hatalı istek yanıtında kısıt/tablo adı, DETAIL, öğrenci kimliği, bağlantı yok. Kodda iptal_sonu `>=` sınırı, `iptalEdilebilir` ile aynı yönde (tutarlı); 13 yaş altı kendi adına 403; istisna kendi/veli kaydına 403; yabancı/olmayan randevu aynı 404. 100 paralel son yer ve çift iptal testleri mevcut ve geçiyor. Performans (300 yayında ders, 42 gün penceresi): Ders Bul p50 28 ms, p95 39 ms; randevu yazma en çok 16 ms (eşik 300/500).

## Bulgular
**Kritik: yok.**
**Yüksek (Faz 1 kapısı, P7'yi durdurmaz)**
- **N7/N3** `akademi_app` DB'de `acilis, duzeltme, fark, aktarim_giris` türünde ve randevusuz `telafi` satırı yazıp serbestçe hak üretebiliyor (L-16 DB ikinci kilidi yok). Bugün API'de bu türleri yazan uç yok. Öneri (data): tetikleyiciyle uygulama rolü için kapat, `telafi` için randevu_id + iptal_id + telafi paketi zorunlu. Test: 09 QA-B3, B7 (todo).
**Normal**
- N1 iade, harcamanın yapıldığı pakete bağlı değil (aynı öğrencinin başka paketine yazılabilir); servis `harcananPaket` ile doğru, DB ikinci kilit yok (B1).
- N2 `iade/telafi` satırı `iptal_id` olmadan da yazılabiliyor; iptal olayı/durum ile defter bağı DB'de yok (B2).
- N4 `ogrenci_paketi.kaynak_randevu_id` UNIQUE değil (kapı maddesi "tekil"); ikinci 0 TL paket açılabilir, çift hak yine `donus_uq` ile engelli (B4). `iptal_olayi` da randevu başına tekil değil (migrasyon yorumu "tek satır" diyor).
- N5 telafi paketinin `kaynak_randevu_id`'si başka öğrencinin randevusunu gösterebilir (B5).
- N6 `akademi_app` randevu `durum`unu serbest güncelleyebilir; iptal -> onaylandı DB'de reddedilmiyor (hak dönmüşken yer geri alınır). Servis yolu yok (B6).
- N8 test altyapısı: `randevu-pg` testleri paylaşılan `akademi_test`'te biriken yayında derslere (Ders Bul 200 satır penceresi) duyarlı; ~390 birikmiş ders 4 testi kırdı, `scripts/test-db-sifirla.mjs akademi_test` ile düzeldi. Öneri: testler `kursId` süzgeci kullansın.
- Bilgi: `hakHarca` "kullanildi var" kontrolü iade sonrası yeniden harcamayı engeller (kayıtlı, Faz 2); iade, süresi dolmuş pakete yazılırsa (istisna, ders sonrası) hak yanar, "bitiş korunur" kararıyla uyumlu.

## Test sonuçları (tek tek, ardışık)
`pnpm typecheck` geçti. `pnpm db:test` 52/52. `tests/pg` 122 test: 113 geçti, 0 kaldı, 9 todo (2 eski + 7 yeni bulgu). `tests/guvenlik` 365: 353 geçti, 0 kaldı, 12 todo. `shared` 201/201. `apps/api` (`--maxWorkers=1`, akademi_test sıfırlandıktan sonra) 449/449 (yeni 4 dahil); `apps/web` 338/338. Not: ilk `pnpm test` (paralel işçiler) zaman aşımlarıyla düştü (CLAUDE.md bilinen durum), tek işçide temiz.

## Değişen dosyalar (yalnız test)
`tests/pg/09_qa_randevu_finans.test.mjs` (yeni: 9 geçen + 7 todo bulgu), `apps/api/test/randevu-qa-pg.test.ts` (yeni, 4 test; performans testi sonunda tohumladığı dersleri iptale çeker). Üretim koduna dokunulmadı. `akademi_test` sıfırlandı.

## Sahiplere
data-architect: N1-N7 (tek migrasyon: tetikleyici + UNIQUE + durum geçişi). backend: N6 servis tarafı değişmez; yeniden harcama Faz 2. Düzeltmeden sonra 09'daki `todo` işaretleri kaldırılıp yeniden koşulur.
