// Faz 0 son QA: izin matrisi (kaynak: karar 04/10-16 ve PLAN 3 metni, kod degil) ve denetim ayrintisi.
// Kabul olcutu:
//  WEB: webMenusu, gercek oturum izinleriyle karar tablosundaki kalemleri gosterir; Personel yalniz Super, Ayarlar ayri kalem.
//  MOBIL: alt sekmeler ve Menu; Menu ayni webMenusu suzgecinden gecer; sekme izinleri oturum izinlerinin alt kumesi.
//  API: menude gorunmeyen ucu sunucu da reddeder. Gerekce yalniz ayrinti ucunda, liste ve aramada yok.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appBaglan } from '../pg/yardimci.mjs';
import { GEREKCE, Kosum12 } from './12_yardimci.mjs';
import { KOK } from './yardimci.mjs';
import { mobilSekmeleri, webMenusu } from '../../apps/web/src/app/navigasyon.ts';

const k = new Kosum12();
before(async () => { await k.baslat(); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); });

const ROLLER = ['super_yonetici', 'yonetici', 'finans', 'planlama', 'destek'];
const S = 'super_yonetici'; const Y = 'yonetici'; const F = 'finans'; const P = 'planlama'; const D = 'destek';

// Dogrudan kullanici kararlarindan elle yazildi.
const KARAR = {
  'denetim.oku': [S, Y], // 04/10
  'veli.baglanti': [S, Y, D], // 04/11
  'personel.goruntule': [S], 'personel.duzenle': [S], 'personel.tam': [S], // 04/12
  'ogretmen.goruntule': [S, Y, P, D], // 04/16
  'veli.goruntule': [S, Y, D, F], // 04/16
  'rapor.ders.goruntule': [S, Y, P], // 04/16
  'rapor.finans.goruntule': [S, Y, F], // 04/16
};

test('I1 rol_izin: karar anahtarlari birebir; personel disi rol bu izinleri almaz', async () => {
  const anahtarlar = Object.keys(KARAR);
  const satir = await k.m`SELECT rol_kod, izin_kod FROM kimlik.rol_izin WHERE izin_kod = ANY(${anahtarlar})`;
  for (const izin of anahtarlar) {
    const roller = satir.filter((r) => r.izin_kod === izin).map((r) => r.rol_kod).sort();
    assert.deepEqual(roller, [...KARAR[izin]].sort(), izin);
  }
});

test('I2 rol_izin: PLAN 3 tablosundan (metinden) turetilen seviyelerle birebir', async () => {
  const plan = readFileSync(path.join(KOK, 'PLAN.md'), 'utf8');
  const ALAN = {
    'Öğrenciler': 'ogrenci', 'Takvim ve planlama': 'takvim', 'Randevular': 'randevu', 'Paketler ve ücretler': 'paket', 'Finans ve dekont onayı': 'finans',
    'İade onayı': 'iade', 'Hak düzeltme': 'hak_duzeltme', 'Bildirimler': 'bildirim', 'Destek talepleri': 'destek', 'Ayarlar': 'ayar', 'Personel ve yetkiler': 'personel',
  };
  const SEVIYE = { yok: [], 'görüntüle': ['goruntule'], 'düzenle': ['goruntule', 'duzenle'], tam: ['goruntule', 'duzenle', 'tam'] };
  const beklenen = new Map(ROLLER.map((r) => [r, new Set()]));
  let bulunan = 0;
  for (const satir of plan.split(/\r?\n/)) {
    const hucre = satir.split('|').map((x) => x.trim());
    const alan = ALAN[hucre[1]];
    if (!alan || hucre.length < 8) continue;
    bulunan += 1;
    ROLLER.forEach((rol, i) => { for (const s of SEVIYE[hucre[2 + i]]) beklenen.get(rol).add(`${alan}.${s}`); });
  }
  assert.equal(bulunan, Object.keys(ALAN).length);
  const alanlar = Object.values(ALAN);
  const satirlar = await k.m`SELECT rol_kod, izin_kod FROM kimlik.rol_izin WHERE rol_kod = ANY(${ROLLER})`;
  for (const rol of ROLLER) {
    const db = new Set(satirlar.filter((r) => r.rol_kod === rol && alanlar.includes(r.izin_kod.split('.')[0]) && /\.(goruntule|duzenle|tam)$/.test(r.izin_kod)).map((r) => r.izin_kod));
    assert.deepEqual([...db].sort(), [...beklenen.get(rol)].sort(), rol);
  }
});

const MENU = {
  personel: [S], ayarlar: [S, Y], denetim: [S, Y], ogretmenler: [S, Y, P, D], veliler: [S, Y, D, F], raporlar: [S, Y, F, P],
};

test('I3 gercek oturum: WEB menu kalemleri ve sunucu izni tutarli; MOBIL sekmeler izin alt kumesi; Yonetici Personel gormez', { timeout: 90000 }, async () => {
  for (const rol of ROLLER) {
    const s = await k.personel([rol]);
    const ben = await k.y(s, '/oturum/ben');
    const kullanici = ben.veri.kullanici;
    assert.equal(kullanici.hesapTuru, 'yonetici');
    const web = webMenusu(kullanici).flatMap((g) => g.ogeler.map((o) => o.id));
    for (const [oge, izinli] of Object.entries(MENU)) assert.equal(web.includes(oge), izinli.includes(rol), `${rol} ${oge} web`);
    for (const oge of webMenusu(kullanici).flatMap((g) => g.ogeler)) {
      if (oge.izin === null) continue;
      const liste = typeof oge.izin === 'string' ? [oge.izin] : oge.izin;
      assert.ok(liste.some((i) => kullanici.izinler.includes(i)), `${rol} ${oge.id}`);
    }
    for (const oge of mobilSekmeleri(kullanici)) {
      if (oge.izin !== null) assert.ok(kullanici.izinler.includes(oge.izin), `${rol} ${oge.id} mobil`);
    }
    // Sunucu ayni karari verir.
    assert.equal((await k.y(s, '/personel')).durum, MENU.personel.includes(rol) ? 200 : 403, `${rol} /personel`);
    assert.equal((await k.y(s, '/ayarlar')).durum, MENU.ayarlar.includes(rol) ? 200 : 403, `${rol} /ayarlar`);
    assert.equal((await k.y(s, '/denetim')).durum, MENU.denetim.includes(rol) ? 200 : 403, `${rol} /denetim`);
  }
  for (const rol of ['ogretmen', 'ogrenci', 'veli']) {
    const s = await k.personel([rol]);
    const { kullanici } = (await k.y(s, '/oturum/ben')).veri;
    const web = webMenusu(kullanici).flatMap((g) => g.ogeler.map((o) => o.id));
    for (const yasak of ['personel', 'ayarlar', 'denetim', 'veliler', 'ogretmenler', 'raporlar']) assert.ok(!web.includes(yasak), `${rol} ${yasak}`);
    for (const uc of ['/personel', '/ayarlar', '/denetim', '/denetim/1']) assert.equal((await k.y(s, uc)).durum, 403, `${rol} ${uc}`);
  }
});

async function personelOlayi(gerekce) {
  const sup = await k.superHazir();
  const h = await k.kullaniciEkle({ roller: ['finans'] });
  assert.equal((await k.y(sup, `/personel/${h.id}/pasiflestir`, 'POST', { gerekce })).durum, 200);
  const [d] = await k.m`SELECT id::text AS id FROM sistem.denetim_kaydi WHERE nesne_id = ${h.id} AND eylem='personel.pasiflestirildi'`;
  return { sup, h, id: d.id };
}

test('A1 ayrinti: gerekce yalniz ayrintida; alanlar izin listesi; liste ve aramada yok', async () => {
  const gerekce = `QA-iz-${Date.now()} ali@ornek.test`;
  const { sup, h, id } = await personelOlayi(gerekce);
  const ay = await k.y(sup, `/denetim/${id}`);
  assert.equal(ay.durum, 200);
  assert.deepEqual(Object.keys(ay.veri.kayit).sort(), ['aktorAd', 'eylem', 'gerekce', 'id', 'nesneId', 'nesneTur', 'ozet', 'zaman']);
  assert.equal(ay.veri.kayit.gerekce, gerekce);
  assert.equal(ay.veri.kayit.nesneId, h.id);
  assert.equal(ay.baslik.get('cache-control'), 'no-store');
  assert.ok(!k.gunluk().includes(gerekce), 'gerekce gunlukte olmamali');
  const liste = await k.y(sup, `/denetim?nesne=kullanici&eylem=personel.pasiflestirildi&limit=100`);
  assert.equal(liste.durum, 200);
  assert.ok(liste.metin.includes(h.id));
  assert.ok(!liste.metin.includes(gerekce), 'liste gerekce vermemeli');
  for (const a of liste.veri.kayitlar) assert.ok(!('gerekce' in a) && !('ip' in a) && !('cihaz' in a));
  for (const q of ['gerekce=QA', 'q=QA', 'ara=QA', `eylem=${encodeURIComponent(gerekce)}`]) {
    const r = await k.y(sup, `/denetim?${q}`);
    if (r.durum === 200) assert.ok(!r.metin.includes(gerekce), q);
    else assert.equal(r.durum, 400, q);
  }
  // Gerekce once/sonra icine kopyalanmaz.
  const [ham] = await k.m`SELECT once, sonra FROM sistem.denetim_kaydi WHERE id = ${id}`;
  assert.ok(!JSON.stringify(ham).includes('ali@ornek.test'));
});

test('A2 id kurcalama: bicimsiz, tasan, sifir 404; SQL yok; 500 yok', async () => {
  const { sup, id } = await personelOlayi(GEREKCE);
  const taban = await k.y(sup, '/denetim/9223372036854775807');
  assert.equal(taban.durum, 404);
  for (const yol of ['0', '-1', '1e3', '1.0', '0x10', '%2B1', '01', '9223372036854775808', '99999999999999999999', "1'%20OR%20'1'='1", '1;DROP', '%00', 'null', `${id}%20`, `${id}%00`, `%20${id}`, '１']) {
    const r = await k.y(sup, `/denetim/${yol}`);
    assert.equal(r.durum, 404, `${yol}: ${r.durum}`);
    assert.equal(r.metin, taban.metin, yol);
  }
});

test('A3 izin: Yonetici ayrinti okur; Finans, Planlama, Destek 403; anonim 401; yeniden dogrulama gerekmez ama iz birakmaz', async () => {
  const { id } = await personelOlayi(GEREKCE);
  const y = await k.personel(['yonetici']);
  const say = async () => (await k.m`SELECT count(*)::int n FROM sistem.denetim_kaydi WHERE aktor_id = ${y.id}`)[0].n;
  const once = await say();
  assert.equal((await k.y(y, `/denetim/${id}`)).veri.kayit.gerekce, GEREKCE);
  assert.equal(await say(), once, 'okuma denetlenmiyor: rapordaki risk');
  for (const rol of ['finans', 'planlama', 'destek']) assert.equal((await k.y(await k.personel([rol]), `/denetim/${id}`)).durum, 403, rol);
  assert.equal((await k.y(null, `/denetim/${id}`)).durum, 401);
});

test('A4 ip, cihaz, ham once/sonra, e-posta, belirtec ozeti ayrintida yok; oturum olayinda epostaOzet sizmaz', async () => {
  const sup = await k.superHazir();
  const eposta = `qa-yok-${Date.now()}@guvenlik.test`;
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola: 'yanlis-parola-qa' } });
  const [d] = await k.m`SELECT id::text AS id, sonra FROM sistem.denetim_kaydi WHERE eylem='oturum.giris_basarisiz' AND sonra ? 'epostaOzet' ORDER BY id DESC LIMIT 1`;
  const r = await k.y(sup, `/denetim/${d.id}`);
  assert.equal(r.durum, 200);
  assert.ok(!r.metin.includes(d.sonra.epostaOzet));
  assert.ok(!r.metin.includes('127.0.0.1'));
  assert.equal(r.veri.kayit.ozet, 'neden=bilinmeyen_eposta');
  // Davet yenileme satirinda ozet null kalir, belirtec yok.
  const dv = await k.davetliEkle(sup);
  await k.y(sup, `/personel/${dv.id}/davet`, 'POST', { gerekce: GEREKCE });
  const [y] = await k.m`SELECT id::text AS id FROM sistem.denetim_kaydi WHERE nesne_id=${dv.id} AND eylem='personel.davet_yenilendi'`;
  const yr = await k.y(sup, `/denetim/${y.id}`);
  assert.equal(yr.veri.kayit.ozet, null);
  assert.ok(!yr.metin.includes(dv.belirtec));
});

test('BULGU: PLAN 3 Denetim satiri goruntule: Yonetici personel olaylarini ve gerekcesini okuyor (karar 04/10-13 geregi, bilgi)', async () => {
  const { id, h } = await personelOlayi('Personel isten cikis nedeni');
  const y = await k.personel(['yonetici']);
  assert.equal((await k.y(y, '/personel')).durum, 403);
  const r = await k.y(y, `/denetim/${id}`);
  assert.equal(r.durum, 200);
  assert.equal(r.veri.kayit.nesneId, h.id);
  // Karara uygun; Yonetici Personel ekranini goremese de kim hakkinda islem yapildigini ve gerekcesini gorur.
  assert.equal(r.veri.kayit.gerekce, 'Personel isten cikis nedeni');
});

test('G1 uygulama rolu: personel_davet silemez, ozeti ve kullaniciyi degistiremez; rol_izin ve kullanici_rol silme yetkisi sinirli', async () => {
  const sup = await k.superHazir();
  const d = await k.davetliEkle(sup);
  const app = appBaglan();
  try {
    await assert.rejects(app`DELETE FROM kimlik.personel_davet WHERE kullanici_id = ${d.id}`, /permission denied/);
    await assert.rejects(app`UPDATE kimlik.personel_davet SET belirtec_ozet = repeat('a', 64) WHERE kullanici_id = ${d.id}`, /permission denied/);
    await assert.rejects(app`UPDATE kimlik.personel_davet SET kullanici_id = ${sup.id} WHERE kullanici_id = ${d.id}`, /permission denied/);
    await assert.rejects(app`TRUNCATE kimlik.personel_davet`, /permission denied/);
    await assert.rejects(app`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES ('finans', 'personel.tam')`, /permission denied/);
    await assert.rejects(app`UPDATE kimlik.rol_izin SET rol_kod = 'finans'`, /permission denied/);
    await assert.rejects(app`DELETE FROM sistem.denetim_kaydi`, /permission denied/);
    await assert.rejects(app`UPDATE sistem.denetim_kaydi SET gerekce = 'x'`, /permission denied/);
  } finally {
    await app.end({ timeout: 5 });
  }
});
