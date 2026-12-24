// Migrasyon testi: PGlite (gomulu PostgreSQL 18, WASM) ile. Calistirma: node --test db/test/
//
// PGlite SINIRLARI (gercek PostgreSQL'de ayrica dogrulanmalidir, burada test EDILMEZ):
//  - Roller ve yetkiler (GRANT/REVOKE, "uygulama rolune yalniz INSERT,SELECT") yok: tek kullanici, superuser gibi calisir.
//  - Gercek es zamanlilik yok (tek baglanti): FOR UPDATE ile seri hale getirme ve 100 paralel istek yaris testi sinanamaz.
//  - RLS politikalari bu fazda yok; sonraki migrasyonlarla birlikte gercek PG'de sinanmali.
//  - scripts/migrate.mjs icindeki postgres.js adaptoru (gercek baglanti) sinanamaz; yalniz calistirma mantigi sinanir.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { asagi, durum, migrasyonlariOku, yukari } from '../../scripts/migrate.mjs';

/** PGlite'i migrate.mjs adaptor sozlesmesine uyarlar. */
function adaptor(db) {
  const sarmala = (q) => ({
    exec: async (m) => { if (m) await q.exec(m); },
    rows: async (m, p = []) => (await q.query(m, p)).rows,
    run: async (m, p = []) => { await q.query(m, p); },
  });
  return { ...sarmala(db), tx: (fn) => db.transaction((t) => fn(sarmala(t))) };
}

async function hataVerir(db, sql, parcaMetin) {
  await assert.rejects(
    () => db.query(sql),
    (e) => {
      if (parcaMetin) assert.match(String(e.message), parcaMetin);
      return true;
    },
    `Hata bekleniyordu: ${sql}`,
  );
}

/** Beklenen migrasyon listesi (0001..SON_MIGRASYON, boşluksuz). Yeni migrasyon eklenince yalnız SON_MIGRASYON artar. */
const SON_MIGRASYON = 40;
const SURUMLER = Array.from({ length: SON_MIGRASYON }, (_, i) => String(i + 1).padStart(4, '0'));

let _rvSira = 0;
/** Gercek randevu: brans+kurs+ogretmen+yayinda oturum (gelecek, benzersiz saat) + randevu. tur 'bireysel' | 'grup'. Doner { randevuId, oturumId, iptal(kaynak) }. */
async function randevuOlustur(db, ogrenciId, tur = 'bireysel') {
  const n = ++_rvSira;
  const { rows: [b] } = await db.query(`INSERT INTO ders.brans (ad) VALUES ('T Brans ${n}') RETURNING id`);
  const { rows: [k] } = await db.query(`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES ('${b.id}', 'T Kurs ${n}', '${tur}', 60, 1, ${tur === 'grup' ? 5 : 1}) RETURNING id`);
  const { rows: [u] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'T', 'Ogr ${n}') RETURNING id`);
  const { rows: [p] } = await db.query(`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES ('${u.id}') RETURNING id`);
  await db.query(`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES ('${p.id}', '${b.id}')`);
  const { rows: [o] } = await db.query(`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
    VALUES ('${k.id}', '${p.id}', now() + interval '2 days' + make_interval(hours => ${n}), 60, now() + interval '2 days 1 hour' + make_interval(hours => ${n}), '${tur}', 1, ${tur === 'grup' ? 5 : 1}, now() + interval '1 day', 'yayinda', now()) RETURNING id`);
  const { rows: [r] } = await db.query(`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${o.id}', '${ogrenciId}', 'onaylandi', now() + interval '1 day') RETURNING id`);
  return {
    randevuId: r.id, oturumId: o.id, bransId: b.id,
    iptal: async (kaynak = 'ogrenci') => (await db.query(`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak, gerekce) VALUES ('${r.id}', '${o.id}', '${kaynak}', 'test') RETURNING id`)).rows[0].id,
  };
}

const sema = async (db) =>
  (await db.query(`SELECT schema_name FROM information_schema.schemata WHERE schema_name IN ('kimlik','kisi','sistem','paket','ders') ORDER BY 1`)).rows.map((r) => r.schema_name);

describe('migrasyon calistirici', () => {
  let db, a, mig;
  before(async () => {
    db = new PGlite({ extensions: { btree_gist } }); // 0012 CREATE EXTENSION btree_gist; uzanti verilmezse 0A000
    a = adaptor(db);
    mig = await migrasyonlariOku();
  });
  after(async () => { await db.close(); });

  test('dosya cifti ve numaralandirma dogru (0001..0015, hepsi up+down)', () => {
    assert.deepEqual(mig.map((m) => m.surum), SURUMLER);
    for (const m of mig) {
      assert.match(m.upSql, /VERI ETKISI/, `${m.surum} up basinda veri etkisi notu yok`);
      assert.match(m.downSql, /VERI ETKISI/, `${m.surum} down basinda veri etkisi notu yok`);
    }
  });

  test('tum up dosyalari sirayla uygulanir; ikinci calistirma bir sey yapmaz', async () => {
    assert.deepEqual(await yukari(a, mig), SURUMLER);
    assert.deepEqual(await yukari(a, mig), []);
    assert.deepEqual(await sema(db), ['ders', 'kimlik', 'kisi', 'paket', 'sistem']);
  });

  test('tohum veri: 8 rol, izinler', async () => {
    const r = await db.query('SELECT count(*)::int AS n FROM kimlik.rol');
    assert.equal(r.rows[0].n, 8);
    const hesap = await db.query(`SELECT DISTINCT hesap_turu FROM kimlik.rol ORDER BY 1`);
    assert.deepEqual(hesap.rows.map((x) => x.hesap_turu), ['ogrenci', 'ogretmen', 'veli', 'yonetici']);
  });

  describe('kimlik', () => {
    test('e-posta buyuk/kucuk harf duyarsiz tekil', async () => {
      await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Ali@Ornek.com','Ali','Yilmaz')`);
      await hataVerir(db, `INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'ali@ornek.COM','Ali','Baska')`, /unique|duplicate/i);
      // e-postasiz kullanici (girissiz) birden fazla olabilir
      await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'A','B'), ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'C','D')`);
    });

    test('kullanici_rol cokludan coka: bir kullanici iki rol, ayni rol iki kez olmaz', async () => {
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'cok@rol.com','Cok','Rol') RETURNING id`);
      await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ($1,'ogretmen'), ($1,'veli')`, [k.id]);
      await hataVerir(db, `INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ('${k.id}','veli')`, /duplicate|unique/i);
      await hataVerir(db, `INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ('${k.id}','yok_rol')`, /foreign key/i);
    });
  });

  describe('kisi', () => {
    test('dogum_tarihi zorunlu', async () => {
      await hataVerir(db, `INSERT INTO kisi.ogrenci_profili (ad, soyad) VALUES ('Ece','Kaya')`, /null value|not-null/i);
    });

    test('yas_sinifi 13 ve 18 sinirlarini dogru hesaplar', async () => {
      const s = async (d, ref) => (await db.query(`SELECT kisi.yas_sinifi($1::date, $2::date) AS s`, [d, ref])).rows[0].s;
      assert.equal(await s('2013-06-15', '2026-06-14'), 'yas_13_alti');
      assert.equal(await s('2013-06-15', '2026-06-15'), 'yas_13_17');
      assert.equal(await s('2008-06-15', '2026-06-14'), 'yas_13_17');
      assert.equal(await s('2008-06-15', '2026-06-15'), 'yas_18_ustu');
    });

    test('ogrenciye 3. veli eklenemez; 2. veli gerekce ister; kapanan baglanti yer acar', async () => {
      const kullanici = async (n) => (await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, $1,'V','V') RETURNING id`, [`veli${n}@ornek.com`])).rows[0].id;
      const veli = async (n) => (await db.query(`INSERT INTO kisi.veli (kullanici_id) VALUES ($1) RETURNING id`, [await kullanici(n)])).rows[0].id;
      const { rows: [o] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Ece','Kaya','2015-03-02') RETURNING id`);
      const [v1, v2, v3] = [await veli(1), await veli(2), await veli(3)];

      const baglan = (v, birincil, gerekce) =>
        db.query(`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES ($1,$2,$3,$4) RETURNING id`, [v, o.id, birincil, gerekce]);

      await baglan(v1, true, null);
      await assert.rejects(() => baglan(v2, false, null), /gerekce|check/i, 'gerekcesiz ikinci veli reddedilmeli');
      const { rows: [b2] } = await baglan(v2, false, 'Ayrı yaşayan anne, ikinci veli');
      await assert.rejects(() => baglan(v3, false, 'Üçüncü kişi'), /en fazla 2 aktif veli/i, '3. veli reddedilmeli');
      // ayni ogrenciye ikinci birincil veli de olmaz
      await assert.rejects(() => baglan(v3, true, null), /en fazla 2|unique|duplicate/i);

      // ikinci baglanti kapatilinca yer acilir
      await db.query(`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE id = $1`, [b2.id]);
      await baglan(v3, false, 'Yeni ikinci veli');
    });
  });

  describe('sistem.denetim_kaydi (yalniz-ekleme)', () => {
    test('INSERT calisir; UPDATE, DELETE, TRUNCATE hata verir', async () => {
      await db.query(`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur, nesne_id, sonra) VALUES ('test.ekle','ogrenci','1','{"a":1}')`);
      await hataVerir(db, `UPDATE sistem.denetim_kaydi SET eylem = 'x'`, /yalniz-ekleme/);
      await hataVerir(db, `DELETE FROM sistem.denetim_kaydi`, /yalniz-ekleme/);
      await hataVerir(db, `TRUNCATE sistem.denetim_kaydi`, /yalniz-ekleme/);
      const r = await db.query(`SELECT count(*)::int AS n FROM sistem.denetim_kaydi`);
      assert.equal(r.rows[0].n, 1);
    });
  });

  describe('paket.hak_defteri (yalniz-ekleme)', () => {
    let paketId; let ogrenciId;
    before(async () => {
      const { rows: [o] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Deniz','Ak','2010-01-01') RETURNING id`);
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ('P10','10 Ders','bireysel',10,90,300000) RETURNING id`);
      const { rows: [p] } = await db.query(
        `INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
         VALUES ($1,$2,10,299999, now(), now() + interval '90 days') RETURNING id, birim_deger_kurus`, [o.id, t.id]);
      paketId = p.id; ogrenciId = o.id;
      assert.equal(String(p.birim_deger_kurus), '29999', 'birim deger tam bolme (yuvarlama farki son iadeye)');
      await db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES ($1,'verildi',10,'odeme:1:verildi')`, [paketId]);
    });

    const ekle = (tur, adet, ek = {}) =>
      db.query(
        `INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id, idem_anahtari)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [paketId, tur, adet, ek.neden ?? null, ek.randevu ?? null, ek.iptal ?? null, ek.idem ?? null],
      );

    test('UPDATE, DELETE, TRUNCATE hata verir', async () => {
      await hataVerir(db, `UPDATE paket.hak_defteri SET adet = 99`, /yalniz-ekleme/);
      await hataVerir(db, `DELETE FROM paket.hak_defteri`, /yalniz-ekleme/);
      await hataVerir(db, `TRUNCATE paket.hak_defteri`, /yalniz-ekleme/);
    });

    test('tur kumesi kilitli: tanimsiz tur reddedilir, 10 turun hepsi kabul edilir', async () => {
      await assert.rejects(() => ekle('hediye', 1), /check|hak_defteri_tur_check/i);
      await assert.rejects(() => ekle('VERILDI', 1), /check/i);
      const { rows } = await db.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'hak_defteri_tur_check'`);
      for (const t of ['verildi', 'kullanildi', 'iade', 'telafi', 'aktarim_cikis', 'aktarim_giris', 'fark', 'duzeltme', 'acilis', 'sure_sonu']) {
        assert.match(rows[0].d, new RegExp(`'${t}'`), `${t} CHECK kumesinde yok`);
      }
    });

    test('yon ve neden kurallari', async () => {
      await assert.rejects(() => ekle('verildi', -1, { idem: 'yon:1' }), /hak_defteri_yon/);
      const rv = await randevuOlustur(db, ogrenciId);
      await assert.rejects(() => ekle('kullanildi', 1, { randevu: rv.randevuId }), /hak_defteri_yon|harcanmamis/); // 0014 tetikleyicisi CHECK'ten once calisir
      await assert.rejects(() => ekle('duzeltme', 1), /hak_defteri_neden/);       // nedensiz duzeltme olmaz
      await assert.rejects(() => ekle('kullanildi', -1), /hak_defteri_kullanildi_randevu/); // randevusuz kullanim olmaz
    });

    test('bir randevuda iki kez hak dusmez; ayni iptal ayni turde bir kez; idem tekrarsiz', async () => {
      const rv1 = await randevuOlustur(db, ogrenciId); const r1 = rv1.randevuId;
      await ekle('kullanildi', -1, { randevu: r1 });
      await assert.rejects(() => ekle('kullanildi', -1, { randevu: r1 }), /unique|duplicate/i);
      const i1 = await rv1.iptal(); // 0015: iade harcanmis randevuya, iptal olayiyla (N2); randevu basina tek olay (N4)
      await ekle('iade', 1, { randevu: r1, iptal: i1 });
      await assert.rejects(() => ekle('iade', 1, { randevu: r1, iptal: i1 }), /unique|duplicate/i);
      await assert.rejects(() => db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES ('${paketId}','verildi',10,'odeme:1:verildi')`), /unique|duplicate/i);
    });

    test('bakiye negatife dusemez; bakiye gorunumu satirlardan hesaplanir', async () => {
      // simdiye kadar: +10 -1 +1 = 10
      let { rows: [b] } = await db.query(`SELECT bakiye, toplam_eklenen, toplam_dusen FROM paket.hak_bakiye WHERE ogrenci_paketi_id = $1`, [paketId]);
      assert.deepEqual([Number(b.bakiye), Number(b.toplam_eklenen), Number(b.toplam_dusen)], [10, 11, 1]);
      await assert.rejects(() => ekle('sure_sonu', -11), /negatif/i);
      await ekle('sure_sonu', -10);
      ({ rows: [b] } = await db.query(`SELECT bakiye FROM paket.hak_bakiye WHERE ogrenci_paketi_id = $1`, [paketId]));
      assert.equal(Number(b.bakiye), 0);
      const rNeg = (await randevuOlustur(db, ogrenciId)).randevuId;
      await assert.rejects(() => ekle('kullanildi', -1, { randevu: rNeg }), /negatif/i);
    });

    test('tutar sutunlari bigint (kurus)', async () => {
      const { rows } = await db.query(
        `SELECT table_name, column_name, data_type FROM information_schema.columns
          WHERE table_schema = 'paket' AND column_name LIKE '%kurus' ORDER BY 1, 2`);
      assert.ok(rows.length >= 4);
      for (const r of rows) assert.equal(r.data_type, 'bigint', `${r.table_name}.${r.column_name} bigint olmali`);
    });
  });


  describe('0005 veri butunlugu ve 0006 idempotency', () => {
    test("B-1: odemesiz/anahtarsiz 'verildi' reddedilir; ayni odeme_id tekil; 'acilis' serbest", async () => {
      const { rows: [o] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Odeme','Test','2011-01-01') RETURNING id`);
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ('P5','5 Ders','grup',5,30,100000) RETURNING id`);
      const { rows: [p] } = await db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
        VALUES ($1,$2,5,100000, now() - interval '1 hour', now() + interval '30 days') RETURNING id`, [o.id, t.id]);
      const f2 = (await randevuOlustur(db, o.id, 'grup')).randevuId;
      const ekle = (tur, adet, ek = '') => db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, ${ek ? 'odeme_id, neden' : 'neden'}) VALUES ('${p.id}','${tur}',${adet}, ${ek ? `'${ek}', 'x'` : "'x'"})`);
      await hataVerir(db, `INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet) VALUES ('${p.id}','verildi',5)`, /hak_defteri_verildi_kaynak/);
      await ekle('verildi', 5, '00000000-0000-0000-0000-00000000f001');
      await assert.rejects(() => ekle('verildi', 5, '00000000-0000-0000-0000-00000000f001'), /unique|duplicate/i);
      await ekle('acilis', 2);
      // B-7: iptal pakette kullanildi reddedilir, iade serbest
      await db.query(`UPDATE paket.ogrenci_paketi SET durum = 'iptal' WHERE id = $1`, [p.id]);
      await hataVerir(db, `INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES ('${p.id}','kullanildi',-1,'${f2}')`, /hak harcamaya uygun degil/);
      await db.query(`UPDATE paket.ogrenci_paketi SET durum = 'aktif', hak_surum = hak_surum WHERE id = $1`, [p.id]);
      const { rows: [{ hs }] } = await db.query(`SELECT hak_surum AS hs FROM paket.ogrenci_paketi WHERE id = $1`, [p.id]);
      assert.equal(Number(hs), 2, 'hak_surum her hak satirinda artar');
    });

    test('B-8: gelecek dogum tarihi reddedilir; B-4: yas_sinifi varsayilan referansi TR gunu', async () => {
      await hataVerir(db, `INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('G','G', (timezone('Europe/Istanbul', now()))::date + 1)`, /dogum_gelecek_degil/);
      const { rows: [r] } = await db.query(`SELECT kisi.yas_sinifi(((timezone('Europe/Istanbul', now()))::date - interval '18 years')::date) AS s`);
      assert.equal(r.s, 'yas_18_ustu');
    });

    test('B-5: telefon normalize + tekillik; bos telefonlar serbest', async () => {
      const n = async (t) => (await db.query(`SELECT kimlik.telefon_normalize($1) AS x`, [t])).rows[0].x;
      assert.equal(await n('+90 (532) 111 22 33'), '905321112233');
      assert.equal(await n('0532 111 22 33'), '905321112233');
      assert.equal(await n('5321112233'), '905321112233');
      assert.equal(await n('00905321112233'), '905321112233');
      assert.equal(await n('  '), null);
      await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+905321112233','A','B','aktif'), ('',  'C','D','pasif'), (' ', 'E','F','pasif'), (NULL, 'G','H','pasif')`);
      await hataVerir(db, `INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('0532 111 22 33','X','Y')`, /kullanici_telefon_uq|unique|duplicate/i);
    });

    test('0006: sistem.idempotency_kaydi anahtar PK, tamamlandi icin durum zorunlu', async () => {
      await db.query(`INSERT INTO sistem.idempotency_kaydi (anahtar, parmak_izi) VALUES ('k1','h')`);
      await hataVerir(db, `INSERT INTO sistem.idempotency_kaydi (anahtar, parmak_izi) VALUES ('k1','h2')`, /unique|duplicate/i);
      await hataVerir(db, `UPDATE sistem.idempotency_kaydi SET tamamlandi = true WHERE anahtar = 'k1'`, /idempotency_tamam_durum/);
      await db.query(`UPDATE sistem.idempotency_kaydi SET tamamlandi = true, durum = 201, govde = '{}' WHERE anahtar = 'k1'`);
    });
  });

  describe('0007 oturum ve izin katalogu', () => {
    const izinler = async (rol) => (await db.query('SELECT izin_kod FROM kimlik.rol_izin WHERE rol_kod = $1', [rol])).rows.map((r) => r.izin_kod);

    test('eski izin kodlari yeni anahtarlara tasindi; iki kisi onayi kararlar/06 ile ayni', async () => {
      const kodlar = (await db.query('SELECT kod FROM kimlik.izin')).rows.map((r) => r.kod);
      for (const eski of ['iade.onay', 'hak.duzeltme_onay', 'ogrenci.oku', 'ogrenci.yaz', 'paket.oku', 'paket.yaz', 'kullanici.yonet']) {
        assert.ok(!kodlar.includes(eski), eski);
      }
      for (const rol of ['super_yonetici', 'yonetici', 'finans']) {
        const i = await izinler(rol);
        assert.ok(i.includes('iade.talep') && i.includes('iade.onayla'), rol);
      }
      for (const rol of ['planlama', 'destek', 'ogretmen', 'ogrenci', 'veli']) {
        const i = await izinler(rol);
        assert.ok(!i.includes('iade.talep') && !i.includes('iade.onayla'), rol);
      }
      for (const rol of ['super_yonetici', 'yonetici']) {
        const i = await izinler(rol);
        assert.ok(i.includes('hak.duzelt') && i.includes('hak.duzelt.onayla'), rol);
      }
      assert.ok(!(await izinler('finans')).includes('hak.duzelt.onayla'));
    });

    test('rol_izin PLAN 3 matrisi: ornek hucreler, personel yalniz super yonetici', async () => {
      assert.ok((await izinler('super_yonetici')).includes('personel.tam'));
      for (const rol of ['yonetici', 'finans', 'planlama', 'destek']) {
        assert.ok(!(await izinler(rol)).some((i) => i.startsWith('personel.')), rol);
      }
      const destek = await izinler('destek');
      assert.ok(destek.includes('ogrenci.duzenle') && !destek.includes('ogrenci.tam') && !destek.includes('ayar.goruntule'));
      assert.ok(!(await izinler('planlama')).includes('finans.goruntule'));
    });

    test('0 dersli paket division by zero degil CHECK ile reddedilir; birim deger ayni hesaplanir', async () => {
      const { rows: [o] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Sifir','Ders','2011-01-01') RETURNING id`);
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ('P0','Sifir','grup',1,30,100) RETURNING id`);
      const ekle = (ders) => db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
        VALUES ($1,$2,$3,1000, now(), now() + interval '1 day') RETURNING birim_deger_kurus`, [o.id, t.id, ders]);
      await assert.rejects(() => ekle(0), (e) => e.code === '23514' && /ders_sayisi_anlik/.test(e.message));
      const { rows: [p] } = await ekle(3);
      assert.equal(String(p.birim_deger_kurus), '333');
    });

    test('oturum ve kod tablolari yalniz ozet kabul eder; kapsam kumesi kilitli', async () => {
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'oturum@ornek.com','O','T') RETURNING id`);
      const h = 'a'.repeat(64);
      await hataVerir(db, `INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at) VALUES ('${k.id}','duz-belirtec','web', now())`, /belirtec_ozet/);
      await hataVerir(db, `INSERT INTO kimlik.dogrulama_kodu (kullanici_id, amac, bilet_ozet, kod_ozet, bitis_at) VALUES ('${k.id}','giris','${h}','123456', now())`, /kod_ozet/);
      await hataVerir(db, `INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('baska','${h}',1, now())`, /kapsam/);
    });

    test('kullanici_yetki gorunumu suresi dolan rolu saymaz', async () => {
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'yetki@ornek.com','Y','T') RETURNING id`);
      await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, bitis_at) VALUES ($1,'finans', now() - interval '1 day'), ($1,'veli', NULL)`, [k.id]);
      const { rows: [y] } = await db.query('SELECT roller, personel_roller, turler, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = $1', [k.id]);
      assert.deepEqual(y.roller, ['veli']);
      assert.deepEqual(y.personel_roller, []);
      assert.deepEqual(y.turler, ['veli']);
      assert.ok(y.izinler.includes('cocuk.goruntule') && !y.izinler.includes('finans.goruntule'));
    });
  });

  describe('0008 oturum sertlestirme', () => {
    const h = 'b'.repeat(64);
    let sira = 0;
    async function kur(roller = ['finans']) {
      sira += 1;
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, $1,'S','T') RETURNING id`, [`sert${sira}@ornek.com`]);
      for (const r of roller) await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ($1,$2)`, [k.id, r]);
      const { rows: [o] } = await db.query(`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at) VALUES ($1,$2,'web', now() + interval '1 day') RETURNING id`, [k.id, sira.toString(16).padStart(64, '0')]);
      return { id: k.id, oturum: o.id };
    }
    const iptalMi = async (id) => (await db.query('SELECT iptal_at IS NOT NULL AS i FROM kimlik.oturum WHERE id = $1', [id])).rows[0].i;

    test('kapsam kumesine giris_hesap_ip eklendi', async () => {
      await db.query(`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('giris_hesap_ip','${h}',1, now())`);
    });

    for (const set of [`durum = 'pasif'`, `durum = 'kilitli'`, `silindi_at = now()`]) {
      test(`kullanici ${set}: oturum kalici iptal, geri donunce dirilmez`, async () => {
        const u = await kur();
        await db.query(`UPDATE kimlik.kullanici SET ${set} WHERE id = $1`, [u.id]);
        assert.equal(await iptalMi(u.oturum), true);
        await db.query(`UPDATE kimlik.kullanici SET durum = 'aktif', silindi_at = NULL WHERE id = $1`, [u.id]);
        assert.equal(await iptalMi(u.oturum), true);
      });
    }

    test('kullanici diger alanlari degisince ya da aktif kalinca oturum surer', async () => {
      const u = await kur();
      await db.query(`UPDATE kimlik.kullanici SET ad = 'Yeni', son_giris_at = now(), durum = 'aktif' WHERE id = $1`, [u.id]);
      assert.equal(await iptalMi(u.oturum), false);
    });

    test('son rol bitince (bitis_at veya satir silme) iptal; baska rol kalirsa surer', async () => {
      const u = await kur(['finans', 'veli']);
      await db.query(`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = $1 AND rol_kod = 'finans'`, [u.id]);
      assert.equal(await iptalMi(u.oturum), false, 'veli rolu kaldi');
      await db.query(`DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = $1 AND rol_kod = 'veli'`, [u.id]);
      assert.equal(await iptalMi(u.oturum), true);
      await db.query(`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = $1`, [u.id]);
      assert.equal(await iptalMi(u.oturum), true, 'rol geri verilince dirilmez');
    });

    test('rolu kendiliginden suresi dolmus hesaba rol verilince acik oturum iptal olur', async () => {
      const u = await kur(['finans']);
      // Sure dolmasi olaysizdir: tetikleyici calismadan bitis_at gecmise cekilir.
      await db.query(`ALTER TABLE kimlik.kullanici_rol DISABLE TRIGGER USER`);
      await db.query(`UPDATE kimlik.kullanici_rol SET bitis_at = now() - interval '1 day' WHERE kullanici_id = $1`, [u.id]);
      await db.query(`ALTER TABLE kimlik.kullanici_rol ENABLE TRIGGER USER`);
      assert.equal(await iptalMi(u.oturum), false);
      await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ($1, 'veli')`, [u.id]);
      assert.equal(await iptalMi(u.oturum), true);
    });
  });

  describe('0009 ayar ve ice aktarim', () => {
    test('ayar tohumu PLAN varsayilanlari; denetim.oku hala hicbir role bagli degil', async () => {
      const { rows } = await db.query('SELECT anahtar, deger, birim, surum FROM sistem.ayar ORDER BY anahtar');
      assert.deepEqual(rows, [
        { anahtar: 'hak.bitis_bildirim_gun', deger: [7, 1], birim: 'gun', surum: 1 },
        { anahtar: 'hatirlatma.saat', deger: [24, 1], birim: 'saat', surum: 1 },
        { anahtar: 'iptal.ucretsiz_sure_saat', deger: 6, birim: 'saat', surum: 1 },
        { anahtar: 'katilim.girme_sure_saat', deger: 24, birim: 'saat', surum: 1 },
        { anahtar: 'min_katilimci.kontrol_saat', deger: 24, birim: 'saat', surum: 1 },
        { anahtar: 'telafi.gecerlilik_gun', deger: 60, birim: 'gun', surum: 1 },
      ]);
      const { rows: ayarRolleri } = await db.query(`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = 'ayar.duzenle' ORDER BY 1`);
      assert.deepEqual(ayarRolleri.map((r) => r.rol_kod), ['super_yonetici', 'yonetici']);
    });

    test('ayar kisitlari: kapsam, birim, deger turu, surum', async () => {
      await hataVerir(db, `INSERT INTO sistem.ayar (kapsam, anahtar, deger, birim) VALUES ('kurs','x.y','1','saat')`, /check/i);
      await hataVerir(db, `INSERT INTO sistem.ayar (anahtar, deger, birim) VALUES ('x.y','1','yil')`, /check/i);
      await hataVerir(db, `INSERT INTO sistem.ayar (anahtar, deger, birim) VALUES ('x.y','"metin"','saat')`, /check/i);
      await hataVerir(db, `UPDATE sistem.ayar SET surum = 0 WHERE anahtar = 'hatirlatma.saat'`, /check/i);
    });

    test('ice aktarim kaydi: sayilar tutarli, ozet bicimi, kullanici zorunlu; kisi verisi sutunu yok', async () => {
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'aktarim@ornek.com','A','K') RETURNING id`);
      const ekle = (ozet, t, g, h) => `INSERT INTO sistem.ice_aktarim_kaydi (tur, asama, dosya_ozet, dosya_bayt, toplam, gecerli, hatali, olusturan_id)
        VALUES ('ogrenci','on_izleme','${ozet}',10,${t},${g},${h},'${k.id}')`;
      await db.query(ekle('a'.repeat(64), 3, 2, 1));
      await hataVerir(db, ekle('a'.repeat(64), 3, 2, 2), /ice_aktarim_sayilar/);
      await hataVerir(db, ekle('kisa', 3, 2, 1), /check/i);
      const { rows: sutun } = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'sistem' AND table_name = 'ice_aktarim_kaydi'`);
      assert.deepEqual(sutun.map((s) => s.column_name).sort(), ['asama', 'dosya_bayt', 'dosya_ozet', 'gecerli', 'hatali', 'id', 'kaynak_id', 'olusma_at', 'olusturan_id', 'toplam', 'tur']);
    });
  });

  describe('0011 personel, davet, telefon', () => {
    const roller = async (izin) => (await db.query(`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = '${izin}' ORDER BY 1`)).rows.map((r) => r.rol_kod);

    test('karar 04/10, 04/11, 04/16: izin-rol tablosu birebir', async () => {
      assert.deepEqual(await roller('denetim.oku'), ['super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('veli.baglanti'), ['destek', 'super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('ogretmen.goruntule'), ['destek', 'planlama', 'super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('veli.goruntule'), ['destek', 'finans', 'super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('rapor.ders.goruntule'), ['planlama', 'super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('rapor.finans.goruntule'), ['finans', 'super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('personel.duzenle'), ['super_yonetici']);
    });

    test('davet bekleyen hesapta telefon zorunlu; dolu telefon bosaltilamaz; telefonsuz eski satir guncellenebilir', async () => {
      await hataVerir(db, `INSERT INTO kimlik.kullanici (eposta, ad, soyad, durum) VALUES ('d1@o.test','A','B','davet_bekliyor')`, /kullanici_davet_telefon/);
      await hataVerir(db, `INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES ('d2@o.test','  ','A','B','davet_bekliyor')`, /kullanici_davet_telefon/);
      const { rows: [t] } = await db.query(`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES ('d3@o.test','+905000000091','A','B','davet_bekliyor') RETURNING id`);
      await hataVerir(db, `UPDATE kimlik.kullanici SET telefon = NULL WHERE id = '${t.id}'`, /bosaltilamaz/);
      await hataVerir(db, `UPDATE kimlik.kullanici SET telefon = ' ' WHERE id = '${t.id}'`, /bosaltilamaz/);
      const { rows: [e] } = await db.query(`INSERT INTO kimlik.kullanici (eposta, ad, soyad, durum) VALUES ('d4@o.test','A','B','pasif') RETURNING id`);
      await db.query(`UPDATE kimlik.kullanici SET son_giris_at = now() WHERE id = '${e.id}'`);
      await db.query(`UPDATE kimlik.kullanici SET telefon = '+905000000092' WHERE id = '${e.id}'`);
    });

    test('davet tablosu yalniz ozet kabul eder; giris_siniri davet_ip kapsami var', async () => {
      const { rows: [k] } = await db.query(`SELECT id FROM kimlik.kullanici WHERE eposta = 'd3@o.test'`);
      await hataVerir(db, `INSERT INTO kimlik.personel_davet (kullanici_id, belirtec_ozet, olusturan_id, bitis_at) VALUES ('${k.id}','duz-belirtec','${k.id}', now())`, /check/i);
      await db.query(`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('davet_ip','${'b'.repeat(64)}',1, now())`);
      const { rows: s } = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'kimlik' AND table_name = 'personel_davet'`);
      assert.deepEqual(s.map((x) => x.column_name).sort(), ['belirtec_ozet', 'bitis_at', 'id', 'kullanici_id', 'kullanildi_at', 'olusma_at', 'olusturan_id']);
    });
  });

  describe('0012 ders temeli', () => {
    test('btree_gist kurulu; uuid gist EXCLUDE calisir', async () => {
      assert.equal((await db.query(`SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`)).rows.length, 1);
      await db.query(`CREATE TEMP TABLE gecici_ex (u uuid, r tstzrange, EXCLUDE USING gist (u WITH =, r WITH &&))`);
      const u = '11111111-1111-4111-8111-111111111111';
      await db.query(`INSERT INTO gecici_ex VALUES ('${u}', tstzrange('2026-01-01 10:00+00','2026-01-01 11:00+00'))`);
      await db.query(`INSERT INTO gecici_ex VALUES ('${u}', tstzrange('2026-01-01 11:00+00','2026-01-01 12:00+00'))`);
      await hataVerir(db, `INSERT INTO gecici_ex VALUES ('${u}', tstzrange('2026-01-01 10:30+00','2026-01-01 10:40+00'))`, /exclusion|conflict/i);
      await db.query('DROP TABLE gecici_ex');
    });

    test('ders semasi tablolari (0012 + 0013 + 0014: randevu, iptal olayi, yoklama; uygunluk/izin 1B yok)', async () => {
      const { rows } = await db.query(`SELECT table_schema || '.' || table_name AS t FROM information_schema.tables WHERE table_schema = 'ders' OR table_name = 'ogretmen_profili' ORDER BY 1`);
      assert.deepEqual(rows.map((r) => r.t), ['ders.bekleme', 'ders.brans', 'ders.ders_kaydi', 'ders.ders_oturumu', 'ders.ders_serisi', 'ders.iptal_olayi', 'ders.katilim_gorunumu', 'ders.kurs', 'ders.odev', 'ders.odev_durumu', 'ders.ogretmen_brans', 'ders.randevu', 'ders.yer_tutma', 'ders.yer_tutma_durumu', 'ders.yoklama', 'kisi.ogretmen_profili']);
    });

    test('izinler: yeni anahtarlar karar 04/21, 04/26, 01/6 ile', async () => {
      const roller = async (izin) => (await db.query(`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = '${izin}' ORDER BY 1`)).rows.map((r) => r.rol_kod);
      for (const i of ['kurs.duzenle', 'ogretmen.duzenle', 'yoklama.duzenle']) assert.deepEqual(await roller(i), ['planlama', 'super_yonetici', 'yonetici'], i);
      assert.deepEqual(await roller('randevu.istisna'), ['super_yonetici', 'yonetici']);
      assert.deepEqual(await roller('oturum.kendi.yapamadi'), ['ogretmen']);
      assert.deepEqual(await roller('ogretmen.kendi.baglanti'), ['ogretmen']);
    });

    test('brans ve kurs kisitlari', async () => {
      const { rows: [b] } = await db.query(`INSERT INTO ders.brans (ad) VALUES ('Matematik') RETURNING id`);
      await hataVerir(db, `INSERT INTO ders.brans (ad) VALUES ('MATEMATIK')`, /brans_ad_uq/);
      await hataVerir(db, `INSERT INTO ders.brans (ad) VALUES (' bosluklu ')`, /brans_ad_bicim/);
      const kurs = (ad, tur, s, mn, mx) => `INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES ('${b.id}', '${ad}', '${tur}', ${s}, ${mn}, ${mx})`;
      await db.query(kurs('Uslu', 'grup', 60, 2, 8));
      await hataVerir(db, kurs('USLU', 'grup', 60, 2, 8), /kurs_brans_ad_uq/);
      await hataVerir(db, kurs('Aa', 'grup', 44, 2, 8), /check/i);
      await hataVerir(db, kurs('Bb', 'grup', 60, 9, 8), /kurs_kontenjan/);
      await hataVerir(db, kurs('Cc', 'bireysel', 60, 1, 2), /kurs_kontenjan/);
      await db.query(kurs('Dd', 'bireysel', 45, 1, 1));
      await hataVerir(db, `DELETE FROM ders.brans WHERE id = '${b.id}'`, /foreign key/i);
    });

    test('ogretmen profili ve yetkinlik; sistem.aktor_id bos metinde NULL', async () => {
      const { rows: [k] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'O','T') RETURNING id`);
      await hataVerir(db, `INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES ('${k.id}','http://zoom.us/j/1')`, /ogretmen_profili_sabit_link/);
      const { rows: [p] } = await db.query(`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES ('${k.id}','https://zoom.us/j/1') RETURNING id, durum`);
      assert.equal(p.durum, 'aktif');
      await hataVerir(db, `INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES ('${k.id}')`, /ogretmen_profili_kullanici_uq/);
      const { rows: [b] } = await db.query(`INSERT INTO ders.brans (ad) VALUES ('Fizik') RETURNING id`);
      await db.query(`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES ('${p.id}','${b.id}')`);
      await hataVerir(db, `INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES ('${p.id}','${b.id}')`, /duplicate|unique/i);
      await db.query(`SELECT set_config('app.aktor_id', '', false)`);
      assert.equal((await db.query('SELECT sistem.aktor_id() AS a')).rows[0].a, null);
      await db.query(`SELECT set_config('app.aktor_id', '${k.id}', false)`);
      assert.equal((await db.query('SELECT sistem.aktor_id()::text AS a')).rows[0].a, k.id);
      await db.query(`SELECT set_config('app.aktor_id', '', false)`);
    });
  });

  describe('0016 ogrenci kaydi on kosullari (B-46, B-49, K-2)', () => {
    let db; let d16;
    before(async () => {
      d16 = new PGlite({ extensions: { btree_gist } });
      db = d16;
      await yukari(adaptor(db), mig);
    });
    after(async () => { await d16.close(); });
    const n = async (t) => (await db.query(`SELECT kimlik.telefon_normalize($1) AS x`, [t])).rows[0].x;
    const kullanici = async (telefon, durum = 'pasif', eposta = null) =>
      (await db.query(`INSERT INTO kimlik.kullanici (ad, soyad, telefon, durum, eposta) VALUES ('T','K',$1,$2,$3) RETURNING id`, [telefon, durum, eposta])).rows[0].id;
    const dogum = (yas) => `(timezone('Europe/Istanbul', now())::date - interval '${yas} years' - interval '1 day')::date`;
    const ogrenci = async (kullaniciId, yas) =>
      (await db.query(`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES ($1,'O','G', ${dogum(yas)}) RETURNING id`, [kullaniciId])).rows[0].id;
    const veliBagi = async (ogrenciId, veliTelefon, veliDurum = 'davet_bekliyor') => {
      const vk = await kullanici(veliTelefon, veliDurum);
      const { rows: [v] } = await db.query(`INSERT INTO kisi.veli (kullanici_id) VALUES ($1) RETURNING id`, [vk]);
      await db.query(`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES ($1,$2)`, [v.id, ogrenciId]);
      return vk;
    };

    test('B-46: acik ulke kodu korunur; +55XXXXXXXX ile +90XXXXXXXX ayri anahtar, TR bicimleri ayni anahtar', async () => {
      assert.equal(await n('+5512345678'), '5512345678');
      assert.equal(await n('+905512345678'), '905512345678');
      assert.equal(await n('05512345678'), '905512345678');
      assert.equal(await n('5512345678'), '905512345678');
      assert.equal(await n('00905512345678'), '905512345678');
      assert.equal(await n('+90 (551) 234 56 78'), '905512345678');
      assert.equal(await n('  '), null);
      assert.equal(await n('+'), null);
      await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+5598765432','Y','A','pasif')`);
      await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+905598765432','T','R','pasif')`);
      await hataVerir(db, `INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('0559 876 54 32','X','Y','pasif')`, /kullanici_telefon_uq/);
    });

    test('B-49: telefonsuz yeni aktif hesap reddedilir; telefonlu ve pasif gecer', async () => {
      await hataVerir(db, `INSERT INTO kimlik.kullanici (ad, soyad, durum, eposta) VALUES ('Q','A','aktif','b49a@t.test')`, /telefon zorunlu/);
      await hataVerir(db, `INSERT INTO kimlik.kullanici (ad, soyad, durum, telefon) VALUES ('Q','A','aktif', ' ')`, /telefon zorunlu/);
      await db.query(`INSERT INTO kimlik.kullanici (ad, soyad, durum, telefon) VALUES ('Q','A','aktif','05320000016')`);
      await db.query(`INSERT INTO kimlik.kullanici (ad, soyad, durum) VALUES ('Q','A','pasif')`);
    });

    test('B-49: eski satir: pasif telefonsuz hesabin aktife donmesi serbest (0011 karari); davet beklemeye donus reddedilir', async () => {
      const id = await kullanici(null, 'pasif');
      await db.query(`UPDATE kimlik.kullanici SET son_giris_at = now() WHERE id = $1`, [id]);
      await db.query(`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = '${id}'`);
      await db.query(`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = '${id}'`);
      await hataVerir(db, `UPDATE kimlik.kullanici SET durum = 'davet_bekliyor' WHERE id = '${id}'`, /kullanici_davet_telefon/);
    });

    test('K-2: telefonsuz aktif yalniz 13-17 ogrenci + e-posta + gecerli birincil veli ile; tek islemde sirayla yazilir', async () => {
      await db.exec('BEGIN');
      const u = await kullanici(null, 'aktif', 'k2ok@t.test');
      const o = await ogrenci(u, 15);
      await veliBagi(o, '05320000021');
      await db.exec('COMMIT');
    });

    test('K-2: islem sonunda veli yok / 18+ / 13 alti / e-postasiz / pasif veli / kapali bag / yalniz ikinci veli reddedilir', async () => {
      const dene = async (ad, hazirla) => {
        await db.exec('BEGIN');
        try {
          await hazirla();
          await assert.rejects(() => db.exec('COMMIT'), /telefon zorunlu/, ad);
        } finally { await db.exec('ROLLBACK').catch(() => {}); }
      };
      await dene('veli yok', async () => { const u = await kullanici(null, 'aktif', 'a1@t.test'); await ogrenci(u, 15); });
      await dene('18+', async () => { const u = await kullanici(null, 'aktif', 'a2@t.test'); const o = await ogrenci(u, 19); await veliBagi(o, '05320000022'); });
      await dene('13 alti', async () => { const u = await kullanici(null, 'aktif', 'a3@t.test'); const o = await ogrenci(u, 10); await veliBagi(o, '05320000023'); });
      await dene('e-postasiz', async () => { const u = await kullanici(null, 'aktif'); const o = await ogrenci(u, 15); await veliBagi(o, '05320000024'); });
      await dene('pasif veli', async () => { const u = await kullanici(null, 'aktif', 'a5@t.test'); const o = await ogrenci(u, 15); await veliBagi(o, '05320000025', 'pasif'); });
      await dene('kapali bag', async () => {
        const u = await kullanici(null, 'aktif', 'a6@t.test'); const o = await ogrenci(u, 15); await veliBagi(o, '05320000026');
        await db.query(`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = $1`, [o]);
      });
      await dene('yalniz ikinci veli', async () => {
        const u = await kullanici(null, 'aktif', 'a7@t.test'); const o = await ogrenci(u, 15);
        const vk = await kullanici('05320000027', 'davet_bekliyor');
        const { rows: [v] } = await db.query(`INSERT INTO kisi.veli (kullanici_id) VALUES ($1) RETURNING id`, [vk]);
        await db.query(`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES ($1,$2,false,'ikinci')`, [v.id, o]);
      });
    });

    test('K-2: telefonsuz davet bekleyen 13-17 ogrenci (veli ile) gecer; davet kabulunde (aktif) veli kopmussa reddedilir', async () => {
      await db.exec('BEGIN');
      const u = await kullanici(null, 'davet_bekliyor', 'k2dv@t.test');
      const o = await ogrenci(u, 14);
      await veliBagi(o, '05320000041');
      await db.exec('COMMIT');
      await db.query(`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = $1`, [o]);
      await hataVerir(db, `UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = '${u}'`, /kullanici_aktif_telefon/);
    });

    test('kod_kanali: varsayilan kendi; yalniz kendi/veli', async () => {
      const u = await kullanici('05320000031', 'aktif');
      const ekle = (ozet, kanal) => db.query(`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at${kanal ? ', kod_kanali' : ''}) VALUES ('${u}', '${ozet.repeat(64)}', 'web', now() + interval '1 day'${kanal ? `, '${kanal}'` : ''}) RETURNING kod_kanali`);
      assert.equal((await ekle('a', null)).rows[0].kod_kanali, 'kendi');
      assert.equal((await ekle('b', 'veli')).rows[0].kod_kanali, 'veli');
      await assert.rejects(() => ekle('c', 'baska'), /kod_kanali/);
    });

    test('giris_siniri: kod_telefon kapsami kabul edilir', async () => {
      await db.query(`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('kod_telefon', '${'f'.repeat(64)}', 1, now() + interval '1 hour')`);
    });
  });

  describe('0010 on izleme siniri ve idempotency temizligi', () => {
    test('giris_siniri on_izleme_kullanici kapsamini kabul eder, bilinmeyeni reddeder', async () => {
      const ozet = 'a'.repeat(64);
      await db.query(`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('on_izleme_kullanici','${ozet}',1, now() + interval '1 minute')`);
      await hataVerir(db, `INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis) VALUES ('baska','${ozet}',1, now())`, /check/i);
      await db.query(`DELETE FROM kimlik.giris_siniri WHERE anahtar_ozet = '${ozet}'`);
    });

    test('idempotency_temizle yalniz suresi dolani siler, parti sinirina uyar, gecersiz adeti reddeder', async () => {
      const ekle = (a, bitis) => db.query(`INSERT INTO sistem.idempotency_kaydi (anahtar, parmak_izi, bitis_at) VALUES ('${a}','p', now() + interval '${bitis}')`);
      await ekle('eski-1', '-2 hours'); await ekle('eski-2', '-1 hours'); await ekle('eski-3', '-1 minutes'); await ekle('canli', '1 hours');
      const sil = async (sql) => (await db.query(sql)).rows[0].n;
      assert.equal(await sil('SELECT sistem.idempotency_temizle(2) AS n'), 2);
      const kalan = async () => (await db.query(`SELECT anahtar FROM sistem.idempotency_kaydi WHERE anahtar = 'canli' OR anahtar LIKE 'eski-%' ORDER BY anahtar`)).rows.map((r) => r.anahtar);
      assert.deepEqual(await kalan(), ['canli', 'eski-3']);
      assert.equal(await sil('SELECT sistem.idempotency_temizle() AS n'), 1);
      assert.equal(await sil('SELECT sistem.idempotency_temizle() AS n'), 0);
      assert.deepEqual(await kalan(), ['canli']);
      await hataVerir(db, 'SELECT sistem.idempotency_temizle(0)', /pozitif/);
      await db.query(`DELETE FROM sistem.idempotency_kaydi WHERE anahtar = 'canli'`);
    });

    test('islev PUBLIC icin calistirilamaz', async () => {
      const { rows: [r] } = await db.query(`SELECT proacl::text AS acl FROM pg_proc WHERE proname = 'idempotency_temizle'`);
      assert.ok(r.acl && !/(^|[{,])=X/.test(r.acl), 'PUBLIC EXECUTE kalmamali');
    });
  });

  describe('0013 ders oturumu', () => {
    test('tablolar, EXCLUDE [) sinir, iptal haric, CHECK ve yetkinlik tetikleyicisi', async () => {
      const { rows: [b] } = await db.query(`INSERT INTO ders.brans (ad) VALUES ('Kimya') RETURNING id`);
      const { rows: [k] } = await db.query(`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES ('${b.id}', 'Organik', 'grup', 60, 1, 5) RETURNING id`);
      const { rows: [u] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Ogr', 'Ders') RETURNING id`);
      const { rows: [p] } = await db.query(`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES ('${u.id}') RETURNING id`);
      const ekle = (bas, bit, sure, iptal = false) => `INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at${iptal ? ', durum, iptal_kaynak, iptal_gerekce' : ''})
        VALUES ('${k.id}', '${p.id}', '${bas}', ${sure}, '${bit}', 'grup', 1, 5, '${bas}'::timestamptz - interval '1 hour'${iptal ? ", 'iptal', 'yonetim', 'test'" : ''})`;
      await hataVerir(db, ekle('2031-03-04 10:00+00', '2031-03-04 11:00+00', 60), /yetkin degil/);
      await db.query(`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES ('${p.id}', '${b.id}')`);
      await db.query(ekle('2031-03-04 10:00+00', '2031-03-04 11:00+00', 60));
      await db.query(ekle('2031-03-04 11:00+00', '2031-03-04 12:00+00', 60)); // bitisik: cakismaz
      await hataVerir(db, ekle('2031-03-04 10:30+00', '2031-03-04 11:30+00', 60), /oturum_ogretmen_cakisma/);
      await hataVerir(db, ekle('2031-03-04 13:00+00', '2031-03-04 13:50+00', 50), /oturum_sure/);
      await hataVerir(db, ekle('2031-03-04 13:00+00', '2031-03-04 13:59+00', 60), /oturum_bitis/);
      await db.query(ekle('2031-03-04 10:00+00', '2031-03-04 11:00+00', 60, true)); // iptal cakismaz
    });
  });

  // Ayri PGlite ornegi: zincirli hak satirlari (kullanildi, iade, kullanildi) 0014 down'u kasten durdurur; ana ornegin tam geri alma testi temiz kalsin.
  describe('0014 randevu', () => {
    let db; let db14; let ogr; let paket;
    before(async () => {
      db14 = new PGlite({ extensions: { btree_gist } });
      db = db14;
      await yukari(adaptor(db14), mig);
      ({ rows: [ogr] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Rand','Evu','2012-01-01') RETURNING id`));
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ('P14','14 Ders','bireysel',10,90,100000) RETURNING id`);
      ({ rows: [paket] } = await db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
        VALUES ('${ogr.id}','${t.id}',10,100000, now() - interval '1 hour', now() + interval '90 days') RETURNING id`));
      await db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES ('${paket.id}','verildi',10,'odeme:14')`);
    });
    const defter = (tur, adet, ek = {}, p = paket.id) => db.query(
      `INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING harcama_no`,
      [p, tur, adet, ek.neden ?? null, ek.randevu ?? null, ek.iptal ?? null]);

    test('kontenjan, ogrenci cakismasi ([) sinir), kapali ders ve saat kaydirma', async () => {
      const { rows: [b] } = await db.query(`INSERT INTO ders.brans (ad) VALUES ('K14') RETURNING id`);
      const { rows: [k] } = await db.query(`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES ('${b.id}','K14k','grup',60,1,5) RETURNING id`);
      const ogretmen = async (n) => {
        const { rows: [u] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'O', 'T${n}') RETURNING id`);
        const { rows: [p] } = await db.query(`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES ('${u.id}') RETURNING id`);
        await db.query(`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES ('${p.id}','${b.id}')`);
        return p.id;
      };
      const oturum = async (n, bas, bit, max, durum = 'yayinda') => (await db.query(`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
        VALUES ('${k.id}','${await ogretmen(n)}','${bas}', 60, '${bit}', 'grup', 1, ${max}, '${bas}'::timestamptz - interval '1 hour', '${durum}', ${durum === 'taslak' ? 'NULL' : "'2031-01-01'"}) RETURNING id`)).rows[0].id;
      const rv = (o, og) => db.query(`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${o}','${og}','onaylandi','2031-01-01')`);
      const yeni = async () => (await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Y','Og','2012-01-01') RETURNING id`)).rows[0].id;
      const o1 = await oturum(1, '2031-05-01 10:00+00', '2031-05-01 11:00+00', 1);
      await rv(o1, ogr.id);
      const baskaOgr = await yeni();
      await hataVerir(db, `INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${o1}','${baskaOgr}','onaylandi','2031-01-01')`, /kontenjan dolu/);
      await rv(await oturum(2, '2031-05-01 11:00+00', '2031-05-01 12:00+00', 5), ogr.id); // bitisik
      const kesisen = await oturum(3, '2031-05-01 10:30+00', '2031-05-01 11:30+00', 5);
      await hataVerir(db, `INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${kesisen}','${ogr.id}','onaylandi','2031-01-01')`, /randevu_ogrenci_cakisma/);
      const taslak = await oturum(4, '2031-06-01 10:00+00', '2031-06-01 11:00+00', 5, 'taslak');
      await hataVerir(db, `INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${taslak}','${ogr.id}','onaylandi','2031-01-01')`, /rezervasyona kapali/);
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = '2031-05-01 13:00+00', bitis_at = '2031-05-01 14:00+00', rezervasyon_kapanis_at = '2031-05-01 12:00+00' WHERE id = '${o1}'`);
      const { rows: [z] } = await db.query(`SELECT r.zaman_araligi = o.zaman_araligi AS esit FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id WHERE o.id = '${o1}'`);
      assert.equal(z.esit, true);
    });

    test('cift harcama engeli, harcama_no zinciri (kullanildi:1, iade:1, kullanildi:2, duzeltme:2), cift donus, baska ogrenci, hayali randevu', async () => {
      const rv = await randevuOlustur(db, ogr.id);
      assert.equal((await defter('kullanildi', -1, { randevu: rv.randevuId })).rows[0].harcama_no, 1);
      await hataVerir(db, `INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES ('${paket.id}','kullanildi',-1,'${rv.randevuId}')`, /hak_defteri_randevu_harcama_uq|unique|duplicate/i);
      const i1 = await rv.iptal();
      await assert.rejects(() => rv.iptal(), /iptal_olayi_randevu_uq/); // 0015 N4
      assert.equal((await defter('iade', 1, { randevu: rv.randevuId, iptal: i1 })).rows[0].harcama_no, 1);
      await assert.rejects(() => defter('iade', 1, { randevu: rv.randevuId, iptal: i1 }), /hak_defteri_randevu_donus_uq|unique|duplicate/i);
      assert.equal((await defter('kullanildi', -1, { randevu: rv.randevuId })).rows[0].harcama_no, 2);
      assert.equal((await defter('duzeltme', 1, { randevu: rv.randevuId, neden: 'duzeltme' })).rows[0].harcama_no, 2);
      const { rows: [{ net }] } = await db.query(`SELECT sum(adet)::int AS net FROM paket.hak_defteri WHERE randevu_id = $1`, [rv.randevuId]);
      assert.equal(net, 0);
      // zincirli satir varken 0014 down eski tekil indeksi kuramaz: HATAYLA DURUR, veri bozulmaz
      await assert.rejects(() => asagi(adaptor(db14), mig, { hedef: '0013' }), /unique|duplicate|hak_defteri_randevu_kullanim_uq/i);
      assert.equal((await db.query(`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = $1`, [rv.randevuId])).rows[0].n, 4);
      const { rows: [dig] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Baska','Og','2012-01-01') RETURNING id`);
      const r2 = await randevuOlustur(db, dig.id);
      await assert.rejects(() => defter('kullanildi', -1, { randevu: r2.randevuId }), /ayni ogrencinin degil/);
      await assert.rejects(() => defter('kullanildi', -1, { randevu: '00000000-0000-0000-0000-00000000dead' }), /randevu bulunamadi/);
    });

    test('telafi: 0 TL paket satiri, kaynak randevu; ozgun paket bakiyesi degismez; kullanilabilir_hak; telafi tanimlari pasif', async () => {
      const bak = async (id) => Number((await db.query(`SELECT bakiye FROM paket.hak_bakiye WHERE ogrenci_paketi_id = $1`, [id])).rows[0].bakiye);
      const rv = await randevuOlustur(db, ogr.id);
      await defter('kullanildi', -1, { randevu: rv.randevuId });
      const once = await bak(paket.id);
      const iptal = await rv.iptal('akademi');
      const { rows: [tn] } = await db.query(`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_BIREYSEL'`);
      const { rows: [tp] } = await db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, kaynak_randevu_id)
        VALUES ($1,$2,1,0, now(), now() + interval '60 days', 'bireysel', $3) RETURNING id, birim_deger_kurus`, [ogr.id, tn.id, rv.randevuId]);
      assert.equal(String(tp.birim_deger_kurus), '0');
      await defter('telafi', 1, { randevu: rv.randevuId, iptal, neden: 'akademi iptali' }, tp.id);
      assert.equal(await bak(paket.id), once); // ozgun paket bakiyesi telafiden etkilenmez
      assert.equal(await bak(tp.id), 1);
      const { rows } = await db.query(`SELECT telafi, bakiye FROM paket.kullanilabilir_hak WHERE ogrenci_paketi_id = $1`, [tp.id]);
      assert.deepEqual(rows.map((r) => [r.telafi, Number(r.bakiye)]), [[true, 1]]);
      const { rows: tanimlar } = await db.query(`SELECT kod, aktif, fiyat_kurus FROM paket.paket_tanimi WHERE kod LIKE 'TELAFI_%' ORDER BY kod`);
      assert.deepEqual(tanimlar.map((r) => [r.kod, r.aktif, Number(r.fiyat_kurus)]), [['TELAFI_BIREYSEL', false, 0], ['TELAFI_GRUP', false, 0]]);
    });

    test('yoklama zinciri: surum atanir (istemci degeri ezilir), surum>1 yalniz duzeltme+gerekce; yoklama ve iptal olayi yalniz ekleme', async () => {
      const rv = await randevuOlustur(db, ogr.id);
      const { rows: [g] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Y','G') RETURNING id`);
      const y = (durum, duzeltme, gerekce) => db.query(`INSERT INTO ders.yoklama (randevu_id, surum, durum, duzeltme, gerekce, giren_id) VALUES ($1, 99, $2, $3, $4, $5) RETURNING surum`, [rv.randevuId, durum, duzeltme, gerekce, g.id]);
      assert.equal((await y('katildi', false, null)).rows[0].surum, 1);
      await assert.rejects(() => y('katilmadi', false, null), /yoklama_surum_duzeltme/);
      await assert.rejects(() => y('katilmadi', true, null), /yoklama_duzeltme_gerekce/);
      assert.equal((await y('katilmadi', true, 'yanlis')).rows[0].surum, 2);
      await hataVerir(db, `UPDATE ders.yoklama SET durum = 'katildi'`, /yalniz-ekleme/);
      await hataVerir(db, `DELETE FROM ders.yoklama`, /yalniz-ekleme/);
      await rv.iptal();
      await hataVerir(db, `UPDATE ders.iptal_olayi SET gerekce = 'x'`, /yalniz-ekleme/);
    });
    after(async () => { await db14.close(); });
  });

  describe('0026 bildirim (Faz 3 dilim 1)', () => {
    let db; let b;
    const kul = async (ad) => (await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, $1, 'B') RETURNING id`, [ad])).rows[0].id;
    const say = async (alici) => Number((await db.query(`SELECT count(*) AS n FROM bildirim.bildirim WHERE alici_id = $1`, [alici])).rows[0].n);
    before(async () => {
      db = new PGlite({ extensions: { btree_gist } });
      await yukari(adaptor(db), mig);
      b = (a, m, h, t = null, tk = 'x1') => db.query(`SELECT bildirim.gonder($1, $2, $3, $4, $5, $6) AS id`, [a, m, h, 'Metin', t, tk]);
    });
    after(async () => { await db.close(); });

    test('gonder: ayni (alici, olay, tekrar) ikinci kez yazilmaz; hedef yol yalniz goreli uygulama yolu', async () => {
      const k = await kul('G');
      assert.ok((await b(k, 'deneme.olay', 'Baslik', '/randevularim')).rows[0].id);
      assert.equal((await b(k, 'deneme.olay', 'Baslik', '/randevularim')).rows[0].id, null);
      assert.ok((await b(k, 'deneme.olay', 'Baslik', null, 'x2')).rows[0].id);
      assert.equal(await say(k), 2);
      await assert.rejects(() => b(k, 'deneme.olay', 'B', '//kotu.example', 'x3'), /bildirim_hedef_yol_check/);
      await assert.rejects(() => b(k, 'deneme.olay', 'B', 'https://kotu.example', 'x4'), /bildirim_hedef_yol_check/);
      await assert.rejects(() => b(k, 'Kotu Olay', 'B', null, 'x5'), /bildirim_olay_check/);
    });

    test('degistirilemez: yalniz okundu_at ilk kez yazilir, geri alinmaz; silinemez', async () => {
      const k = await kul('D');
      await b(k, 'deneme.olay', 'Baslik');
      await hataVerir(db, `UPDATE bildirim.bildirim SET baslik = 'Yeni' WHERE alici_id = '${k}'`, /ilk kez yazilabilir/);
      await db.query(`UPDATE bildirim.bildirim SET okundu_at = now() WHERE alici_id = '${k}'`);
      await hataVerir(db, `UPDATE bildirim.bildirim SET okundu_at = NULL WHERE alici_id = '${k}'`, /ilk kez yazilabilir/);
      await hataVerir(db, `DELETE FROM bildirim.bildirim WHERE alici_id = '${k}'`, /bildirim silinemez/);
      await hataVerir(db, `TRUNCATE bildirim.bildirim CASCADE`, /bildirim silinemez/);
    });

    test('ders plani degisince: randevulu girisli ogrenciye ve ogretmene; girissiz ogrenciye, taslak derse ve ayni degisime tekrar yok', async () => {
      const uOgr = await kul('Ogr');
      const { rows: [o1] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, kullanici_id) VALUES ('Giris','Li','2000-01-01', $1) RETURNING id`, [uOgr]);
      const { rows: [o2] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Giris','Siz','2014-01-01') RETURNING id`);
      const rv = await randevuOlustur(db, o1.id, 'grup');
      await db.query(`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ('${rv.oturumId}', '${o2.id}', 'onaylandi', now() + interval '1 day')`);
      const { rows: [ogr] } = await db.query(`SELECT p.kullanici_id FROM ders.ders_oturumu d JOIN kisi.ogretmen_profili p ON p.id = d.ogretmen_id WHERE d.id = '${rv.oturumId}'`);
      assert.equal(await say(uOgr) + await say(ogr.kullanici_id), 0);
      await db.query(`UPDATE ders.ders_oturumu SET plan_degisti_at = '2031-02-01 10:00+00' WHERE id = '${rv.oturumId}'`);
      assert.equal(await say(uOgr), 1);
      assert.equal(await say(ogr.kullanici_id), 1);
      const { rows: [m] } = await db.query(`SELECT olay, hedef_yol, kanal FROM bildirim.bildirim WHERE alici_id = '${uOgr}'`);
      assert.deepEqual([m.olay, m.hedef_yol, m.kanal], ['ders.plan_degisti', '/randevularim', 'uygulama']);
      // ayni degere tekrar yazmak (tetikleyici calismaz) ve ayni anahtarla yeniden tetikleme yeni bildirim uretmez
      await db.query(`UPDATE ders.ders_oturumu SET plan_degisti_at = '2031-02-01 10:00+00' WHERE id = '${rv.oturumId}'`);
      assert.equal(await say(uOgr), 1);
      // yeni degisim yeni bildirimdir
      await db.query(`UPDATE ders.ders_oturumu SET plan_degisti_at = '2031-02-02 10:00+00' WHERE id = '${rv.oturumId}'`);
      assert.equal(await say(uOgr), 2);
      // plan disi guncelleme bildirim uretmez
      await db.query(`UPDATE ders.ders_oturumu SET min_kontenjan = 1 WHERE id = '${rv.oturumId}'`);
      assert.equal(await say(uOgr), 2);
    });

    test('RLS: kullanici yalniz kendi bildirimini okur ve yalniz kendi satirinin okundu_at alanini yazar; aktorsuz hicbir sey gorunmez', async () => {
      const k1 = await kul('R1'); const k2 = await kul('R2');
      await db.query(`CREATE ROLE bildirim_test_app NOLOGIN`);
      await db.query(`GRANT USAGE ON SCHEMA bildirim, ders TO bildirim_test_app`);
      await db.query(`GRANT SELECT ON bildirim.bildirim TO bildirim_test_app`);
      await db.query(`GRANT UPDATE (okundu_at) ON bildirim.bildirim TO bildirim_test_app`);
      await db.query(`GRANT EXECUTE ON FUNCTION ders.rls_aktor() TO bildirim_test_app`);
      await b(k1, 'rls.olay', 'K1'); await b(k2, 'rls.olay', 'K2');
      const aktor = async (id, fn) => {
        await db.query(`SET ROLE bildirim_test_app`);
        await db.query(`SELECT set_config('app.aktor_id', $1, false)`, [id ?? '']);
        try { return await fn(); } finally { await db.query(`RESET ROLE`); await db.query(`SELECT set_config('app.aktor_id', '', false)`); }
      };
      assert.deepEqual(await aktor(k1, async () => (await db.query(`SELECT baslik FROM bildirim.bildirim`)).rows.map((r) => r.baslik)), ['K1']);
      assert.deepEqual(await aktor(null, async () => (await db.query(`SELECT 1 FROM bildirim.bildirim`)).rows), []);
      // baska kullanicinin satirini guncelleme: 0 satir etkilenir
      const r = await aktor(k1, () => db.query(`UPDATE bildirim.bildirim SET okundu_at = now() WHERE alici_id = '${k2}'`));
      assert.equal(r.affectedRows, 0);
      const r2 = await aktor(k1, () => db.query(`UPDATE bildirim.bildirim SET okundu_at = now() WHERE alici_id = '${k1}'`));
      assert.equal(r2.affectedRows, 1);
      // uygulama rolu dogrudan bildirim ekleyemez (INSERT yetkisi yok) ve okundu_at disinda kolon guncelleyemez
      await assert.rejects(() => aktor(k1, () => db.query(`INSERT INTO bildirim.bildirim (alici_id, olay, baslik, metin, tekrar_anahtari) VALUES ('${k1}', 'a.b', 'B', 'M', 't')`)), /permission denied/);
      await assert.rejects(() => aktor(k1, () => db.query(`UPDATE bildirim.bildirim SET baslik = 'x' WHERE alici_id = '${k1}'`)), /permission denied/);
    });

    test('down: tetikleyici, islevler ve sema kalkar; plan degisimi hata vermez', async () => {
      const d = new PGlite({ extensions: { btree_gist } });
      const ad = adaptor(d);
      await yukari(ad, mig);
      await asagi(ad, mig, { hedef: '0025' });
      assert.equal((await d.query(`SELECT 1 FROM pg_namespace WHERE nspname = 'bildirim'`)).rows.length, 0);
      assert.equal((await d.query(`SELECT 1 FROM pg_trigger WHERE tgname = 'ders_oturumu_z_bildirim'`)).rows.length, 0);
      await d.close();
    });
  });

  describe('0027 zamanli isler (Faz 3 dilim 2)', () => {
    let db; let kodN = 0;
    before(async () => { db = new PGlite({ extensions: { btree_gist } }); await yukari(adaptor(db), mig); });
    after(async () => { await db.close(); });
    const kul = async (ad) => (await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, $1, 'Z') RETURNING id`, [ad])).rows[0].id;
    const ogrGirisli = async () => { const u = await kul('Og'); const { rows: [p] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, kullanici_id) VALUES ('Z','Og','2000-01-01',$1) RETURNING id`, [u]); return { u, id: p.id }; };
    const sayi = async (alici, olay) => Number((await db.query(`SELECT count(*) AS n FROM bildirim.bildirim WHERE alici_id = $1 AND ($2::text IS NULL OR olay = $2)`, [alici, olay ?? null])).rows[0].n);
    const ogretmenKul = async (oturumId) => (await db.query(`SELECT p.kullanici_id AS k FROM ders.ders_oturumu d JOIN kisi.ogretmen_profili p ON p.id = d.ogretmen_id WHERE d.id = $1`, [oturumId])).rows[0].k;
    /** Randevulu ders; baslangic simdiye gore dakika. */
    async function ders(ogrId, dakika, olusmaOnceDakika = 3 * 1440) {
      const rv = await randevuOlustur(db, ogrId, 'grup');
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + make_interval(mins => $2), bitis_at = now() + make_interval(mins => $2 + 60), rezervasyon_kapanis_at = now() WHERE id = $1`, [rv.oturumId, dakika]);
      await db.query(`UPDATE ders.randevu SET olusma_at = now() - make_interval(mins => $2) WHERE id = $1`, [rv.randevuId, olusmaOnceDakika]);
      return rv;
    }
    const hat = async () => Number((await db.query(`SELECT bildirim.ders_hatirlatmalari_uret() AS n`)).rows[0].n);

    test('sistem aktoru: pasif, planlama rolu, giris bilgisi yok', async () => {
      const { rows: [k] } = await db.query(`SELECT durum, parola_hash, eposta, telefon FROM kimlik.kullanici WHERE id = '00000000-0000-4000-8000-0000000000f1'`);
      assert.deepEqual([k.durum, k.parola_hash, k.eposta, k.telefon], ['pasif', null, null, null]);
      const { rows } = await db.query(`SELECT rol_kod FROM kimlik.kullanici_rol WHERE kullanici_id = '00000000-0000-4000-8000-0000000000f1'`);
      assert.deepEqual(rows.map((r) => r.rol_kod), ['planlama']);
    });

    test('hatirlatma: 24 sa penceresi, tekrar yok, bayat yok, gec alinan randevuya yok, saat degisirse yeni, taslak ve bos ders yok', async () => {
      const og = await ogrGirisli();
      const rv = await ders(og.id, 23 * 60 + 30);   // 24 sa penceresinde
      const ogretmen = await ogretmenKul(rv.oturumId);
      assert.equal(await hat(), 2);                  // ogrenci + ogretmen
      assert.equal(await sayi(og.u, 'ders.hatirlatma'), 1);
      assert.equal(await sayi(ogretmen, 'ders.hatirlatma'), 1);
      assert.equal(await hat(), 0);                  // tekrar calisma: yeni bildirim yok
      // saat degisti -> yeni anahtar -> yeni hatirlatma (yeni saat yine 24 sa icinde)
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + interval '22 hours', bitis_at = now() + interval '23 hours' WHERE id = $1`, [rv.oturumId]);
      assert.equal(await hat(), 2);
      // bayat: 24 sa penceresi kapandi (30 dk kala), 1 sa hatirlatmasi gider; "24 saat" gitmez
      const og2 = await ogrGirisli();
      const rv2 = await ders(og2.id, 30);
      assert.equal(await hat(), 2);
      const { rows: m } = await db.query(`SELECT tekrar_anahtari FROM bildirim.bildirim WHERE alici_id = $1`, [og2.u]);
      assert.match(m[0].tekrar_anahtari, /:1:/);
      // randevu esikten SONRA alindi: 24 sa hatirlatmasi yok
      const og3 = await ogrGirisli();
      await ders(og3.id, 23 * 60, 60);
      await hat();
      assert.equal(await sayi(og3.u), 0);
      // girissiz ogrenci, taslak ders, 3 gun sonraki ders: bildirim uretmez
      const { rows: [gs] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Z','Siz','2014-01-01') RETURNING id`);
      await ders(gs.id, 23 * 60);
      const og4 = await ogrGirisli(); const rv4 = await ders(og4.id, 23 * 60);
      await db.query(`UPDATE ders.ders_oturumu SET durum = 'taslak', yayinlanma_at = NULL WHERE id = $1`, [rv4.oturumId]).catch(() => {});
      const og5 = await ogrGirisli(); await ders(og5.id, 3 * 1440);
      await hat();
      assert.equal(await sayi(og5.u), 0);
    });

    test('hatirlatma ayari: ozel saat listesi okunur; bozuk ayar varsayilana duser', async () => {
      await db.query(`UPDATE sistem.ayar SET deger = '[48]' WHERE anahtar = 'hatirlatma.saat'`);
      const og = await ogrGirisli(); await ders(og.id, 47 * 60);
      assert.ok(await hat() >= 1);
      assert.equal(await sayi(og.u, 'ders.hatirlatma'), 1);
      await db.query(`UPDATE sistem.ayar SET deger = '["x", -1]' WHERE anahtar = 'hatirlatma.saat'`);
      const og2 = await ogrGirisli(); await ders(og2.id, 23 * 60);
      await hat();
      assert.equal(await sayi(og2.u, 'ders.hatirlatma'), 1);
      await db.query(`UPDATE sistem.ayar SET deger = '[24, 1]' WHERE anahtar = 'hatirlatma.saat'`);
    });

    test('hak bitis uyarisi: 7 gun ve 1 gun pencereleri, tekrar yok, bakiyesiz/girissiz yok', async () => {
      const og = await ogrGirisli();
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ('P27', '27', 'bireysel', 5, 90, 1000) RETURNING id`);
      const paket = async (ogrId, bitisSaat, adet = 5) => {
        const { rows: [p] } = await db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES ($1, $2, 5, 1000, now() - interval '1 hour', now() + make_interval(hours => $3)) RETURNING id`, [ogrId, t.id, bitisSaat]);
        if (adet > 0) await db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES ($1, 'verildi', $2, $3)`, [p.id, adet, `z27:${++kodN}`]);
        return p.id;
      };
      const uyar = async () => Number((await db.query(`SELECT bildirim.hak_bitis_uyarilari_uret() AS n`)).rows[0].n);
      await paket(og.id, 6 * 24);                       // 7 gun penceresi
      assert.equal(await uyar(), 1);
      assert.equal(await uyar(), 0);
      const { rows: [m] } = await db.query(`SELECT baslik, metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = $1 AND olay = 'hak.bitiyor'`, [og.u]);
      assert.match(m.metin, /^5 ders hakkınız /);
      assert.equal(m.hedef_yol, '/haklarim');
      const og2 = await ogrGirisli();
      await paket(og2.id, 12);                          // 1 gun penceresi (7 gun penceresi kapandi: bayat yok)
      assert.equal(await uyar(), 1);
      const { rows: [k] } = await db.query(`SELECT tekrar_anahtari FROM bildirim.bildirim WHERE alici_id = $1`, [og2.u]);
      assert.match(k.tekrar_anahtari, /:1$/);
      const og3 = await ogrGirisli(); await paket(og3.id, 12, 0);            // bakiye yok
      const { rows: [gs] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Z','Siz2','2014-01-01') RETURNING id`);
      await paket(gs.id, 12);                                                // girissiz
      const og4 = await ogrGirisli(); await paket(og4.id, 30 * 24);          // uzak
      assert.equal(await uyar(), 0);
    });

    test('iptal bildirimleri: akademi/ogretmen/min katilimci nedeniyle ogrenciye, ogrencinin kendi iptali bildirim uretmez; min iptali personele de gider (sistem aktoru haric)', async () => {
      const og = await ogrGirisli(); const rv = await ders(og.id, 3 * 1440);
      const ogretmen = await ogretmenKul(rv.oturumId);
      const staff = await kul('Plan'); await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ($1, 'planlama')`, [staff]);
      const pasifStaff = await kul('PasifPlan'); await db.query(`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = $1`, [pasifStaff]); await db.query(`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES ($1, 'planlama')`, [pasifStaff]);
      await db.query(`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'min_katilimci', iptal_gerekce = 'Asgari katilimci yok' WHERE id = $1`, [rv.oturumId]);
      await rv.iptal('min_katilimci');
      assert.equal(await sayi(og.u, 'ders.iptal'), 1);
      assert.equal(await sayi(ogretmen, 'ders.iptal'), 1);
      assert.equal(await sayi(staff, 'ders.otomatik_iptal'), 1);
      assert.equal(await sayi(pasifStaff), 0);
      assert.equal(await sayi('00000000-0000-4000-8000-0000000000f1'), 0);
      // ogrencinin kendi iptali
      const og2 = await ogrGirisli(); const rv2 = await ders(og2.id, 3 * 1440);
      await rv2.iptal('ogrenci');
      assert.equal(await sayi(og2.u), 0);
      // ogretmenin kendi dersini iptali: ogretmene bildirim yok
      const og3 = await ogrGirisli(); const rv3 = await ders(og3.id, 3 * 1440);
      await db.query(`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'ogretmen', iptal_gerekce = 'Yapamadim' WHERE id = $1`, [rv3.oturumId]);
      assert.equal(await sayi(await ogretmenKul(rv3.oturumId)), 0);
      // yonetim iptali: ogretmene gider, personele gitmez
      const og4 = await ogrGirisli(); const rv4 = await ders(og4.id, 3 * 1440);
      await db.query(`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'yonetim', iptal_gerekce = 'Plan' WHERE id = $1`, [rv4.oturumId]);
      assert.equal(await sayi(await ogretmenKul(rv4.oturumId), 'ders.iptal'), 1);
      assert.equal(await sayi(staff, 'ders.otomatik_iptal'), 1);
    });
  });

  describe('0028 veli bildirim (Faz 3 dilim 4)', () => {
    let db;
    before(async () => { db = new PGlite({ extensions: { btree_gist } }); await yukari(adaptor(db), mig); });
    after(async () => { await db.close(); });
    const kul = async (ad, durum = 'aktif') => (await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, $1, 'V', $2) RETURNING id`, [ad, durum])).rows[0].id;
    const veli = async (durum = 'aktif') => { const u = await kul('Veli', durum); const { rows: [v] } = await db.query(`INSERT INTO kisi.veli (kullanici_id) VALUES ($1) RETURNING id`, [u]); return { u, id: v.id }; };
    const bagla = (v, ogr, ek = '') => db.query(`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES ($1, $2)`, [v.id, ogr]).then(() => ek && db.query(ek, [v.id, ogr]));
    const cocuk = async (dogum, ad, girisli = false) => {
      const u = girisli ? await kul(ad) : null;
      const { rows: [p] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, kullanici_id) VALUES ($1, 'Soyad', $2, $3) RETURNING id`, [ad, dogum, u]);
      return { id: p.id, u };
    };
    const sayi = async (alici, olay) => Number((await db.query(`SELECT count(*) AS n FROM bildirim.bildirim WHERE alici_id = $1 AND ($2::text IS NULL OR olay = $2)`, [alici, olay ?? null])).rows[0].n);
    const tek = async (alici, olay) => (await db.query(`SELECT baslik, metin, hedef_yol, tekrar_anahtari FROM bildirim.bildirim WHERE alici_id = $1 AND olay = $2`, [alici, olay])).rows[0];
    async function ders(ogrId, dakika) {
      const rv = await randevuOlustur(db, ogrId, 'grup');
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + make_interval(mins => $2), bitis_at = now() + make_interval(mins => $2 + 60), rezervasyon_kapanis_at = now() WHERE id = $1`, [rv.oturumId, dakika]);
      await db.query(`UPDATE ders.randevu SET olusma_at = now() - interval '3 days' WHERE id = $1`, [rv.randevuId]);
      return rv;
    }
    const hat = async () => Number((await db.query(`SELECT bildirim.ders_hatirlatmalari_uret() AS n`)).rows[0].n);

    test('hesabi olmayan 13 yas alti ogrencinin velisi hatirlatma alir (cocugun adiyla, soyadsiz, veli ekranina baglantili); tekrar calisma yeni bildirim uretmez', async () => {
      const v = await veli(); const c = await cocuk('2016-05-01', 'Deniz'); await bagla(v, c.id);
      await ders(c.id, 23 * 60);
      await hat();
      const m = await tek(v.u, 'ders.hatirlatma');
      assert.match(m.metin, /^Deniz: /);
      assert.ok(!m.metin.includes('Soyad'));
      assert.equal(m.hedef_yol, '/cocuk-program');
      const once = await sayi(v.u);
      await hat();
      assert.equal(await sayi(v.u), once);
    });

    test('girisli 13-17 ogrencide ogrenci ve veli ayri bildirim alir; plan degisince ikisine de gider', async () => {
      const v = await veli(); const c = await cocuk('2010-01-01', 'Mert', true); await bagla(v, c.id);
      const rv = await ders(c.id, 23 * 60);
      await hat();
      assert.equal(await sayi(c.u, 'ders.hatirlatma'), 1);
      assert.equal((await tek(c.u, 'ders.hatirlatma')).hedef_yol, '/randevularim');
      assert.equal(await sayi(v.u, 'ders.hatirlatma'), 1);
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + interval '22 hours', bitis_at = now() + interval '23 hours', plan_degisti_at = now() WHERE id = $1`, [rv.oturumId]);
      assert.equal(await sayi(c.u, 'ders.plan_degisti'), 1);
      assert.equal(await sayi(v.u, 'ders.plan_degisti'), 1);
      assert.equal((await tek(v.u, 'ders.plan_degisti')).hedef_yol, '/cocuk-program');
    });

    test('alici disi: 18 yas ustu, biten baglanti, silinmis ve pasif veli bildirim almaz', async () => {
      const yetiskin = await cocuk('2000-01-01', 'Yetiskin', true); const v1 = await veli(); await bagla(v1, yetiskin.id);
      const biten = await cocuk('2015-01-01', 'Biten'); const v2 = await veli(); await bagla(v2, biten.id);
      await db.query(`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = $1`, [v2.id]);
      const sil = await cocuk('2015-01-01', 'Silinen'); const v3 = await veli(); await bagla(v3, sil.id);
      await db.query(`UPDATE kisi.veli SET silindi_at = now() WHERE id = $1`, [v3.id]);
      const pasif = await cocuk('2015-01-01', 'Pasif'); const v4 = await veli('pasif'); await bagla(v4, pasif.id);
      for (const o of [yetiskin, biten, sil, pasif]) await ders(o.id, 23 * 60);
      await hat();
      for (const v of [v1, v2, v3, v4]) assert.equal(await sayi(v.u), 0);
      assert.equal(await sayi(yetiskin.u), 1);   // yetiskinin kendisine gider
    });

    // Rapor 18 bulgu 5: veli yas siniri her yerde Turkiye gunudur. Kiritimati (UTC+14) ve GMT+12 (UTC-12) oturumlarinda current_date gunun her saatinde
    // en az birinde Turkiye gununden farklidir; sonuc yine degismemeli.
    test('18. dogum gunu siniri Turkiye gunune gore: oturum saat dilimi sonucu degistirmez (rls_veli_baglisi ve bildirim alicilari)', async () => {
      const gun = async (ek) => (await db.query(`SELECT (((timezone('Europe/Istanbul', now()))::date + $1::int) - interval '18 years')::date::text AS g`, [ek])).rows[0].g;
      const bugun18 = await cocuk(await gun(0), 'Onsekiz'); const yarin18 = await cocuk(await gun(1), 'Onyedi');
      const v = await veli(); await bagla(v, bugun18.id); await bagla(v, yarin18.id);
      let farkli = 0;
      try {
        for (const dilim of ['Pacific/Kiritimati', 'Etc/GMT+12', 'UTC']) {
          await db.query(`SELECT set_config('TimeZone', $1, false), set_config('app.aktor_id', $2, false)`, [dilim, v.u]);
          const { rows: [r] } = await db.query(`SELECT ders.rls_veli_baglisi($1) AS onsekiz, ders.rls_veli_baglisi($2) AS onyedi, current_date <> (timezone('Europe/Istanbul', now()))::date AS farkli,
            (SELECT count(*)::int FROM bildirim.ogrenci_alicilari($1) WHERE veli) AS alici18, (SELECT count(*)::int FROM bildirim.ogrenci_alicilari($2) WHERE veli) AS alici17`, [bugun18.id, yarin18.id]);
          if (r.farkli) farkli++;
          assert.deepEqual([r.onsekiz, r.onyedi, r.alici18, r.alici17], [false, true, 0, 1], dilim);
        }
        assert.ok(farkli >= 1, 'en az bir dilimde oturum gunu Turkiye gununden farkli olmali');
      } finally { await db.query(`SELECT set_config('TimeZone', 'UTC', false), set_config('app.aktor_id', '', false)`); }
    });

    test('ayni veli ayni dersteki iki cocuk icin iki ayri bildirim alir; veli kendi cocugundan baskasinin dersini almaz', async () => {
      const v = await veli(); const a = await cocuk('2015-01-01', 'Ada'); const b = await cocuk('2013-01-01', 'Bora'); await bagla(v, a.id); await bagla(v, b.id);
      const baskasi = await cocuk('2015-01-01', 'Baska'); const vb = await veli(); await bagla(vb, baskasi.id);
      const rv = await randevuOlustur(db, a.id, 'grup');
      await db.query(`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES ($1, $2, 'onaylandi', now() + interval '1 day')`, [rv.oturumId, b.id]);
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + interval '23 hours', bitis_at = now() + interval '24 hours', rezervasyon_kapanis_at = now() WHERE id = $1`, [rv.oturumId]);
      await db.query(`UPDATE ders.randevu SET olusma_at = now() - interval '3 days' WHERE oturum_id = $1`, [rv.oturumId]);
      await hat();
      assert.equal(await sayi(v.u, 'ders.hatirlatma'), 2);
      assert.equal(await sayi(vb.u), 0);
    });

    test('iptal: ogrenci olmayan cocugun velisine gider; ogrencinin kendi iptali bildirim uretmez; yardimci islev uygulama rolune kapali', async () => {
      const v = await veli(); const c = await cocuk('2016-05-01', 'Elif'); await bagla(v, c.id);
      const rv = await ders(c.id, 3 * 1440);
      await db.query(`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'akademi', iptal_gerekce = 'Plan' WHERE id = $1`, [rv.oturumId]);
      await rv.iptal('akademi');
      const m = await tek(v.u, 'ders.iptal');
      assert.match(m.metin, /^Elif: /);
      assert.equal(m.hedef_yol, '/cocuk-program');
      const c2 = await cocuk('2016-05-01', 'Efe'); const v2 = await veli(); await bagla(v2, c2.id);
      const rv2 = await ders(c2.id, 3 * 1440);
      await rv2.iptal('ogrenci');
      assert.equal(await sayi(v2.u), 0);
      const { rows } = await db.query(`SELECT has_function_privilege('public', 'bildirim.ogrenci_alicilari(uuid)', 'EXECUTE') AS p`);
      assert.equal(rows[0].p, false);
    });
  });

  describe('0029 sure sonu (karar 40)', () => {
    let db;
    before(async () => { db = new PGlite({ extensions: { btree_gist } }); await yukari(adaptor(db), mig); });
    after(async () => { await db.close(); });
    let n29 = 0;
    const ogr = async (dogum = '2000-01-01') => {
      const { rows: [u] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'S', 'S', 'aktif') RETURNING id`);
      const { rows: [p] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, kullanici_id) VALUES ('Sena', 'Soyad', $1, $2) RETURNING id`, [dogum, u.id]);
      return { id: p.id, u: u.id };
    };
    const paket = async (ogrId, bitisSaat, adet) => {
      const { rows: [t] } = await db.query(`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES ($1, 'S', 'bireysel', 5, 30, 1000) RETURNING id`, [`P29_${++n29}`]);
      const { rows: [p] } = await db.query(`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES ($1, $2, 5, 1000, now() - interval '40 days', now() + make_interval(hours => $3)) RETURNING id`, [ogrId, t.id, bitisSaat]);
      if (adet > 0) await db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES ($1, 'verildi', $2, $3)`, [p.id, adet, `z29:${n29}`]);
      return p.id;
    };
    const isle = async () => Number((await db.query(`SELECT paket.sure_sonu_isle() AS n`)).rows[0].n);
    const bakiye = async (id) => Number((await db.query(`SELECT bakiye FROM paket.hak_bakiye WHERE ogrenci_paketi_id = $1`, [id])).rows[0].bakiye);

    test('suresi gecmis paketin kalan hakki tek satirla duser, paket suresi_doldu olur, ogrenciye bildirim gider; tekrar calisma bir sey yapmaz', async () => {
      const o = await ogr();
      const gecmis = await paket(o.id, -2, 3);
      const gelecek = await paket(o.id, 48, 4);
      assert.equal(await isle(), 1);
      assert.equal(await bakiye(gecmis), 0);
      assert.equal(await bakiye(gelecek), 4);
      const { rows: s } = await db.query(`SELECT tur, adet, olusturan_id, neden FROM paket.hak_defteri WHERE ogrenci_paketi_id = $1 AND tur = 'sure_sonu'`, [gecmis]);
      assert.deepEqual(s.map((r) => [r.adet, r.olusturan_id]), [[-3, '00000000-0000-4000-8000-0000000000f1']]);
      assert.equal((await db.query(`SELECT durum FROM paket.ogrenci_paketi WHERE id = $1`, [gecmis])).rows[0].durum, 'suresi_doldu');
      const { rows: [b] } = await db.query(`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = $1 AND olay = 'hak.suresi_doldu'`, [o.u]);
      assert.match(b.metin, /^Kullanılmayan 3 ders hakkınızın süresi /);
      assert.equal(b.hedef_yol, '/haklarim');
      assert.equal(await isle(), 0);
    });

    test('suresi dolmus pakete sonradan donen hak bir sonraki turda yine duser; bakiyesi sifir paket atlanir', async () => {
      const o = await ogr();
      const p = await paket(o.id, -1, 2);
      const bos = await paket(o.id, -1, 0);
      assert.equal(await isle(), 1);
      await db.query(`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, idem_anahtari) VALUES ($1, 'duzeltme', 1, 'test donus', 'z29don')`, [p]);
      assert.equal(await isle(), 1);
      assert.equal(await bakiye(p), 0);
      assert.equal(Number((await db.query(`SELECT count(*) AS n FROM paket.hak_defteri WHERE ogrenci_paketi_id = $1 AND tur = 'sure_sonu'`, [p])).rows[0].n), 2);
      assert.equal(Number((await db.query(`SELECT count(*) AS n FROM paket.hak_defteri WHERE ogrenci_paketi_id = $1`, [bos])).rows[0].n), 0);
    });

    test('18 yas alti ogrencinin aktif velisi de bildirim alir; islev PUBLIC\'e kapali', async () => {
      const o = await ogr('2014-01-01');
      const { rows: [vu] } = await db.query(`INSERT INTO kimlik.kullanici (telefon, ad, soyad, durum) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'V', 'V', 'aktif') RETURNING id`);
      const { rows: [v] } = await db.query(`INSERT INTO kisi.veli (kullanici_id) VALUES ($1) RETURNING id`, [vu.id]);
      await db.query(`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES ($1, $2)`, [v.id, o.id]);
      await paket(o.id, -3, 1);
      assert.equal(await isle(), 1);
      const { rows: [b] } = await db.query(`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = $1 AND olay = 'hak.suresi_doldu'`, [vu.id]);
      assert.match(b.metin, /^Sena: kullanılmayan 1 ders hakkının/);
      assert.equal(b.hedef_yol, '/cocuk-odemeler');
      const { rows } = await db.query(`SELECT has_function_privilege('public', 'paket.sure_sonu_isle()', 'EXECUTE') AS p`);
      assert.equal(rows[0].p, false);
    });
  });

  describe('0031 acilis eksikleri', () => {
    let db;
    before(async () => { db = new PGlite({ extensions: { btree_gist } }); await yukari(adaptor(db), mig); });
    after(async () => { await db.close(); });
    const kisi = async (parola = 'x') => (await db.query(`INSERT INTO kimlik.kullanici (telefon, eposta, parola_hash, ad, soyad, durum)
      VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, gen_random_uuid() || '@ornek.test', $1, 'A', 'B', 'aktif') RETURNING id`, [parola])).rows[0].id;

    test('banka bilgisi tek ve bos satir; uc alan birlikte dolu ya da bos; yalniz TR IBAN bicimi', async () => {
      assert.deepEqual((await db.query(`SELECT hesap_sahibi, banka_adi, iban, surum FROM paket.banka_bilgisi`)).rows, [{ hesap_sahibi: null, banka_adi: null, iban: null, surum: 1 }]);
      await hataVerir(db, `INSERT INTO paket.banka_bilgisi (id) VALUES (2)`, /banka_bilgisi_id_check/);
      await hataVerir(db, `UPDATE paket.banka_bilgisi SET hesap_sahibi = 'Test Akademi'`, /banka_bilgisi_butun/);
      await hataVerir(db, `UPDATE paket.banka_bilgisi SET hesap_sahibi = 'Test Akademi', banka_adi = 'Banka', iban = 'DE89370400440532013000'`, /iban_check/);
      await db.query(`UPDATE paket.banka_bilgisi SET hesap_sahibi = 'Test Akademi', banka_adi = 'Banka', iban = 'TR330006100519786457841326'`);
    });

    test('iletisim degisince an yazilir (parolasi olan hesap), sifre degisince ve baglanti uretilince hesap sahibine bildirim', async () => {
      const u = await kisi(); const davetli = await kisi(null).catch(() => null);
      const an = async (id) => (await db.query(`SELECT iletisim_degisti_at AS a FROM kimlik.kullanici WHERE id = $1`, [id])).rows[0].a;
      await db.query(`UPDATE kimlik.kullanici SET ad = 'C', eposta = eposta WHERE id = $1`, [u]);
      assert.equal(await an(u), null);
      await db.query(`UPDATE kimlik.kullanici SET eposta = 'yeni-' || eposta WHERE id = $1`, [u]);
      assert.ok(await an(u));
      if (davetli) { await db.query(`UPDATE kimlik.kullanici SET eposta = 'yeni-' || eposta WHERE id = $1`, [davetli]); assert.equal(await an(davetli), null); }
      await db.query(`UPDATE kimlik.kullanici SET parola_hash = 'y' WHERE id = $1`, [u]);
      const y = await kisi();
      await db.query(`INSERT INTO kimlik.parola_baglantisi (kullanici_id, belirtec_ozet, olusturan_id, bitis_at) VALUES ($1, repeat('a', 64), $2, now() + interval '1 day')`, [u, y]);
      const { rows } = await db.query(`SELECT olay, hedef_yol FROM bildirim.bildirim WHERE alici_id = $1 ORDER BY olay`, [u]);
      assert.deepEqual(rows, [{ olay: 'hesap.sifre_baglantisi', hedef_yol: '/sifre' }, { olay: 'hesap.sifre_degisti', hedef_yol: '/sifre' }]);
      await hataVerir(db, `INSERT INTO kimlik.parola_baglantisi (kullanici_id, belirtec_ozet, olusturan_id, bitis_at) VALUES ('${u}', repeat('b', 64), '${u}', now())`, /parola_baglantisi_baskasina/);
    });

    test('yeni izin yalniz Super ve Yonetici; DEFINER islevler PUBLIC\'e kapali; kimliksiz cagri iz yazmaz', async () => {
      const { rows } = await db.query(`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = 'hesap.parola_baglantisi' ORDER BY 1`);
      assert.deepEqual(rows.map((r) => r.rol_kod), ['super_yonetici', 'yonetici']);
      for (const f of ['ders.baglanti_alindi(uuid)', 'bildirim.parola_degisti()', 'bildirim.parola_baglantisi_uretildi()']) {
        assert.equal((await db.query(`SELECT has_function_privilege('public', '${f}', 'EXECUTE') AS p`)).rows[0].p, false, f);
      }
      const { rows: [p] } = await db.query(`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('O', 'O', '2000-01-01') RETURNING id`);
      const r = await randevuOlustur(db, p.id);
      await db.query(`UPDATE ders.ders_oturumu SET baslangic_at = now() + interval '10 minutes', bitis_at = now() + interval '70 minutes', rezervasyon_kapanis_at = now() WHERE id = $1`, [r.oturumId]);
      assert.equal((await db.query(`SELECT ders.baglanti_alindi($1) AS v`, [r.randevuId])).rows[0].v, false);
      assert.equal((await db.query(`SELECT baglanti_alindi_at AS a FROM ders.randevu WHERE id = $1`, [r.randevuId])).rows[0].a, null);
    });
  });

  test('down dosyalari ters sirada uygulanir; sema temizlenir; tekrar up calisir', async () => {
    assert.deepEqual(await asagi(a, mig, { hedef: '0000' }), [...SURUMLER].reverse());
    assert.deepEqual(await sema(db), []);
    const kalan = await db.query(`SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema','public')`);
    assert.deepEqual(kalan.rows, []);
    const d = await durum(a, mig);
    assert.deepEqual(d.uygulanan, []);
    // yeniden up (down'larin temiz oldugunun kaniti)
    assert.deepEqual(await yukari(a, mig), SURUMLER);
  });

  test('--steps ve --to ile kismi geri alma; degistirilmis up dosyasi yakalanir', async () => {
    for (let n = SON_MIGRASYON; n >= 28; n--) assert.deepEqual(await asagi(a, mig, { adim: 1 }), [String(n).padStart(4, '0')]);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0027']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0026']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0025']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0024']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0023']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0022']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0021']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0020']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0019']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0018']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0017']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0016']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0015']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0014']);
    assert.deepEqual(await asagi(a, mig, { adim: 1 }), ['0013']);
    await asagi(a, mig, { adim: 1 });
    assert.equal((await db.query(`SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`)).rows.length, 0, '0012 down uzantiyi kaldirir');
    assert.deepEqual(await asagi(a, mig, { hedef: '0001' }), ['0011', '0010', '0009', '0008', '0007', '0006', '0005', '0004', '0003', '0002']);
    assert.deepEqual((await durum(a, mig)).uygulanan, ['0001']);
    // sha256 kaymasi
    const bozuk = mig.map((m) => (m.surum === '0001' ? { ...m, sha256: 'x' } : m));
    await assert.rejects(() => durum(a, bozuk), /degistirilmis/);
  });
});
