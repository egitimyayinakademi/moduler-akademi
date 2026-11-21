# Kapı 4: yarış paketleri üç ardışık koşum (Faz 1)

Tarih: 2026-11-21. Ölçüt (kapı maddesi 4): Y1-Y13 üst üste 3 koşum geçer; Y1 her koşumda tam 1 kazanan.
Yöntem: her turda `node tests/pg/sifirla.mjs`, sonra `node --test --test-concurrency=1 "tests/pg/*.test.mjs"`, sonra `apps/api` içinde `vitest run --maxWorkers=1` ile randevu-pg, randevu-qa-pg, qa-p9-pg, yoklama-pg, ders-oturumu-pg, duzeltme-is-listesi-pg, aktor-pg. Üç tur ardışık, aynı kod (d53e578 sonrası).

| Tur | tests/pg | api yarış paketleri |
|---|---|---|
| 1 | 135 geçti, 0 başarısız, 2 todo | 118/118 |
| 2 | 135 geçti, 0 başarısız, 2 todo | 118/118 |
| 3 | 135 geçti, 0 başarısız, 2 todo | 118/118 |

Dalgalı test yok; hiçbir turda yeniden koşum gerekmedi.

## Y eşlemesi (yarış testi nerede)
Y1 `tests/pg/08_randevu` "son yer: 100 paralel" (tek kazanan, 40P01/40001 yok); Y2/Y3/Y9 `02_hak_defteri_yaris`, `09_qa_randevu_finans` (QA-A3..A5) ve `randevu-pg` idempotency; Y5 `08_randevu` (çakışma) ve `randevu-pg`; Y6-Y8, Y10 `randevu-pg`, `ders-oturumu-pg`, `duzeltme-is-listesi-pg`, `qa-p9-pg`; Y12 `yoklama-pg`/`qa-p9-pg`. Y4, Y11 ve Y13 için adlı test yoktu; bu turda yazıldı (aşağıda).

## Y4, Y11, Y13 testleri (eklendi)
- **Y4** `apps/api/test/yaris-y4-y11-pg.test.ts`: öğrencinin en yakın bitişli paketi sahip bağlantıyla `FOR UPDATE` kilitlenir, `POST /randevularim` kilitte BEKLER (`pg_locks`, atlayıp uzak paketten düşmez); kilit düşünce hak en yakın paketten düşer, uzak paketin bakiyesi 1 kalır. Test içinde 3 tekrar.
- **Y11** aynı dosya: istek kilitte beklerken arka ucu `pg_terminate_backend` ile sonlandırılır (süreç ölümü benzetimi; uygulama rolü kendi arka uçlarını sonlandırabilir, sahip rol edemez); istek 4xx/5xx döner, defterde hak yok; kilit süresi (1,5 sn) dolana kadar ara yanıtlar 5xx olmaz, aynı anahtar sonunda 201 alır, tekrar aynı randevu kimliğini döner; tek randevu, tek `kullanildi`. Test içinde 2 tekrar.
- **Y13** `tests/pg/12_y13_rr_rls_kontenjan.test.mjs`: (a) RLS: 12 hesaplı öğrenci kendi aktörüyle 4 boş yere paralel, tam 4 başarı, 8 `23514`, öğrenci başkasının randevusunu göremez; (b) REPEATABLE READ: hatalar yalnız 23514/40001, kontenjan aşılmaz; (c) RR + yeniden deneme (aktorIslemi davranışı): tam 4 başarı, 40P01 yok; (d) RR bakiye: tek hak, iki derse paralel, tek başarı, bakiye 0.

Üç ardışık koşum: bu üç dosya 3 turda da yeşil (4/4 ve 2/2). Y1-Y13 için artık adlı test var.

# Kapı 8: tohum ret senaryoları ve derleme taraması (2026-11-21)
- Tohum, üretim bayrağıyla ret: `tests/guvenlik/08_uretim_betik.test.mjs` (14 test, geçti): `NODE_ENV` production/boş/yanlış değerde betik reddeder ve DB'ye yazmaz; hedef veritabanı `akademi_dev` değilse reddeder; `GELISTIRME_IZINLI_DB` adı korumayı genişletmez; parola stdout'a basılmaz.
- `akademi_app` ile `verildi` (ve `acilis`, `duzeltme`...) yazma reddi: `tests/pg/09_qa_randevu_finans.test.mjs` QA-B7 (geçti) ve `05_sema_degismezleri` B-1.
- Yeni `tests/guvenlik/15_tohum_derleme.test.mjs` (3 test, 3 ardışık koşum yeşil): web `vite build` çıktısında (js, css, html, json, sw, map) tohum kullanıcıları, `x-test-kullanici`, sahte/bellek depo ve gönderici adları, bağlantı adresi ve test veritabanı adı 0; `apps/api/src` içinde `'verildi'` hak türü üretimi 0 (`verildi_at` kolonu serbest); tohum betiği ve test kimlik başlığı uretim kodundan (yorum satırı hariç) referanslanmaz.
- Not: API'nin derleme adımı yok (`tsx` ile çalışır); "derleme çıktısı" web çıktısıdır. Canlı dağıtım API paketlenirse aynı tarama o çıktıya genişletilir.

# Kapı 11: migrasyon üç DB'de ve yedek/doğrulama (2026-11-21)
- Üç veritabanında `migrate status`: `akademi_dev`, `akademi_test`, `akademi_test_qa` hepsi 0001-0019 uygulanmış, bekleyen yok.
- down/up: `pnpm db:test` (PGlite, tam down/up zinciri) ve `node tests/pg/sifirla.mjs` (gerçek PG `akademi_test_qa`: down, up, grants; bu oturumda onlarca kez) geçti. Canlıda `down` çalıştırılmaz.
- Yedek: `node scripts/yedek.mjs al` (akademi_dev, 166 KB, 365 öğe) ve `dogrula`: geçici veritabanına yüklendi, 29 tablo, 395 satır, 19 migrasyon kaydı, satır sayıları canlıyla aynı; geçici veritabanı silindi.
- Sınır: yerel geliştirme yedeği; WAL arşivi, ikinci sağlayıcı, aylık otomatik deneme, RPO/RTO VPS gelince pilot öncesi (karar 17). `yedek/` git dışı, dump kişisel veri içerebilir (geliştirme tohumu).
