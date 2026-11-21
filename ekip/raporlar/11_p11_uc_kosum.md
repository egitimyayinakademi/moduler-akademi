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
Y1 `tests/pg/08_randevu` "son yer: 100 paralel" (tek kazanan, 40P01/40001 yok); Y2/Y3/Y9 `02_hak_defteri_yaris`, `09_qa_randevu_finans` (QA-A3..A5) ve `randevu-pg` idempotency; Y5 `08_randevu` (çakışma) ve `randevu-pg`; Y6-Y8, Y10 `randevu-pg`, `ders-oturumu-pg`, `duzeltme-is-listesi-pg`, `qa-p9-pg`; Y12 `yoklama-pg`/`qa-p9-pg`. Y4, Y11, Y13 için ayrı adlı test aramadım; kapsamı `02_hak_defteri_yaris` (kilit sırası), `aktor-pg`/idempotency testleri ve RLS paketleri (`tests/pg/11_rls_ders`) üstlenir. Satır satır doğrulanmış eşleme DEĞİL: Y4 (en yakın bitiş, SKIP LOCKED yok), Y11 (süreç ölümü + aynı anahtar) ve Y13 (RR altında 40001) için adlı kanıt açık kalır; gerekirse ayrı test yazılır.
