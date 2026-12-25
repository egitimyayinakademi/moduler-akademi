// Sahte e2e ile gercek sozlesme karsilastirmasi; test kalitesi (yonetim-pg 401 kok nedeni); urun: menu ve denetim filtresi.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { IPTAL, Kosum11, VARSAYILAN, WEB } from './11_yardimci.mjs';
import { KOK, ORTAK_PAROLA, sha256, TSX_LOADER } from './yardimci.mjs';

await import(TSX_LOADER); // web katalog dosyalari uzantisiz ice aktarir

const k = new Kosum11();
before(() => k.baslat());
after(async () => { await k.ayarSifirla(); await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); await k.ayarSifirla(); });

const webOku = (...p) => readFileSync(path.join(KOK, 'apps', 'web', ...p), 'utf8');
const sahte = () => webOku('e2e', 'yardimci.ts');
const dinamik = (...p) => import(`file:///${path.join(KOK, ...p).replaceAll('\\', '/')}`);

test('sahte ayarlar == gercek GET /ayarlar: anahtar, deger, birim, surum, alan kumesi', async () => {
  const y = await k.personel(['yonetici']);
  const r = await k.cag('/ayarlar', { cerez: y.cerez });
  const kod = sahte();
  const m = [...kod.matchAll(/\{ anahtar: "([^"]+)", deger: ([^,]+(?:, \d+\])?), birim: "([^"]+)", surum: (\d+), guncellemeAt: AYAR_ZAMANI \}/g)];
  assert.equal(m.length, 6, 'sahte tablo cozulemedi');
  const hsahte = Object.fromEntries(m.map((x) => [x[1], { deger: JSON.parse(x[2]), birim: x[3], surum: Number(x[4]) }]));
  for (const a of r.veri.ayarlar) {
    assert.deepEqual(hsahte[a.anahtar], { deger: a.deger, birim: a.birim, surum: a.surum }, a.anahtar);
    assert.deepEqual(Object.keys(a).sort(), ['anahtar', 'birim', 'deger', 'guncellemeAt', 'surum']);
    assert.ok(!Number.isNaN(Date.parse(a.guncellemeAt)));
  }
});

test('web ayar katalogu == sunucu araligi: her anahtarda enAz/enCok gecer, bir disi reddedilir', async () => {
  const { TUM_AYARLAR } = await dinamik('apps', 'web', 'src', 'features', 'ayarlar', 'katalog.ts');
  assert.deepEqual(TUM_AYARLAR.map((t) => t.anahtar).sort(), Object.keys(VARSAYILAN).sort());
  const y = await k.personel(['yonetici']);
  await k.dogrula(y);
  for (const t of TUM_AYARLAR) {
    const liste = !!t.liste;
    const sar = (v) => (liste ? [v] : v);
    const dene = async (v) => {
      await k.ayarSifirla();
      // Kural etkilenmesin: iptal ve kontrol sinirlari denenirken karsi deger genis tutulur.
      if (t.anahtar === IPTAL) await k.m`UPDATE sistem.ayar SET deger = '336' WHERE anahtar = 'min_katilimci.kontrol_saat'`;
      if (t.anahtar === 'min_katilimci.kontrol_saat') await k.m`UPDATE sistem.ayar SET deger = '1' WHERE anahtar = ${IPTAL}`;
      return (await k.put(y, t.anahtar, { deger: sar(v), surum: 1, gerekce: 'QA sinir' })).durum;
    };
    const altGecerli = t.anahtar === 'min_katilimci.kontrol_saat' ? t.enAz + 1 : t.enAz;
    assert.equal(await dene(altGecerli), 200, `${t.anahtar} alt`);
    assert.equal(await dene(t.enCok), 200, `${t.anahtar} ust`);
    assert.equal(await dene(t.enAz - 1), 400, `${t.anahtar} alt-1`);
    assert.equal(await dene(t.enCok + 1), 400, `${t.anahtar} ust+1`);
  }
});

test('sahte oturum, yeniden dogrulama ve 403 govdeleri gercekle ayni', async () => {
  const y = await k.personel(['yonetici']);
  const ben = await k.cag('/oturum/ben', { cerez: y.cerez });
  const sahteSatir = /kullanici: \{ ([^}]*) \}/.exec(sahte())[1];
  const sahteAlan = ['id', 'adSoyad', 'hesapTuru', 'roller', 'izinler'].filter((a) => sahteSatir.includes(a)).sort();
  assert.deepEqual(Object.keys(ben.veri.kullanici).sort(), sahteAlan);
  const p = await k.put(y, IPTAL, { deger: 7, surum: 1, gerekce: 'QA sozlesme' });
  assert.equal(p.durum, 403);
  assert.deepEqual(p.veri, { kod: 'YENIDEN_DOGRULAMA_GEREKLI', parametreler: {} });
  assert.equal((await k.dogrula(y)).durum, 204);
  const c = await k.put(y, IPTAL, { deger: 7, surum: 99, gerekce: 'QA sozlesme' });
  assert.deepEqual(c.veri, { kod: 'CAKISMA', parametreler: { guncelSurum: 1 } });
  const u = await k.put(y, IPTAL, { deger: 24, surum: 1, gerekce: 'QA sozlesme' });
  assert.deepEqual(u.veri.parametreler, { alanlar: ['deger'], anahtar: IPTAL, kural: 'MIN_KONTROL_IPTALDEN_UZUN_OLMALI', minKontrolSaat: 24, ucretsizIptalSaat: 24 });
  assert.match(webOku('src', 'features', 'ayarlar', 'hooks.ts'), /parametreler\.kural === "MIN_KONTROL_IPTALDEN_UZUN_OLMALI"/);
  assert.match(webOku('src', 'features', 'ayarlar', 'hooks.ts'), /parametreler\.minKontrolSaat/);
});

test('sahte denetim satiri == gercek alanlar; ozet bicimi webin cozdugu bicim; web tarih filtresi gercekte gecer', async () => {
  const rol = await k.testRolu('denetim.oku');
  try {
    const o = await k.personel([rol]);
    const y = await k.personel(['yonetici']);
    await k.dogrula(y);
    assert.equal((await k.put(y, 'hatirlatma.saat', { deger: [48, 12], surum: 1, gerekce: 'QA liste' })).durum, 200);
    const r = await k.cag(`/denetim?${new URLSearchParams({ baslangic: '2020-01-01T00:00:00+03:00', limit: '50' })}`, { cerez: o.cerez });
    assert.equal(r.durum, 200);
    const satir = r.veri.kayitlar.find((x) => x.eylem === 'ayar.guncellendi');
    const alan = /const kayit = \(i: number, gun: string\) => \(\{([\s\S]*?)\}\);/.exec(sahte())[1].match(/\b([a-zA-Z]\w*):/g).map((x) => x.slice(0, -1)).sort();
    assert.deepEqual(Object.keys(satir).sort(), alan);
    const { ozetMetni, EYLEMLER, NESNE_TURLERI } = await dinamik('apps', 'web', 'src', 'features', 'denetim', 'katalog.ts');
    assert.equal(ozetMetni(satir), 'Ders hatırlatmaları: 24, 1 → 48, 12 saat');
    assert.equal(satir.ozet, '[24,1] -> [48,12]');
    // Sunucunun kullandigi tum eylem kodlari katalogda.
    const kaynak = ['moduller/kimlik/oturum-servis.ts', 'moduller/ayar/ayar-servis.ts', 'moduller/ogrenci/ice-aktarim-servis.ts'].map((f) => readFileSync(path.join(KOK, 'apps', 'api', 'src', f), 'utf8')).join('\n');
    const kodlar = [...new Set([...kaynak.matchAll(/"((?:oturum|ayar|ice_aktarim)\.[a-z_]+)"/g)].map((m) => m[1]))];
    assert.ok(kodlar.length >= 10);
    assert.deepEqual(kodlar.filter((c) => !EYLEMLER[c]), []);
    for (const n of r.veri.kayitlar.map((x) => x.nesneTur)) if (n) assert.ok(NESNE_TURLERI[n], n);
  } finally { await k.rolSil(rol); }
});

test('B-37: sahte oturum.giris_basarili satiri gercekle hizali: ikisinde de nesneId oturum kimligi (uuid)', async () => {
  const rol = await k.testRolu('denetim.oku');
  try {
    const o = await k.personel([rol]);
    const r = await k.cag('/denetim?eylem=oturum.giris_basarili&limit=1', { cerez: o.cerez });
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    assert.equal(r.veri.kayitlar[0].nesneTur, 'oturum');
    assert.match(r.veri.kayitlar[0].nesneId, UUID, 'gercek satir');
    const m = /nesneId: i % 2 \? "[^"]+" : "([^"]+)"/.exec(sahte());
    assert.ok(m, 'sahte satir cozulemedi');
    assert.match(m[1], UUID, 'sahte satir');
  } finally { await k.rolSil(rol); }
});

test('sunucu hata kodlarinin tamami webde sablonlu', async () => {
  const { HATA_KODLARI } = await dinamik('packages', 'shared', 'src', 'hata.ts');
  const web = webOku('src', 'shared', 'hata.ts');
  const eksik = HATA_KODLARI.filter((c) => !new RegExp(`\\b${c}:`).test(web));
  assert.deepEqual(eksik, []);
});

test('B-38: GOVDE_COK_BUYUK paylasilan dosya hatasi listesinde olmali (karar 08 listeler, sunucu dondurur)', async () => {
  const { ICE_AKTARIM_DOSYA_HATALARI } = await dinamik('packages', 'shared', 'src', 'ice-aktarim.ts');
  assert.ok(ICE_AKTARIM_DOSYA_HATALARI.includes('GOVDE_COK_BUYUK'));
});

// ---- Test kalitesi: yonetim-pg "giris sayaci dolmus olabilir" iddiasi ----
const yonetimPgAkisi = async (u) => {
  const giris = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: u.parola } });
  // yonetim-pg testindeki yardimcinin birebir mantigi: durum denetlenmez.
  const bilet = giris.veri?.girisBileti;
  let kod = '000000';
  if (bilet) { await new Promise((c) => setTimeout(c, 50)); kod = await k.kodOku(u.id); }
  const adim2 = await k.cag('/oturum/kod', { yontem: 'POST', baslik: { 'x-istemci': 'mobil' }, govde: { girisBileti: bilet, kod } });
  const b = adim2.veri?.belirtec;
  const ayarlar = await k.cag('/ayarlar', { baslik: { authorization: `Bearer ${b}` } });
  return { giris: giris.durum, kod: adim2.durum, ayarlar: ayarlar.durum, govde: ayarlar.veri?.kod };
};

test('kok neden kaniti: temiz sayacta varsayilan sinirlarla akis 200; dolu giris_ip ile 429 -> 400 -> Bearer undefined -> 401', async () => {
  const u = await k.kullaniciEkle({ roller: ['yonetici'] });
  const temiz = await yonetimPgAkisi(u);
  assert.deepEqual(temiz, { giris: 200, kod: 200, ayarlar: 200, govde: undefined });
  const v = await k.kullaniciEkle({ roller: ['yonetici'] });
  await k.m`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis)
    VALUES ('giris_ip', ${sha256('127.0.0.1')}, 100, now() + interval '15 minutes')
    ON CONFLICT (kapsam, anahtar_ozet) DO UPDATE SET sayac = 100, pencere_bitis = now() + interval '15 minutes'`;
  const dolu = await yonetimPgAkisi(v);
  assert.deepEqual(dolu, { giris: 429, kod: 400, ayarlar: 401, govde: 'KIMLIK_GEREKLI' });
});

test('varsayilan sinirlarla 12 ardisik basarili giris + yeniden dogrulama sayaci doldurmaz (gercek hata maskelenmiyor)', async () => {
  for (let i = 0; i < 12; i++) {
    const u = await k.kullaniciEkle({ roller: ['yonetici'] });
    const s = await k.girisYap(u);
    assert.equal((await k.dogrula(s)).durum, 204);
  }
  const [r] = await k.m`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = 'giris_ip' AND anahtar_ozet = ${sha256('127.0.0.1')}`;
  assert.ok(!r || r.sayac <= 1, `giris_ip sayaci ${r?.sayac}`);
  const [c] = await k.m`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = 'kod_ip' AND anahtar_ozet = ${sha256('127.0.0.1')}`;
  assert.ok(!c || c.sayac <= 1, `kod_ip sayaci ${c?.sayac}`);
  assert.equal(typeof ORTAK_PAROLA, 'string');
});

test('B-39: yonetim-pg yardimcisi giris ve kod durumlarini dogrulamali (429, 401 olarak gorunuyor)', () => {
  const t = readFileSync(path.join(KOK, 'apps', 'api', 'test', 'yonetim-pg.test.ts'), 'utf8');
  const blok = /const belirtec = async[\s\S]*?\n {6}\};/.exec(t)[0];
  assert.match(blok, /statusCode|toBe\(200\)/);
});

// ---- Urun ----
test('B-36, karar 12: Personel ayri kalem; Super yonetici menusunde yok', async () => {
  const { webMenusu } = await dinamik('apps', 'web', 'src', 'app', 'navigasyon.ts');
  const y = await k.personel(['super_yonetici']);
  const ben = (await k.cag('/oturum/ben', { cerez: y.cerez })).veri.kullanici;
  const basliklar = webMenusu(ben).flatMap((g) => g.ogeler.map((o) => o.baslik));
  assert.ok(basliklar.includes('Ayarlar'));
  assert.ok(basliklar.includes('Personel'), 'yok');
});

test('menu: Ayarlar yalniz ayar.goruntule rollerinde; personel.tam yalniz Super yoneticide (PLAN 3)', async () => {
  const { webMenusu } = await dinamik('apps', 'web', 'src', 'app', 'navigasyon.ts');
  for (const [rol, gorur] of [['super_yonetici', true], ['yonetici', true], ['finans', false], ['planlama', false], ['destek', false]]) {
    const y = await k.personel([rol]);
    const ben = (await k.cag('/oturum/ben', { cerez: y.cerez })).veri.kullanici;
    assert.equal(webMenusu(ben).flatMap((g) => g.ogeler.map((o) => o.id)).includes('ayarlar'), gorur, rol);
    assert.equal(ben.izinler.includes('personel.tam'), rol === 'super_yonetici', `${rol} personel.tam`);
  }
});

test('B-40: elde edilemeyen kullanici kimligi alani web ve mobilde yok, web aktor gondermez; arka uc filtresi kalir', async () => {
  const rol = await k.testRolu('denetim.oku');
  try {
    const o = await k.personel([rol]);
    for (const f of [['web', 'DenetimWeb.tsx'], ['mobile', 'DenetimMobil.tsx'], ['hooks.ts']]) {
      assert.doesNotMatch(webOku('src', 'features', 'denetim', ...f), /Kullanıcı kimliği|aktor(?!Ad)/, f.at(-1));
    }
    const r = await k.cag('/denetim?aktor=11111111-2222-4333-8444-555555555555&limit=5', { cerez: o.cerez });
    assert.equal(r.durum, 200);
    assert.deepEqual(r.veri.kayitlar, []);
  } finally { await k.rolSil(rol); }
});

test('B-41, karar 13: gerekce ayrintida okunur, listede yok (PLAN 3: gerekce zorunlu ve denetim kaydina yazilir; okuyan goremiyor)', async () => {
  const rol = await k.testRolu('denetim.oku');
  try {
    const o = await k.personel([rol]);
    const y = await k.personel(['yonetici']);
    await k.dogrula(y);
    await k.put(y, IPTAL, { deger: 7, surum: 1, gerekce: 'QA gerekce okunur mu' });
    const r = await k.cag('/denetim?eylem=ayar.guncellendi&limit=1', { cerez: o.cerez });
    assert.ok(!r.metin.includes('QA gerekce okunur mu'), 'listede gerekce olmamali');
    const a = await k.cag(`/denetim/${r.veri.kayitlar[0].id}`, { cerez: o.cerez });
    assert.equal(a.durum, 200);
    assert.ok(a.metin.includes('QA gerekce okunur mu'), 'ayrintida gerekce olmali');
  } finally { await k.rolSil(rol); }
});

void WEB;
