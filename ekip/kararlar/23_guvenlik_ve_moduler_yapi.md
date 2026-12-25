# 23: Güvenlik düzeltmeleri ve modüler yapıya hazırlık

Dayanak: kullanıcı, 2026-12-25: "tüm güvenlik ve kod yapısını incele ve bir plan çıkartarak tüm her şeyi baştan sona bana sormadan düzenlemeye başla."
Sınır: canlıya alma bu isteğin dışındadır, ayrı onay ister. Migrasyon yok. Yığın değişmez, yeni çalışma zamanı kütüphanesi yok.

## Güvenlik işleri

| İş | Karar |
|---|---|
| Ödeme onayı | Şifre onayı ister (son 5 dakikada verilmişse sormaz). |
| Dekont sayısı | Bir ödemeye en çok 10 farklı dosya. Aynı dosyanın tekrarı sayılmaz. |
| Genel istek sınırı | IP başına, bellekte, dakikada 1200 istek (okul gibi tek IP'den çıkan kalabalık takılmasın); girişsiz kart dönüşünde 30. Aşılırsa 429 `COK_ISTEK`. |
| Web kabuğu | CSP başlığı Caddy'de. |
| Oturum süresi | Yönetim (yönetici hesabı) web 3 gün, mobil 7 gün. Diğer hesaplar 14/30 gün. |
| Sunucu imajı | Yalnız çalışma zamanı bağımlılıkları. |
| Araçlar | Bilinen açığı olan pnpm, vite, vitest sürümleri yükseltilir. |

### Ödeme akışına etkisi
Değişen tek şey onayın önündeki kapıdır: `POST /odemeler/:id/onayla` son 5 dakikada şifre girilmemişse 403 `YENIDEN_DOGRULAMA_GEREKLI` döner ve hiçbir kayıt yazmaz. Tutar, hak yazımı, dört göz ve idempotency aynı kalır. iyzico ile gelen ödemeler bu uçtan geçmez, etkilenmez. Finans kullanıcısı arka arkaya onaylarken şifreyi en çok 5 dakikada bir girer.

## Modüler yapı (yapıldı, 25 Ara 2026)

Tek uygulama ve tek veritabanı kaldı. API kodu katman yerine alana göre gruplandı; davranış, uçlar ve izinler değişmedi.

```
apps/api/src/
  app.ts, server.ts, worker.ts   giriş noktaları (dağıtım komutları aynı)
  rotalar.ts                     modüllerin rotalarını toplar
  depolar.ts                     modüllerin depolarını kurar
  cekirdek/                      veritabanı, yetki, hata, idempotency, istek sınırı; hiçbir modülü bilmez
  moduller/<ad>/                 <konu>-rota.ts, <konu>-servis.ts, <konu>-depo.ts, tipler.ts, index.ts
```

| Modül | İçerik |
|---|---|
| kimlik | giriş, oturum, şifre özeti, personel |
| ogrenci | öğrenci, veli kaydı, çocuk bağı, dosyadan aktarım |
| kurs | branş, kurs |
| paket | paket, satış, ödeme, dekont, iade, hak defteri, iyzico |
| ders | öğretmen, ders oturumu, randevu, bekleme, telafi, yoklama, iş listesi |
| bildirim, duyuru, odev, rapor, yasal, aranacak, ayar, denetim | adıyla aynı |
| sifre | şifre yenileme bağlantısı |
| veli | velinin gördüğü ekranlar |
| zamanli | worker işleri |

### Kurallar
`apps/api/test/modul-sinirlari.test.ts` her çalıştırmada denetler, izin listesi de oradadır:
1. Başka modül yalnız `index.ts` üzerinden ve yalnız izin listesindeyse kullanılır. İzinler döngü kurmaz.
2. Servis yalnız kendi modülünün ya da izinli modülün deposunu kullanır.
3. SQL yalnız `*-depo.ts` içindedir (istisna: işlem açıcı, `ilk-yonetici.ts`).
4. Modül yalnız kendine yazılmış tablolara yazar. Okuma (JOIN) serbesttir.

Yeni modül: klasörü ve `index.ts` dosyasını açın, `depolar.ts` ile `rotalar.ts` içine ekleyin, testteki listelere yazın.

### Bilinçli bırakılanlar
- `ogrenci` ve `ders`, profille aynı işlemde giriş hesabı açtığı için `kimlik` tablolarına yazar; `ders` telafi hakkını `paket.ogrenci_paketi` tablosuna yazar. Ayırmak işlemi bölerdi. Testte açıkça listelidir.
- Modüller arası SQL okuması serbesttir; ileride bir modül ayrı servise çıkarılacaksa önce bunlar kesilir.
- Web kodu zaten `features/` altında alana göre bölünmüştür; ona ayrı bir sınır kuralı eklenmedi.

## Bu işin dışında
SMTP, yedek (karar 45) ve deponun GitHub görünürlüğü kullanıcıdadır.
