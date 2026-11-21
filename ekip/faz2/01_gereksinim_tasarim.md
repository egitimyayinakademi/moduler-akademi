# Faz 2 — Paket ve manuel ödeme: gereksinim ve tasarım önerisi

Durum: **ONAYLANDI (2026-11-21, K-1..K-7 hepsi önerildiği gibi; `kararlar/04` madde 34-41).** Kod henüz yok; sırada dilim 1 öncesi yeni ekran çizim onayı ve QA kapı taslağı. Tarih: 2026-11-21. Dayanak: PLAN.md bölüm 2, 3, 4 (madde 8-9), 6, 14, 15; kararlar 04 (madde 4, 7, 15, 18, 21, 22, 29), 06; `packages/shared/src/iade.ts`; migrasyonlar 0004, 0005, 0007, 0014, 0015.
Bu belge PLAN.md'yi değiştirmez; onaylanan maddeler `kararlar/04` içine (madde 34+) işlenir.

## 1. Amaç ve sınır
Pilot başlayabilsin: yönetim bir öğrenciye paket satar, ödeme (havale/dekont ya da elden) onaylanınca hak tanımlanır; öğrenci hakkını, ödemesini ve dekont durumunu görür; hak yoksa ödeme beklerken yer tutulur; iade ve hak düzeltmesi iki kişiyle yapılır; eski veri içe aktarılır.
Kapsam dışı (Faz 3): iyzico, otomatik bildirim, veli paneli, taksit/kısmi ödeme, makbuz/fatura üretimi [DOĞRULA], öğrenci kendi kaydı.

## 2. Gereksinimler
**G1 Paket tanımı.** Ad, tür (bireysel/grup), branş, ders sayısı, geçerlilik (gün), liste fiyatı (kuruş), aktif/pasif. Branş + tür hak eşleşmesi için zorunlu (karar 23). Fiyat/ders sayısı değişimi geçmiş satışları etkilemez (satışta kopyalanır; 0004'te var). Silinmez, pasifleşir.
**G2 Satış.** Yönetim öğrenci adına satış açar: paket, indirim (tutar + gerekçe, yetkili rol, denetim), net tutar. Satış tek başına hak vermez. 18 yaş altında ödemeyi veli yapar; pilotta işlemi yönetim öğrenci adına kaydeder, ödeyen kişi (öğrenci/veli) not olarak tutulur.
**G3 Ödeme kaydı.** Yöntem: havale/EFT, elden (nakit/POS) [K-2]. Her satış için tek tam ödeme (kısmi yok). Her ödemeye eşleştirme kodu (ör. `AKD-7K4Q`) verilir; havale açıklamasına yazılır. Durumlar (PLAN 6): Ödeme bekleniyor → Ödeme kontrol ediliyor → Başarılı | Reddedildi; ara sonuçlar: eksik bilgi, tutar uyuşmazlığı, yanlış hesaba bildirim. Elden alınan ödeme finans tarafından doğrudan "Başarılı" girilir (dekont yok, makbuz notu zorunlu).
**G4 Dekont.** PDF/JPG/PNG, en çok 5 MB, içerik imzası (magic byte) denetlenir, rastgele adla web kökü dışında yerel dizinde tutulur, yalnız API üzerinden ve yetkiliye iner, her görüntüleme denetime yazılır. Aynı dosya özeti (SHA-256) ikinci kez yüklenirse uyarı. Yükleyen: yönetim; girişi olan öğrenci de yükleyebilir [K-3].
**G5 Onay ve hak verme.** Finans/yönetim dekontu onaylar; onay anında tek transaction'da: ödeme Başarılı, öğrenci paketi `aktif`, `verildi` satırı (odeme_id ile; aynı ödeme iki kez hak vermez, 0005), başlangıç = onay tarihi (PLAN varsayılanı), bitiş = + geçerlilik günü. Satışı kaydeden kişi aynı ödemeyi onaylayamaz [K-4].
**G6 Ödemeden önce yer tutma.** Hak yokken öğrenci/yönetim bir derse "yer tut" der; randevu `onay_bekliyor` olur ve kontenjanı tutar (durum bugün de yer tutan kümede, 0014). Süre ayarlıdır [K-1]. Ödeme onaylanınca randevu otomatik `onaylandi` + `kullanildi` satırı; süre dolarsa randevu iptal, kontenjan serbest, **hak iadesi yazılmaz** (harcama olmadı).
**G7 Para iadesi.** Paketlerim'den paket bazında talep (karar 15). Önizleme `iadeHesapla` (net ödenen ÷ ders sayısı × kullanılmayan; telafi/açılış tabana girmez; yuvarlama farkı son iadeye; formül sürüm 1). Önizleme karar 21'deki istisna işaretli hakları ve kimin verdiğini gösterir. Talep eden ≠ onaylayan; onaydan sonra finans parayı bankadan elle gönderir ve "iade yapıldı" + referans girer (iade API yok). Ödeme durumu: Kısmi iade / Tam iade.
**G8 Hak düzeltme.** Yalnız adet (para etkisi yok), gerekçe zorunlu, iki kişi (talep eden ≠ onaylayan), yeniden doğrulama. Ters satırla (`duzeltme`); defter hiç değişmez. Karar 22'deki yanlış "Dersi yapamadım" düzeltmesi bu yoldan gelir.
**G9 Öğrenci paneli.** Paketlerim ve Haklarım (paket, kalan/bitiş, durum, iade talebi), Ödemelerim (bekleyen ödeme, banka bilgisi + eşleştirme kodu, dekont yükle, durum ve ret nedeni). Öğretmen paket/ödeme görmez (PLAN 3).
**G10 Manuel kayıt + satış sihirbazı.** Öğrenci (varsa mevcut) → paket → indirim → ödeme yöntemi → özet/onay. Web tek ekran, mobil adım adım (karar 31 ile aynı ilke). Yazdıkça taslak.
**G11 İçe aktarım.** Faz 0'daki ön izleme gerçek aktarıma dönüşür: öğrenci, paket, kalan hak. Kalan hak `acilis` satırıdır (para değeri yok, iade tabanına girmez). Tek transaction, dosya özeti ile tekrar aktarım engeli, aktarım toplu iptali ters satırla. [K-6]
**G12 Finans ekranları.** Bekleyenler (inceleme kuyruğu, en eski üstte), Ödemeler, İade ve düzeltme, öğrenci hesabı (satış-ödeme-iade-hak zinciri tek bakışta). Finans raporu Faz 3.

## 3. Etki analizi (CLAUDE.md: finans akışına dokunmadan önce)
| Konu | Bugün | Faz 2 değişikliği | Risk ve önlem |
|---|---|---|---|
| Hak yazma | `akademi_app` `acilis/duzeltme/fark/aktarim_giris` yazamaz (0015 tetikleyici); `verildi` var ama üreten yol yok | **Dört SECURITY DEFINER işlev** (hak_ver_odeme, hak_duzelt_uygula, acilis_aktar, para_iadesi_yaz). 0015 "paket şemasında DEFINER yok" kuralına bilinçli, dar istisna | İşlev içinde de yetki gerçeği doğrulanır: onay satırı var mı, talep eden ≠ onaylayan, durum uygun mu. Sabit `search_path`. Doğrudan INSERT kilidi aynen kalır. QA-B7 testleri güncellenir, "uygulama rolü hâlâ doğrudan yazamaz" testi korunur. Bu işlevleri ben yazarım ama bağımsız tur ayrıca okur (CLAUDE.md: para/yetki kodunu ajan yazmaz) |
| Defter türü | 10 tür, kilitli küme | Yeni tür `para_iade` (adet < 0, tutar_kurus dolu): para iadesi hak düşümü. `iade` türü (hak iadesi) ile karışmasın | Bilinçli migrasyon; mevcut satırlar değişmez; yön CHECK'i güncellenir |
| Randevu | Hak yoksa `HAK_YOK` | Yer tutma: hak olmadan `onay_bekliyor`. Mevcut iptal/telafi akışı "harcama_no eşleşen iade" varsayar | **En riskli nokta.** Hak harcanmamış randevunun iptalinde iade satırı yazılmamalı. Servis ve tetikleyici testleri önce, dilim 3'te |
| Veri | Paket/ödeme tabloları (satış, ödeme, dekont, iade talebi, düzeltme talebi) yok | Yeni tablolar, RLS ikinci kilit (öğrenci yalnız kendi, finans izni olan personel) | Mevcut veri değişmez. Hepsi `akademi_dev`, `akademi_test`, `akademi_test_qa` + grants |
| Geri dönüş | — | Her migrasyonun down'u var; canlıda defter satırı varsa down yasak | Pilot öncesi bu belirtilir |
| Hukuk | — | Cayma/iade, fatura/makbuz [DOĞRULA] | Sistem formülü ve kayıt izini sağlar; hukuki görüş gelince formül sürüm 2 |

Yeni izin anahtarları: `odeme.dekont.onayla`, `odeme.kaydet`, `paket.yaz` (var). `iade.talep/iade.onayla`, `hak.duzelt/hak.duzelt.onayla` (var, 0007). Matris PLAN 3 ile aynı kalır; yeni yetki gevşemesi yok.

## 4. Veri modeli taslağı (migrasyon 0021-0025, düz SQL, bigint kuruş)
- `paket.paket_tanimi` +`brans_id`, +`pasif_neden`. 
- `paket.satis` (ogrenci_id, paket_tanimi_id, liste_kurus, indirim_kurus, indirim_gerekce, net_kurus, olusturan_id, durum).
- `paket.odeme` (satis_id, yontem, tutar_kurus, durum, eslestirme_kodu UNIQUE, dekont_id, onaylayan_id, ret_nedeni, referans). Bir satışa tek başarılı ödeme (kısmi indeks).
- `paket.dekont` (dosya_adi_rastgele, ozet_sha256, bayt, tur, yukleyen_id).
- `paket.iade_talebi` (ogrenci_paketi_id, hesap_json + formul_surumu, talep_eden, onaylayan, durum, banka_referans) ve `paket.hak_duzeltme_talebi`. İkisinde CHECK: `onaylayan_id <> talep_eden_id`.
- `ders.randevu` +`yer_tutma_bitis` (yalnız yer tutma randevusunda dolu).
- Ödeme durumu ve randevu durumu geçişleri 0015'teki gibi tetikleyicide denetlenir.

## 5. Ekranlar (web ve mobil AYRI tasarlanır; mavi/turkuaz yok; sade, az sekme)
| Ekran | Web | Mobil |
|---|---|---|
| Paketler ve Ücretler | Tek liste + yan panel düzenleme | Liste, satıra dokununca alt sayfa |
| Satış sihirbazı | Tek ekran, sağda canlı özet | 3 adım (kim-ne, tutar, ödeme) |
| Finans › Bekleyenler | İki sütun: sıra + seçili dekont önizleme, tek tuş onay/ret/eksik | Kart yığını, dekont tam ekran, kaydırmayla sıra |
| Finans › İade ve düzeltme | Talep + önizleme + ikinci kişi onayı | Aynı iş, alt sayfa ve biyometri/yeniden doğrulama |
| Öğrenci: Paketlerim, Ödemelerim | Hak halkası yok, düz liste: kalan, bitiş; ödeme satırı genişler (IBAN, kod, dekont yükle) | Üstte tek "ne yapmalıyım" satırı, altında paketler; dekont yükleme kameradan |
Durumlar renk + simge + metin. Metinleri ayrı UI/UX turunda yazarım, bu belgede yalnız akış. Mevcut `tasarim/prototip-v3` (finans ekranları) başlangıç kabul edilir; kodlamadan önce yeni ekranlar için kısa çizim onayı alınır (yeni ekran = önce/sonra görüntü kuralı).

## 6. Dilimler (bağımlılık sırası; her dilimde para/yetki/RLS testi erken ve tam derinlikte)
1. **Çekirdek:** paket tanımı, satış, ödeme tabloları, DEFINER hak yolu, yetkiler, denetim. Test: aynı ödeme iki hak, doğrudan yazma reddi, RLS.
2. **Dekont ve onay:** yükleme/indirme güvenliği, Finans Bekleyenler, onay → hak.
3. **Yer tutma:** randevu bağlantısı, süre sonu işi (worker/pg-boss durumu kodlamadan önce doğrulanacak), "hak harcanmadı iptal" testleri.
4. **İade ve hak düzeltme:** iki kişi, önizleme, banka referansı, `para_iade` türü.
5. **Öğrenci paneli ve satış sihirbazı (web + mobil).**
6. **İçe aktarım (gerçek).**
7. **Kapı:** tam paketler, e2e, üç koşum, bağımsız gözden geçirme (para/yetki odaklı), kapı raporu.
Tahmini sıra bağımlılığa göredir, tarihe göre değil.

## 7. Kullanıcıdan karar bekleyen konular (öneri ilk sırada)
- **K-1 Yer tutma süresi:** öneri 24 saat; dekont yüklenince finans incelemesi bitene kadar donar; öğrenci başına en çok 2 açık yer tutma (kontenjan kötüye kullanımı). Alternatif: yer tutma yok, hak gelince randevu.
- **K-2 Ödeme yöntemi (pilot):** öneri havale/EFT + elden alınan (kayıtlı). Banka hesabı bilgisi Ayarlar'da. Pilotta elden ödeme olacak mı?
- **K-3 Dekontu kim yükler:** öneri yönetim + girişi olan öğrenci (18+ ya da 13-17). Alternatif: yalnız yönetim (daha az risk, daha çok iş).
- **K-4 Dört göz ödemede:** öneri satışı kaydeden dekontu onaylayamaz, ayardan kapatılabilir (kapatma denetime yazılır; tek personelli pilot için). Tutar eşiğiyle sınırlama alternatif.
- **K-5 İndirim:** öneri yalnız Süper yönetici ve Yönetici, gerekçe zorunlu, tavan ayarı (varsayılan %20); Finans indirim veremez.
- **K-6 İçe aktarım kapsamı:** öneri öğrenci + paket + kalan hak; **geçmiş dersler aktarılmaz** (kalan hak yeter, yönetimi ve hatayı azaltır). PLAN "ders" de diyor; onay gerekir.
- **K-7 Süre sonu:** öneri hak süresi dolunca bakiye hesapta kullanılamaz + günlük işle `sure_sonu` satırı yazılır; bildirim Faz 3.
- Hâlâ açık (kullanıcıya ait, bloklamaz): cayma/iade hukuku, fatura/makbuz, muhasebe görüşü, pilot ölçeği (yer tutma limiti ve finans kuyruğu boyutu için).

## 8. Test ve kapı (CLAUDE.md katmanları)
Para, yetki, RLS, migrasyon, kişisel veri ve denetim testleri her dilimde. Ek kabul testleri: iade toplamı tam ödenene eşit (yuvarlama), iki kişi kuralı DB'de de, ödeme tekrarında tek hak, dekont yolu geçişi (path traversal, tür sahteciliği, boyut), yer tutma süre sonunda iade yok, içe aktarım tekrarında çift kayıt yok, RLS'te öğrenci başkasının ödemesini görmez. Kapı maddeleri `faz1_qa-security-engineer.md` kalıbıyla yazılır (dilim 1 başında QA taslağı).
