#!/usr/bin/env node
// B-53: uretimde ILK Super Yonetici acilisi (bootstrap). Parola olusturulmaz ve hicbir yere yazilmaz: hesap davet bekler,
// davet baglantisi (/davet#belirtec) yalniz bu betigi calistiranin terminaline BIR KEZ basilir; dosyaya ya da gunluge yazilmaz.
//
// Kullanim (goz onunde, yetkili bir kisi tarafindan, sunucuda):
//   DATABASE_URL=<owner/migrasyon baglantisi> node scripts/ilk-super.mjs --ad "Ad Soyad" --eposta ornek@alan.tr --telefon +905XXXXXXXXX --site https://akademi.ornek.tr
//
// Guvenceler: aktif bir Super Yonetici zaten varsa REDDEDER (tekrar calistirilarak ikinci Super acilamaz; sonraki Super'ler
// uygulamadan, Super'in yeniden dogrulamasi ve gerekcesiyle eklenir). Hesap, rol, davet ve denetim kaydi tek islemde yazilir.
// Davet suresi 7 gun; sure dolarsa Super yoksa betik yeniden calistirilabilir (eski bekleyen hesap kullanilir, yeni davet uretilir).

import postgres from 'postgres';
import { rastgeleBelirtec, sha256 } from '../apps/api/src/moduller/kimlik/belirtec.ts';

const DAVET_SURESI_SN = 7 * 24 * 3600;
const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFON = /^\+90\d{10}$/;

function dur(ileti, kod = 1) {
  console.error(`HATA: ${ileti}`);
  process.exit(kod);
}

function arg(ad) {
  const i = process.argv.indexOf(`--${ad}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const adSoyad = (arg('ad') ?? '').trim().replace(/\s+/g, ' ');
const eposta = (arg('eposta') ?? '').trim().toLowerCase();
const telefon = (arg('telefon') ?? '').replace(/[\s()-]/g, '');
const site = (arg('site') ?? '').trim().replace(/\/+$/, '');

if (!process.env.DATABASE_URL) dur('DATABASE_URL tanimli degil.');
if (adSoyad.split(' ').length < 2) dur('--ad "Ad Soyad" en az iki sozcuk olmali.');
if (!EPOSTA.test(eposta)) dur('--eposta gecersiz.');
if (!TELEFON.test(telefon)) dur('--telefon +905XXXXXXXXX biciminde olmali (giris kodu bu numaraya gider).');
if (!/^https:\/\/[^\s/]+$/.test(site)) dur('--site https://alan.adi biciminde olmali (yol ve sorgu olmadan).');

const parcalar = adSoyad.split(' ');
const soyad = parcalar.pop();
const ad = parcalar.join(' ');
const belirtec = rastgeleBelirtec();
const url = process.env.DATABASE_URL;
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const sonuc = await sql.begin(async (tx) => {
    // Es zamanli iki calistirma ayni anda Super acamasin.
    await tx`SELECT pg_advisory_xact_lock(hashtext('ilk-super'))`;
    const [var_] = await tx`
      SELECT 1 FROM kimlik.kullanici_yetki y JOIN kimlik.kullanici k ON k.id = y.kullanici_id
       WHERE 'super_yonetici' = ANY (y.personel_roller) AND k.durum = 'aktif' AND k.silindi_at IS NULL LIMIT 1`;
    if (var_) return { red: 'Aktif bir Super Yonetici zaten var: bu betik yalniz ilk acilis icindir.' };

    let [k] = await tx`SELECT id, durum FROM kimlik.kullanici WHERE lower(eposta) = ${eposta} AND silindi_at IS NULL`;
    if (k && k.durum !== 'davet_bekliyor') return { red: 'Bu e-posta baska bir hesaba ait.' };
    if (!k) {
      [k] = await tx`
        INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum)
        VALUES (${eposta}, ${telefon}, ${ad}, ${soyad}, 'davet_bekliyor') RETURNING id`;
    }
    await tx`
      INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'super_yonetici')
      ON CONFLICT (kullanici_id, rol_kod) DO UPDATE SET bitis_at = NULL`;
    await tx`UPDATE kimlik.personel_davet SET bitis_at = clock_timestamp() WHERE kullanici_id = ${k.id} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
    await tx`
      INSERT INTO kimlik.personel_davet (kullanici_id, belirtec_ozet, olusturan_id, bitis_at)
      VALUES (${k.id}, ${sha256(belirtec)}, ${k.id}, now() + make_interval(secs => ${DAVET_SURESI_SN}))`;
    await tx`
      INSERT INTO sistem.denetim_kaydi (aktor_id, aktor_rol, eylem, nesne_tur, nesne_id, sonra, gerekce)
      VALUES (NULL, 'sistem', 'personel.ilk_super_acildi', 'kullanici', ${k.id}, ${JSON.stringify({ roller: ['super_yonetici'], durum: 'davet_bekliyor' })}::jsonb, 'ilk acilis betigi')`;
    return { tamam: true };
  });
  if (sonuc.red) dur(sonuc.red, 2);
  // Belirtec yalniz burada, bir kez. Kopyalayip guvenli kanaldan hesap sahibine iletin; bu cikti saklanmamali.
  console.log(`Ilk Super Yonetici hesabi hazir (davet bekliyor, 7 gun gecerli).\nDavet baglantisi (bir kez gosterilir):\n${site}/davet#${belirtec}`);
} catch (e) {
  // Baglanti adresi sizmasin.
  dur(`${e.code ?? ''} ${String(e.message).split(url).join('<url>')}`);
} finally {
  await sql.end({ timeout: 5 });
}
