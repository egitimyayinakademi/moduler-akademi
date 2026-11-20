import type postgres from "postgres";

/**
 * RLS (0019) altında uygulama rolü aktörsüz satır görmez. Testlerin doğrudan fikstür yazan bağlantıları (havuz `sql`) bu sabit aktörle açılır:
 * bağlantı başlangıç parametresi `app.aktor_id`. `aktorIslemi` işlem içinde `set_config(..., true)` ile gerçek aktörü bunun ÜSTÜNE yazar;
 * bu yüzden servis davranışı değişmez. Aktör `planlama` rolünde bir personeldir (randevu, yoklama, takvim yazma izinleri vardır).
 */
export const TEST_AKTOR = "00000000-0000-4000-8000-0000000000a1";
export const TEST_AKTOR_AYARI = { "app.aktor_id": TEST_AKTOR };

/** Sahip bağlantısıyla, tekrar çalıştırılabilir. */
export async function testAktoruHazirla(sahip: postgres.Sql): Promise<void> {
  await sahip`
    INSERT INTO kimlik.kullanici (id, eposta, telefon, ad, soyad, durum)
    VALUES (${TEST_AKTOR}, 'rls.test.aktor@ornek.test', '+905999990001', 'RLS', 'Aktor', 'aktif') ON CONFLICT DO NOTHING`;
  await sahip`
    INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod)
    SELECT ${TEST_AKTOR}::uuid, 'planlama' WHERE NOT EXISTS (SELECT 1 FROM kimlik.kullanici_rol WHERE kullanici_id = ${TEST_AKTOR}::uuid AND rol_kod = 'planlama')`;
}
