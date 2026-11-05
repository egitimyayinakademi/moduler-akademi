-- 0006_idempotency (up)
-- VERI ETKISI: Yeni tablo sistem.idempotency_kaydi (bos); mevcut veriye dokunmaz. Bagimlilik: 0003_sistem.
-- Idempotency-Key kayitlari: anahtar = "<kullanici_id|->:<istemci anahtari>". parmak_izi istek ozeti (yontem+url+govde);
-- ayni anahtar + farkli parmak izi = cakisma. tamamlandi=false: istek ucusta (INSERT ile anahtar kapilir, ikinci
-- es zamanli istek PK ihlali alir); tamamlandi=true: durum/govde/icerik_turu doludur ve yeniden oynatilir.
-- bitis_at: kaydin son gecerlilik zamani (varsayilan 24 saat); temizlik is (pg-boss, yonetim rolu) ile yapilir,
-- akademi_app DELETE yetkisi YOKTUR.
CREATE TABLE sistem.idempotency_kaydi (
  anahtar        text PRIMARY KEY,
  parmak_izi     text NOT NULL,
  durum          integer CHECK (durum IS NULL OR durum BETWEEN 100 AND 599),   -- HTTP durum kodu, tamamlaninca dolar
  govde          text,
  icerik_turu    text,
  tamamlandi     boolean NOT NULL DEFAULT false,
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  bitis_at       timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  CONSTRAINT idempotency_tamam_durum CHECK (NOT tamamlandi OR durum IS NOT NULL)
);
CREATE INDEX idempotency_kaydi_bitis_idx ON sistem.idempotency_kaydi (bitis_at);
