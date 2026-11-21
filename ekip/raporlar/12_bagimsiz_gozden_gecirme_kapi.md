# Bağımsız gözden geçirme: Faz 1 kapı sonrası değişiklikler (2026-11-21)
Kapsam: `git diff 2470155..HEAD` (apps/api/src, apps/web/src, packages/shared/src, db). Yöntem: kodu yazan oturumdan bağımsız, salt okunur ajan (yetki, KVKK, RLS odaklı); bulgular ayrıca kodla doğrulandı. Testler ajan tarafından koşulmadı; düzeltme sonrası ilgili paketler koşuldu.

**Yüksek: 0. Orta: 0.** Dört konu temiz: veli iletişim ucu `GET /veliler/:id/iletisim` (izin iki katmanda, yetkisiz için var olan/olmayan kimlik aynı 403, denetime değer yazılmaz, `no-store`, SW API önbelleği yok, açık değer yalnız React durumunda), `veliKaydiniFiltrele` (yeni nesne, doğum tarihi geçmez, maske yeterli, `numaraAcilabilir` ile uç tutarlı), `yer_tutan_sayisi` ile doluluk (yalnız `takvim.goruntule` uçları; tüm bu rollerde `randevu.goruntule` var, yeni çıkarım yüzeyi yok), `dersBul` CTE (öğrenci kimliği oturumdan, RLS uygulanıyor, anlam aynı). 0018 ve 0019 RLS: DEFINER işlevlerde sabit `search_path`, PUBLIC'ten REVOKE, DELETE politikası yok, aktörsüz satır yok.

| # | Bulgu | Önem | Durum |
|---|---|---|---|
| 1 | `PgDersOturumuDeposu.randevuSayisi` ham RLS'li sayım yapıyordu; servis kuralları (yayından alma, max indirme) buna dayanır. `takvim.duzenle` olup `randevu.goruntule` olmayan bir rol tanımlanırsa sayı 0 görünür, kural atlanır | Düşük (bugün tetiklenmez) | Kapandı: `ders.yer_tutan_sayisi` kullanıldı; ders-oturumu, düzeltme, randevu, qa-p9 pg paketleri 93/93 |
| 2 | Veli numarası toplu çekme: `/veliler/:id/iletisim` hız sınırsız (`/veliler/ara` sınırlı); Destek tüm kimlikleri dolaşıp numara açabilir, tek iz denetim satırı | Düşük | Açık, bilinen kabul (karar 09). Öneri: aktör başına kısa sürede çok açılışta denetimden uyarı ya da sayaç; pilot öncesi karar |
| 3 | Liste ve uç, bağı kapanmış ya da tüm çocukları 18 yaşını geçmiş velileri de döndürür; numaraları açılabilir kalır (amaç sınırlaması sorusu) | Düşük | Açık soru: bilinçli mi? KVKK/hukuk görüşüyle birlikte (kararlar/04 "hukuk" açık maddesi) |
| 4 | `Numara` bileşeni telefon yoksa "Kayıtlı değil" gösterir; telefonu olmayıp e-postası olan velinin e-postası açılamaz | Düşük (işlev) | Açık, güvenlik değil; e-posta açma ekranı ürün işi |
