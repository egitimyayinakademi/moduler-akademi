# P6 öğrenci/veli kaydı: gözden geçirme raporu (20 Kas 2026)

Kapsam: P6-1..P6-4 (commit 467b923 .. d7c85be + bu tur). Odak: yetki, hesap ele geçirme, numaralandırma, veri sızıntısı. Kodlayan oturumun ayrı turu; bağımsız ikinci göz değildir (alt ajan kullanılmadı).

## Bulgular
| # | Bulgu | Önem | Durum |
|---|---|---|---|
| 1 | Hedef hesap aynı zamanda personelse (öğrenci/veli + finans, destek...) Destek/Yönetici iletişimi, daveti, veli numarasını değiştirip kod hedefini kendine çekebilirdi (hesap ele geçirme). | Yüksek | Kapandı: `personelHedefiKoru`, yalnız `personel.duzenle` (Süper); iki testle sınandı. |
| 2 | Vekil yol listesi `/ogrenciler` ve `/veliler` içermiyordu (ekran API'ye 404). | Orta | Kapandı (vekil, nginx örneği, iki sabit liste testi). |
| 3 | `/ders-oturumlari`, `/randevular` gibi diğer Faz 1 yolları da vekil listesinde yok. | Orta | Kapandı (`apps/web/pwa/vekil.ts` API_YOLLARI /ders-bul, /ders-oturumlari, /ders-serileri, /is-listesi, /ogretmen, /randevular, /randevularim içerir; nginx örneği ayrıca doğrulanmadı). |
| 4 | B-43'ün `/personel` iletişim düzeltme kısmı yok. | Orta | Kapandı (`12_personel` B-43 testi, `POST /personel/:id/iletisim`). |
| 5 | Veliler ekranında "numarayı aç" (NumaraGoster) yok; açık roller numarayı doğrudan görüyor. | Düşük | Kapandı 2026-11-21: liste maskeli, "Göster" ayrı istek ve denetim (`GET /veliler/:id/iletisim`). |

## Doğrulananlar
- Kod hedefi: ikinci/pasif/silinmiş veli ve 18 yaş aynı 401; kanal oturumda; 18. gün reddi; numara yanıt ve denetimde yok (apps/api/test/oturum-k2-pg).
- K-P6-1: bağ kapat, birincil yap, veli numarası, doğum tarihi yalnız `ogrenci.tam`, rota ve servis katmanında; Destek 403, yeniden doğrulama zorunlu.
- Veli arama: tam telefon, maskeli ad, aynı yanıt, 30/15 dk sınırı, denetim.
- Matris (13_matris) ve V2 testi yeni uçları kapsıyor.

## Koşulmayanlar
`pnpm e2e`, mobil ayrıntı ekranı görüntüsü, gerçek giriş akışıyla tarayıcı turu (görsel doğrulama geçici kimlikle yapıldı), `tests/guvenlik` tam paket bu son değişiklikten sonra.
