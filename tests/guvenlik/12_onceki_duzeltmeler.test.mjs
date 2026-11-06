// Faz 0 son QA: 02a7885'teki B-18, B-20, B-33 duzeltmelerinin bagimsiz dogrulanmasi. Rapor 06'da kapatildi denmisti, QA yeniden bakmamisti.
// Olcut:
//  B-18 1 MiB en kotu girdilerin hicbiri /saglik'i 1 sn'den fazla geciktirmez, istek 2 sn'yi gecmez (rapor 06'daki sinir; onceki olcum 3-12 sn idi).
//  B-20 Kilit suresini asan is surerken ayni anahtar is ikinci kez yapmaz; birden cok uzatma turu; yeniden oynatma ilk yanit.
//  B-33 60 istekten sonra 429; sayac dosya hatasinda da artar; baska kullanici etkilenmez; asiri kayit ve denetim acilmaz.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Kosum11, WEB } from './11_yardimci.mjs';
import { ADRES, uyu } from './yardimci.mjs';

const KILIT_MS = 900;
const k = new Kosum11();
let s;
before(async () => { await k.baslat({ ortam: { QA11_KILIT_MS: String(KILIT_MS) } }); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); s = s ?? await k.personel(['yonetici', 'finans']); });

const BAS = 'ad,soyad,dogum_tarihi,veli_telefon,veli_eposta';
const MB = 1024 * 1024;

async function olc(ham) {
  let enCok = 0; let bitti = false;
  const t0 = performance.now();
  const p = k.csv(s, ham).then((r) => { bitti = true; return r; });
  while (!bitti) {
    const t = performance.now();
    await fetch(`${ADRES}/saglik`);
    enCok = Math.max(enCok, performance.now() - t);
    await uyu(10);
  }
  const r = await p;
  return { durum: r.durum, kural: r.veri?.parametreler?.kural, saglik: Math.round(enCok), toplam: Math.round(performance.now() - t0) };
}

const girdiler = {
  'tek hucre noktali eposta (eski ReDoS)': () => `${BAS}\nA,B,2000-01-01,,a@${'.'.repeat(MB - 200)}@\n`,
  'tek hucre @@@': () => `${BAS}\nA,B,2000-01-01,,${'@'.repeat(MB - 200)}\n`,
  'genis baslik': () => `${Array.from({ length: 100000 }, (_, i) => `x${i}`).join(',').slice(0, MB - 100)}\n1\n`,
  '50 sutun 5000 satir tam dolu': () => {
    const b = `${BAS},${Array.from({ length: 45 }, (_, i) => `e${i}`).join(',')}\n`;
    let g = b; const satir = `A,B,2000-01-01,,a@b.c${',x'.repeat(45)}\n`;
    while (g.length + satir.length < MB - 10) g += satir;
    return g;
  },
  '5000 satir 200 karakter eposta': () => {
    const satir = `Ad,Soyad,2000-01-01,,${'a'.repeat(100)}@${'b.'.repeat(45)}c\n`;
    return `${BAS}\n${satir.repeat(Math.floor((MB - 100) / satir.length))}`.slice(0, MB - 10);
  },
  'yinelenen satir normalize yuku': () => {
    const satir = `${'İ'.repeat(90)},${'ı'.repeat(90)},01.01.2000,+90 555 123 45 67,\n`;
    return `${BAS}\n${satir.repeat(Math.min(4900, Math.floor((MB - 100) / Buffer.byteLength(satir))))}`;
  },
  'tirnak yigini': () => `${BAS}\n"${'""'.repeat(Math.floor((MB - 100) / 2))}"\n`,
  'kapanmamis tirnak': () => `${BAS}\n"${'a'.repeat(MB - 100)}\n`,
  'yalniz CR': () => `${BAS}${'\r'.repeat(MB - 100)}`,
  'yalniz noktali virgul': () => `ad;soyad;dogum_tarihi\n${';'.repeat(MB - 100)}\n`,
  'gorunmez karakter hucre (formul denetimi)': () => `${BAS}\n${'​'.repeat(Math.floor((MB - 100) / 3))}=1,B,2000-01-01,,\n`,
  'telefon hucresi bosluk': () => `${BAS}\nA,B,2000-01-01,+${' '.repeat(MB - 200)}1,\n`,
};

test('B-18 duzeltmesi: 12 en kotu 1 MiB girdi; /saglik < 1000 ms, istek < 2000 ms', { timeout: 300000 }, async (t) => {
  let enKotu = 0;
  for (const [ad, uret] of Object.entries(girdiler)) {
    await k.sinirlariSifirla();
    const ham = uret();
    assert.ok(Buffer.byteLength(ham) <= MB, `${ad} ${Buffer.byteLength(ham)} bayt`);
    const o = await olc(ham);
    t.diagnostic(`${ad}: durum ${o.durum} ${o.kural ?? ''} saglik ${o.saglik} ms toplam ${o.toplam} ms`);
    assert.ok(o.durum === 200 || o.durum === 400, `${ad}: ${o.durum}`);
    assert.ok(o.saglik < 1000, `${ad}: /saglik ${o.saglik} ms`);
    assert.ok(o.toplam < 2000, `${ad}: istek ${o.toplam} ms`);
    enKotu = Math.max(enKotu, o.saglik);
  }
  t.diagnostic(`en kotu /saglik: ${enKotu} ms`);
});

test('B-18 paralel: 8 esz amanli en kotu 1 MiB (tek hesap): /saglik gecikmesi olculur', { timeout: 120000 }, async (t) => {
  await k.sinirlariSifirla();
  const ham = girdiler['5000 satir 200 karakter eposta']();
  let enCok = 0; let bitti = false;
  const hepsi = Promise.all(Array.from({ length: 8 }, () => k.csv(s, ham))).then((r) => { bitti = true; return r; });
  while (!bitti) { const a = performance.now(); await fetch(`${ADRES}/saglik`); enCok = Math.max(enCok, performance.now() - a); await uyu(10); }
  const rr = await hepsi;
  assert.ok(rr.every((r) => r.durum === 200));
  t.diagnostic(`8 paralel: /saglik en cok ${Math.round(enCok)} ms`);
  assert.ok(enCok < 3000, `${Math.round(enCok)} ms`);
});

test('B-18 sinirlari: 51 sutun SUTUN_SINIRI, 5001 satir SATIR_SINIRI, 201 karakterlik hucre HUCRE_GECERSIZ; icerik denetlenmez', async () => {
  const r1 = await k.csv(s, `${BAS},${Array.from({ length: 46 }, (_, i) => `e${i}`).join(',')}\nA\n`);
  assert.equal(r1.veri.parametreler.kural, 'SUTUN_SINIRI');
  const r2 = await k.csv(s, `${BAS}\n${'A,B,2000-01-01,,a@b.c\n'.repeat(5001)}`);
  assert.equal(r2.veri.parametreler.kural, 'SATIR_SINIRI');
  const r3 = await k.csv(s, `${BAS}\nA,B,2000-01-01,,${'a'.repeat(190)}@b.co.tr.xyz.ab\n`);
  assert.deepEqual(r3.veri.satirlar[0].hatalar, ['HUCRE_GECERSIZ']);
});

const anahtar = () => randomBytes(12).toString('hex');
const gonder = (yol, key) => k.cag(yol, { yontem: 'POST', cerez: s.cerez, baslik: { ...WEB, 'idempotency-key': key } });
const sayac = async (a) => (await k.cag('/qa11/sayac')).veri[a] ?? 0;

test('B-20 duzeltmesi: is 4 kilit suresi surer; aralikli 5 tekrar 409; is tek; yeniden oynatma ilk yanit', { timeout: 30000 }, async () => {
  const key = anahtar();
  const once = await sayac('yavas');
  const yol = `/qa11/yavas?ms=${KILIT_MS * 4}`;
  const ilk = gonder(yol, key);
  const tekrarlar = [];
  for (let i = 0; i < 5; i++) {
    await uyu(KILIT_MS * 0.7);
    tekrarlar.push((await gonder(yol, key)).durum);
  }
  const a = await ilk;
  assert.equal(a.durum, 200);
  assert.deepEqual(tekrarlar, [409, 409, 409, 409, 409]);
  assert.equal(await sayac('yavas'), once + 1);
  const t = await gonder(yol, key);
  assert.equal(t.baslik.get('idempotency-replayed'), 'true');
  assert.equal(t.veri.say, a.veri.say);
});

test('B-20 sinir (karar 08 ile uyumlu): surec is ortasinda olurse kilit surede duser; yeniden deneme isi YENIDEN baslatir', { timeout: 40000 }, async (t) => {
  const key = anahtar();
  const yol = '/qa11/yavas?ms=8000';
  const ilk = gonder(yol, key).catch(() => null);
  await uyu(400);
  await k.sunucuKapat();
  await ilk;
  await k.sunucuAc({ ortam: { QA11_KILIT_MS: String(KILIT_MS) } });
  await uyu(KILIT_MS);
  const r = await gonder('/qa11/yavas?ms=8000', key).catch((e) => ({ durum: String(e) }));
  t.diagnostic(`surec olumu sonrasi yeniden deneme: ${r.durum}`);
  assert.equal(r.durum, 200, 'kilit sonsuza kalmamali');
  assert.equal(r.veri.say, 1, 'yeni surecte is bastan yapildi: odeme rotalarinda tekil anahtar sart');
});

test('B-33 duzeltmesi: 60 sonra 429 Retry-After; dosya hatasi da sayilir; kullanici basina; asan istek kayit acmaz', { timeout: 60000 }, async () => {
  const u1 = await k.personel(['destek']);
  const u2 = await k.personel(['destek']);
  const iyi = `${BAS}\nA,B,2000-01-01,,a@b.c\n`;
  const durumlar = [];
  for (let i = 0; i < 60; i++) durumlar.push((await k.csv(u1, i % 2 ? iyi : 'bozuk')).durum);
  assert.ok(durumlar.every((d) => d === 200 || d === 400));
  const kayitOnce = (await k.m`SELECT count(*)::int n FROM sistem.ice_aktarim_kaydi`)[0].n;
  const r = await k.csv(u1, iyi);
  assert.equal(r.durum, 429);
  assert.equal(r.veri.kod, 'COK_ISTEK');
  assert.ok(Number(r.baslik.get('retry-after')) > 0);
  assert.equal((await k.m`SELECT count(*)::int n FROM sistem.ice_aktarim_kaydi`)[0].n, kayitOnce);
  const dn = await k.m`SELECT count(*)::int n FROM sistem.denetim_kaydi WHERE aktor_id=${u1.id} AND eylem='oturum.sinir_asildi' AND sonra->>'kapsam'='on_izleme_kullanici'`;
  assert.equal(dn[0].n, 1);
  assert.equal((await k.csv(u2, iyi)).durum, 200, 'baska kullanici etkilenmez');
  // Sahte IP ve baslik atlatmaz.
  const sahte = await k.cag('/ice-aktarim/ogrenci/on-izleme', { yontem: 'POST', cerez: u1.cerez, ham: iyi, baslik: { ...WEB, 'content-type': 'text/csv', 'x-forwarded-for': '10.1.2.3' } });
  assert.equal(sahte.durum, 429);
});
