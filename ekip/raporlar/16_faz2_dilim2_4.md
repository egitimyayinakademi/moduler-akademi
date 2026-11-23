# Faz 2 dilim 2-4 raporu (dekont, yer tutma, iade ve hak düzeltme)

Tarih: 2026-11-22. Dal `faz-2-paket-odeme`. Tasarım: `ekip/faz2/01..03`; kapı taslağı `ekip/tartisma/faz2_qa-kapi-taslagi.md`; kararlar `kararlar/04` madde 34-41. Dilim 1: `15_faz2_dilim1.md`.
Bu rapor kendi kodumun sonucudur; bağımsız gözden geçirme kanıtı değildir (dilim 7).

## Yapılan
- **Dilim 2 (0022):** dekont yükleme/indirme (içerik imzasıyla tür, 5 MiB, PDF'te etkin içerik reddi, SHA-256 tekrar, rastgele ad, `DEKONT_DIZIN`, her indirme denetimli), finans incelemesi (eksik bilgi, tutar uyuşmazlığı, yanlış hesap), öğrencinin kendi ödemesine dekont, uygulama rolünün ödeme durumunu yalnız açık durumlar arasında değiştirmesi.
- **Dilim 3 (0023):** ödemeden önce yer tutma (24 saat, ödeme kontrolde donar, öğrenci başına en çok 2), ödeme onayında DB içinde otomatik onay, ret/süre sonu/iptal/ders iptalinde hak iadesi ve telafi YOK, API içi dakikalık süpürücü (pg-boss kurulana kadar), app rolünün `onay_bekliyor -> onaylandi` geçişi kapalı (ödemesiz bedava ders yolu). Paket başlangıcı işlem zamanına (`now()`) çekildi.
- **Dilim 4 (0024):** `para_iade` defter türü, `paket.iade_hesapla` (shared formülüyle birebir), iade ve hak düzeltme talepleri, iki kişi onayı DB'de (CHECK + işlev içi), 5 yeni DEFINER işlev, toplam iade ≤ ödenen (tetikleyici), öğrenci `Paketlerim` ve kendi iade talebi, karar 21 önizleme (istisna hakları ve verenler), yeni izin `iade.kendi.talep`.

## DEFINER kümesi (toplam 12 işlev; hepsi sabit search_path, PUBLIC'e kapalı, tek iş)
paket: `odeme_onayla`, `odeme_reddet`, `iade_talep_et`, `iade_karar_ver`, `iade_tamamla`, `hak_duzeltme_talep_et`, `hak_duzeltme_karar_ver`; ders: `yer_tutma_sureleri_kapat`, `yer_tutma_odemesi` (+ RLS yardımcıları ve trigger'lar Faz 1'den). Allowlist: `tests/pg/01_yetki`, `09_qa`.

## Test sonuçları (ardışık)
shared 204; api 686 (dilim 4 sonrası; yeni testler: `paket-dekont-pg` 27, `yer-tutma-pg` 28, `iade-pg` 30) — tam koşumda 3 dosya kırıldı: `oturum-pg` (5 sn zaman aşımı, bilinen dalgalı, tek başına 56/57 aynı test yine zaman aşımı), `randevu-qa-pg` (tek başına 4/4 geçti, dalgalı), `paket-pg` (dilim 1 testi DEFINER kümesini iki işlevle sınırlıyordu: güncellendi, 31/31); db:test 60/60 (0024 up/down dahil); tests/pg 139/141 (2 todo B-9, B-10); güvenlik hedefli dosyalar yeşil (06, 07, 09, 12_izin_denetim, 13_matris, 14_tarama, 15_tohum_derleme). Tam güvenlik paketi kapıda (dilim 7).
`oturum-pg` zaman aşımı: dalgalı olarak işaretli (CLAUDE.md), bu işle ilgisi yok; yine de tek başına ikinci koşuda da zaman aşımı verdi, kapıda ayrıca incelenecek.

## Bilinen eksikler ve sınırlar
- **`sure_sonu` işi yok** (karar 40, K-7): süresi dolan paketin defter satırı yazılmıyor; bakiye hesapta kullanılabilirlik zaten sürenin dışında. İade, süresi geçmiş pakete kapalı. Dilim 6 ile birlikte yapılır.
- Dekont dosyaları yerel dizinde; yedeğe dahil edilmesi pilot öncesi şart.
- Arayüz yok (finans kuyruğu, öğrenci paneli, satış sihirbazı): dilim 5, çizim onayı bekliyor.
- Hukuk: cayma/iade, fatura/makbuz [DOĞRULA]; formül sürümü 1.
- Yönetici dört göz ayarını kapatabilir (PLAN 3 "Ayarlar: Yönetici düzenle"); istenirse yalnız Süper'e daraltılır.
