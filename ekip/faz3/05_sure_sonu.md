# Faz 3: Süre sonu defter işi (karar 40, K-7)

Tarih: 2026-12-11. Onay: kararlar/04 madde 40 ("süresi dolan hak kullanılamaz; günlük işle `sure_sonu` satırı yazılır; bildirim Faz 3").

## Ne yapıldı
- Migrasyon **0029**: `paket.sure_sonu_isle()` (SECURITY DEFINER, argümansız, idempotent). Süresi geçmiş (`bitis_at <= şimdi`), bakiyesi > 0, durumu `aktif` ya da `suresi_doldu` paket için kalan hak tek `sure_sonu` satırıyla düşülür (aktör: sistem hesabı), paket `suresi_doldu` olur, öğrenciye ve 18 yaş altıysa aktif velilerine uygulama içi bildirim (`hak.suresi_doldu`) gider.
- Açık iade talebi (bekliyor/onaylandı) olan paket atlanır; talep kapanınca sonraki turda işlenir.
- Süresi dolmuş pakete sonradan hak dönerse (öğrencinin geç iptali) sonraki tur onu da düşer.
- `sure_sonu` türü artık uygulama rolünden doğrudan yazılamaz (tur kilidi genişledi).
- Worker: kuyruk `sure-sonu`, her gün 00:05 UTC. `pnpm kuyruk:kur` yeniden çalıştırılmalı.

## Finans etkisi
Para tablolarına dokunmaz. Hak zaten kullanılamıyordu (`paket.kullanilabilir_hak` süresi geçmişi dışlar); yalnız defter ve görünüm (Paketlerim "Süresi doldu", kalan 0) eşitlenir. Süre sonu paketine iade yok (03_iade_duzeltme.md, hukuk görüşüne kadar).

## Test
`pnpm db:test` (0029: düşüm, tekrar yok, geç dönüş, bakiyesiz atlanır, veli bildirimi, PUBLIC kapalı); gerçek PG `otomatik-is-pg` (eşzamanlı iki tur paket başına tek satır, uygulama rolü kilidi, worker kuyruğu).
