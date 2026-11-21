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

# Kapı 12: açık Orta/Yüksek bulgu listesi (2026-11-21)
Yöntem: QA raporlarındaki (10, 12, 14, 08_p6) Yüksek/Orta bulgular okuma ajanıyla kod ve test dosyalarına karşı tarandı; kanıt dosya düzeyindedir (ajan testleri koşmadı, tam paketler ayrıca yeşil: rapor 09 madde 1). Üç kanıt (vekil listesi, B-43 testi, kalan todo listesi) ayrıca elle doğrulandı.

**Kritik: 0. Yüksek: 0 açık.** Yüksek bulguların hepsi kapandı: P4-B1 (sabit oda silinince bağlantısız ders: `BAGLANTI_YOK` reddi), N7/N3 (DB hak üretimi: 0015, QA-B3/B7), Y1 (ders başladıktan sonra yapamadım: yalnız yönetim; kısmi önlem, aşağıya bak), Y2 (pasif öğretmen yazamaz).

Orta/Normal: P4-B2, P4-B3, 12 N1, N2, N4, N5, N6, N8, 14 N1, N2, N3, N4 kapandı. 08_p6 madde 3 (vekil yolları) ve 4 (B-43 `/personel` iletişim) kapanmıştı, rapor tablosu bayattı, bu turda "Kapandı" yazıldı.

**Açık kalanlar (Yüksek değil):**
| Kimlik | Durum | Not |
|---|---|---|
| P4-B4 | Açık (Normal) | Branş kaldırınca yayındaki derslerde öğretmen yetkin dışı kalabilir, uyarı yok; çakışma/yayın yolunda tetikleyici korur. Karar 12 "açık iş" |
| Y1 kalıntısı | Bilinçli | Öğretmen başına 30 günlük yapamadım sayacı yapılmadı (karar 22'nin ek önlemi); kapatıcı önlem "başladıktan sonra yalnız yönetim" |
| P9 N5 | Belirsiz | Web hata metinleri (UI/UX) için ayrı kanıt yok; kapı için sorun değil |
| B-25 | `todo` | Karar 08 bilinçli sınır; DB tetikleyicisi (0020) ya da yazılı kabul, kullanıcı kararı |
| B-9, B-10 | `todo` (pg) | NFC/NFD e-posta eşdeğeri DB'de yok; `kisi.veli.kullanici_id = ogrenci_profili.kullanici_id` kısıtı yok (uygulama koruyor) |
| 13_matris sahiplik ekseni | `todo` | Kapı madde 3 |

# Dalgalı e2e (2026-11-21)
- Mobil `istisna-gercek` ve `plan-gercek` (giriş kod adımında düşüyordu): olası kök neden giriş hız sınırı (`giris_hesap_ip` 10 / 15 dk, tam koşumda yönetici girişi sayısı aşıyor; HİPOTEZ, düşme anındaki uyarı metni kaydedilmemişti). Düzeltme: `apps/web/e2e/yardimci.ts` `girisYap` her girişten önce yalnız `kimlik.giris_siniri` sayaçlarını sıfırlar (`veri.ts` `girisSayaclariniSifirla`) ve kod adımına geçilmezse uyarı metniyle net hata verir. Sınır davranışı `tests/guvenlik/03_sinirlar`'da sınanmaya devam eder. Sonuç: tam e2e 59 geçti, 3 atlandı, 1 düştü; bu iki mobil test geçti (tek tam koşum: kanıt orta, birkaç koşumda izlenmeli).
- Web `ders-gercek` (düşen tek test): "Kurs ekle" Kaydet sonrası branş bölümü "Bu branşta henüz kurs yok." gösterdi, beklenen kurs satırı gelmedi (10 sn). Tek başına yeniden koşunca geçti: DALGALI. Kök neden bilinmiyor; şüphe: kurs ekleme sonrası `gecersizKil("kurslar")` ile liste tazelemesi ya da sunucu yanıtı arasında yarış (`apps/web/src/shared/sorgu.ts`, `features/kurs/hooks.tsx`). Karantina yok, düzeltme açık iş; gerçek bir arayüz hatası olabilir (liste yenilenmiyor), bu yüzden gizlenmedi.

# Web `ders-gercek` dalgalılığı: kök neden bulundu (2026-11-21)
Trace'li tekrarlı koşumda (ilk tekrar düştü) hata anında sayfa anlık görüntüsü 13.800 satır: paylaşılan `akademi_test`'te 4577 branş ve 3656 kurs birikmişti (api/guvenlik testleri her koşumda branş/kurs ekler; e2e yalnız kendi adlarını pasifleştirir). Kurslar ekranı tüm branşları çizdiği için sayfa yavaşladı, beklenen bölüm 10 sn eşiğini ara sıra aştı. Kod hatası değil, veri birikimi. Önceki iki farklı hata biçimi ("kurs satırı gelmedi", "branş bölümü bulunamadı") aynı nedenin farklı anlarıdır.
Düzeltme: `akademi_test` sıfırlandı (`node scripts/test-db-sifirla.mjs akademi_test`); sonra `ders-gercek` 4/4 geçti ve 3 dk yerine 1,5 dk sürdü. Kalıcı önlem: e2e kurulumu `birikimiDenetle` (eşik 1500 branş) aşılırsa açık yönergeyle durur; CLAUDE.md'ye "e2e öncesi akademi_test'i sıfırla" yazıldı.
Ürün notu: Kurslar ekranı binlerce branşta yavaşlar (sayfalama/sanallaştırma yok). Gerçek kurumda onlarca branş beklenir, bu yüzden iş açılmadı; ölçek büyürse ele alınır.

# Kapı 3: sahiplik ekseni (kendi / yabancı / olmayan) (2026-11-21)
Eşleme (uç -> bayt bayt aynı 404 testi; "kendi" 200 ya da 404 değil):
| Uç | Test |
|---|---|
| `POST /randevularim/:id/iptal` | `randevu-pg` "sahiplik: yabancı öğrencinin randevusu ve olmayan kimlik bayt bayt aynı 404" |
| `POST /randevularim/:id/plan-itirazi` | YENİ `sahiplik-matrisi-pg` (yabancı = olmayan bayt ve içerik türü; kendi 404 değil) |
| `GET /randevularim` (liste kapsamı) | YENİ `sahiplik-matrisi-pg`: iki öğrenci karşılıklı, yabancı randevu kimliği gövdede yok |
| `GET/POST /ogretmen/dersler/:id` (+ tamamla, yapamadim, önizleme) | `yoklama-pg` "başkasının dersi, olmayan ders ve taslak ders bayt bayt aynı 404"; `qa-p9-pg`; YENİ üçlü (kendi 200, yabancı = olmayan 404, liste yabancı dersi içermez) |
| `POST /ders-oturumlari/:id/yoklama-duzelt`, `/tamamla` (yönetim, kendi kaydı) | `qa-p9-pg` (KENDI_KAYDI 403), `duzeltme-is-listesi-pg` "yabancı ve olmayan randevu bayt bayt aynı 404" |
| Personel yazma uçları (rol ekseni) | `13_matris` uç x 8 kimlik; rota tablosu gerçek uygulamadan okunur |
`13_matris` koruması yeni dosyayı da kapsar (7/7 geçti, todo 0). Yeni test 3 ardışık koşumda yeşil. Veli uçları Faz 3 (girişi yok): matriste 403.

# Kapı 5: hak sayısı sorgu = API = ekran (2026-11-21)
Yeni `apps/web/e2e/ortak/hak-esitligi-gercek.spec.ts` (web ve mobil ayrı yerleşim, gerçek API, `akademi_test`; fikstür `veri.ts` `hakTohumu`, DB gerçeği `hakDurumu`). Senaryo: 5 haklık grup paketi olan öğrenci; personel (Süper) gerçek uçlarla randevu alır, sonra süre içinde iptal eder. Her adımda (açılış 5, randevu sonrası 4, iptal sonrası 5) üç kaynak karşılaştırılır: `paket.kullanilabilir_hak` görünümü toplamı = `GET /ogrenciler/:id` `kullanilabilirHak` = öğrenci ayrıntı ekranındaki "Kalan hak" (web `dd`, mobil `p`). Sonda defter değişmezi: randevu başına net hak `[0]` (yalnız -1 ya da 0). Web ve mobil 2 koşumda yeşil, taşma yok.
Sınır: sayıyı gösteren ekran öğrenci ayrıntısıdır (yönetim). Öğrencinin kendi ekranında toplam hak sayısı yoktur (Ders Bul yalnız "1 hak kullanılır" ve bitiş gösterir; `dikey-gercek` bunu sınar); kalan toplam için uç henüz yok (ürün işi: "kalan hak toplamı uç").

# Kapı 6: Takvim ve Genel Bakış e2e (2026-11-21)
Yeni `apps/web/e2e/ortak/takvim-genel-gercek.spec.ts` (web ve mobil ayrı yerleşim, gerçek API + `akademi_test`; fikstür `veri.ts` `genelTohumu`: bu koşuma özel öğretmen/kurs, 150 dk önce başlayıp biten, yoklaması girilmemiş yayında ders, iki öğrenci randevulu). Genel Bakış: "Yoklaması eksik" bölümünde kalem ("yoklama girilmedi (2 öğrenci)"), "Dersi aç" -> /dersler. Takvim: web hafta ızgarasında blok, mobil ajandada satır; ayrıntı (yan panel / alt sayfa) öğretmen adı ve doluluk; her iki ekranda açık ve koyu temada mavi tarama 0, yatay taşma yok. Web ve mobil 2'şer koşumda yeşil.
Sınır: hafta ızgarası 08:00-24:00 olduğundan TR saatiyle 08:00 öncesine düşen ders ızgarada yok; o durumda spec yalnız "Bugün" düğmesi ve mavi taramayı sınar. Takvim "Ay", boş hücre tıklama ve taslak sihirbazı (ürün işleri) e2e kapsamında değil, ürün tamamlanınca eklenir.

# Son tam koşum (2026-11-21, 1a72eea üstünde, ardışık, akademi_test e2e öncesi sıfırlandı)
| Paket | Sonuç |
|---|---|
| typecheck | temiz |
| shared | 202/202 |
| api | 568 geçti, 5 atlandı (`--maxWorkers=1`) |
| web | 430/430 |
| db:test | 60/60 |
| tests/pg (sıfırlanmış, `--test-concurrency=1`) | 141 test: 139 geçti, 0 başarısız, 2 todo (B-9, B-10) |
| tests/guvenlik (`--test-concurrency=1`) | 382 test: 381 geçti, 0 başarısız, 1 todo (B-25, kabul edilmiş istisna) |
| e2e | 63 geçti, 5 atlandı, 1 düştü |
E2E düşen: mobil `ders-gercek`, `page.goto("/ogretmenler")` `net::ERR_ABORTED` (SPA yönlendirmesi sürerken tam sayfa gezintisi iptal; bilinen davranış, `dikey.ts` `git` yardımcısı bir kez yeniden dener). Tek başına da düştü (kalıcı, dalgalı değil). Düzeltme: `ders-gercek.spec.ts` iki `page.goto` yerine `git(page, ...)`; sonra web ve mobil geçti, mobil 3 koşumda yeşil. Düzeltme tam e2e'de yeniden koşulmadı; yalnız bu spec koşuldu.
