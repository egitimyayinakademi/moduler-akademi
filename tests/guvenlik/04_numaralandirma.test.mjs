// Kullanici numaralandirma: durum, govde, baslik ve zamanlama. Gercek server.ts.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum, ORTAK_PAROLA, ortanca, rastgele } from './yardimci.mjs';

const k = new Kosum();
before(() => k.baslat());
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const giris = (eposta, parola) => k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola } });
const izlenen = (r) => ({
  durum: r.durum, metin: r.metin,
  // Tarih, uzunluk ve baglanti disinda baslik kumesi ayni olmali.
  basliklar: [...r.baslik.keys()].filter((b) => !['date', 'content-length', 'keep-alive', 'connection'].includes(b)).sort(),
});

test('tum basarisiz hesap durumlari ayni durum/govde/baslik kumesi; kod uretilmez', async () => {
  const aktif = await k.kullaniciEkle();
  const senaryo = {
    bilinmeyen: { e: `yok-${rastgele()}@guvenlik.test`, p: ORTAK_PAROLA },
    yanlisParola: { e: aktif.eposta, p: 'yanlis-parola' },
    pasifDogru: { e: (await k.kullaniciEkle({ durum: 'pasif' })).eposta, p: ORTAK_PAROLA },
    kilitliDogru: { e: (await k.kullaniciEkle({ durum: 'kilitli' })).eposta, p: ORTAK_PAROLA },
    davetDogru: { e: (await k.kullaniciEkle({ durum: 'davet_bekliyor' })).eposta, p: ORTAK_PAROLA },
    parolasiz: { e: (await k.kullaniciEkle({ parolasiz: true })).eposta, p: ORTAK_PAROLA },
    rolsuz: { e: (await k.kullaniciEkle({ roller: [] })).eposta, p: ORTAK_PAROLA },
    rolSuresiBitti: { e: (await k.kullaniciEkle({ rolBitti: true })).eposta, p: ORTAK_PAROLA },
    silinmis: { e: (await k.kullaniciEkle({ silinmis: true })).eposta, p: ORTAK_PAROLA },
  };
  const [{ once }] = await k.m`SELECT count(*)::int AS once FROM kimlik.dogrulama_kodu`;
  const ref = izlenen(await giris(senaryo.bilinmeyen.e, senaryo.bilinmeyen.p));
  assert.equal(ref.durum, 401);
  assert.equal(JSON.parse(ref.metin).kod, 'GIRIS_BASARISIZ');
  for (const [ad, s] of Object.entries(senaryo)) {
    assert.deepEqual(izlenen(await giris(s.e, s.p)), ref, ad);
  }
  const [{ sonra }] = await k.m`SELECT count(*)::int AS sonra FROM kimlik.dogrulama_kodu`;
  assert.equal(sonra, once);
});

test('zamanlama: bilinen/bilinmeyen e-posta ortancalari farki %15 altinda', async (t) => {
  const bilinen = await k.kullaniciEkle();
  const pasif = await k.kullaniciEkle({ durum: 'pasif' });
  const parolasiz = await k.kullaniciEkle({ parolasiz: true });
  const gruplar = {
    bilinmeyen: () => `yok-${rastgele()}@guvenlik.test`,
    bilinenYanlis: () => bilinen.eposta,
    pasifYanlis: () => pasif.eposta,
    parolasiz: () => parolasiz.eposta,
  };
  const olc = Object.fromEntries(Object.keys(gruplar).map((a) => [a, []]));
  // Isinma: ilk istekler JIT/havuz kurulumu nedeniyle sayilmaz.
  for (const f of Object.values(gruplar)) await giris(f(), 'isinma');
  for (let tur = 0; tur < 30; tur++) {
    if (tur % 8 === 0) await k.sinirlariSifirla();
    for (const [ad, f] of Object.entries(gruplar)) {
      const e = f();
      const b = performance.now();
      const r = await giris(e, 'yanlis-parola');
      olc[ad].push(performance.now() - b);
      assert.equal(r.durum, 401, ad);
    }
  }
  const m = Object.fromEntries(Object.entries(olc).map(([a, d]) => [a, ortanca(d)]));
  t.diagnostic(`ortanca ms: ${Object.entries(m).map(([a, v]) => `${a}=${v.toFixed(1)}`).join(' ')}`);
  const fark = Math.abs(m.bilinmeyen - m.bilinenYanlis) / Math.min(m.bilinmeyen, m.bilinenYanlis);
  t.diagnostic(`bilinen/bilinmeyen fark: %${(fark * 100).toFixed(1)}`);
  assert.ok(fark < 0.15, `fark %${(fark * 100).toFixed(1)}`);
  const fark2 = Math.abs(m.bilinmeyen - m.parolasiz) / Math.min(m.bilinmeyen, m.parolasiz);
  assert.ok(fark2 < 0.15, `parolasiz fark %${(fark2 * 100).toFixed(1)}`);
});
