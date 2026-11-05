# API çatısı: Fastify

Tarih: 2026-11-05. Sahip: backend-developer. Dayanak: kullanıcı onayı 2 (04_kullanici_onaylari.md: "Fastify veya Hono").

## Karar
`apps/api` çatısı **Fastify 5** (TypeScript, ESM). Paylaşılan sözleşmeler (Zod şemaları, hata kodları, yetki, iade/bakiye hesabı) `@akademi/shared` içinde; API ona bağımlıdır.

## Gerekçe
- **Test kolaylığı:** `fastify.inject` ile sunucu portu açmadan HTTP testi; `buildApp()` fabrikası her teste temiz örnek verir.
- **Ara katman modeli:** yaşam döngüsü kancaları (onRequest, preHandler, onSend) ve rota başına `config` ile "varsayılan ret" yetki, `Idempotency-Key` ve istemci sürüm denetimi tek yerde, rota bildirimiyle eşleşir.
- **Olgunluk:** hata işleyici, JSON/doğrulama hataları, günlükleme (pino, kişisel veri maskeleme için kanca), ileride çok parçalı yükleme (dekont) ve hız sınırı için resmî eklentiler var.
- **Node 24 / Windows:** sorunsuz çalışır; ek altyapı gerektirmez. Yerel geliştirme `tsx`, test `vitest`.
- **Hono neden değil:** edge/çoklu çalışma zamanı avantajı bu projede gereksiz (tek Node API + worker, Türkiye içi VPS); kanca ve eklenti ekosistemi Fastify'da bizim ihtiyaçlara (günlükleme, çok parçalı dosya, hız sınırı) daha hazır.

## Sonuçlar
- Hata sözleşmesi: tüm yanıtlar `{kod, parametreler}`; metin istemcide üretilir.
- Rota bildirimi: `config.acik: true` (bilinçli herkese açık), `config.izin: "<izin anahtarı>"` (yetkili rota) ya da hiçbiri = **reddedilir**. Yazma rotalarında `config.idempotent: true`.
- İstemci sürümü başlığı: `X-Istemci-Surum`; eski sürüm 426 `ISTEMCI_SURUMU_ESKI`.
- Veritabanı erişimi depo (repository) arayüzleri arkasında; bu fazda bellek içi sahte uygulama, PostgreSQL bağlantısı `db/` ve veri mimarı ile birlikte sonraki adımda.
- Kuyruk pg-boss (03 karar 4) ve bildirim/outbox işleri ayrı worker sürecinde; API ile aynı `@akademi/shared` paketini kullanır.
