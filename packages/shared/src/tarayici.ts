import { config } from "zod";

/**
 * Tarayıcı girişinde İLK içe aktarılır (apps/web/src/main.tsx): şemalar tanımlanmadan önce çalışmalı.
 * zod hız için `new Function` dener; sayfa ilkesi (CSP) bunu engeller ve her açılışta ihlal kaydı düşer. Kapalıyken doğrulama sonucu aynıdır.
 */
config({ jitless: true });
