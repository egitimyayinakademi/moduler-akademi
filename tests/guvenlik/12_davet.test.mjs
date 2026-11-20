// Faz 0 son QA: Davet kabul ucu. Senaryolar uygulamadan once yazildi.
// Kabul olcutu (API):
//  D1 Belirtec 256 bit, tablo ve denetimde duz yok, gunlukte yok.
//  D2 Kabul oturum acmaz; normal giris + SMS kodu gerekir.
//  D3 Gecersiz/kullanilmis/dolmus/yenilenmis/pasif/silinmis: bayt bayt ayni 401; neden yalniz denetimde.
//  D4 Paralel kabul tek kazanan; kazananin parolasi gecerli.
//  D5 Kabul ile pasiflestirme ve yenileme yarisi tutarli.
//  D6 Aktif/pasif/kilitli hesaba davet yok: parola sifirlama kapisi degil.
//  D7 IP siniri 20/15 dk; sahte X-Forwarded-For atlatamaz; 429 Retry-After; sinir denetimde tek satir.
//  D8 Parola politikasi yalniz gecerli belirtecte, belirteci harcamaz.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { GEREKCE, Kosum12, WEB } from './12_yardimci.mjs';
import { sha256, uyu } from './yardimci.mjs';

const k = new Kosum12();
let sup;
const PAROLA = () => `Qa-${randomBytes(12).toString('hex')}`;
before(async () => { await k.baslat(); await k.superleriBitir(); sup = await k.superHazir(); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => {
  await k.sinirlariSifirla();
  if ((await k.dogrula(sup)).durum !== 204) throw new Error('super dogrulanamadi');
});

const davetDenetimi = (id) => k.m`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${id} AND eylem LIKE '%davet%' ORDER BY id`;

test('D1 belirtec: 256 bit base64url, benzersiz; tabloda yalniz SHA-256; denetimde ve gunlukte yok', { timeout: 60000 }, async () => {
  const d = await k.davetliEkle(sup);
  assert.match(d.belirtec, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(d.belirtec, 'base64url').length, 32);
  const [s] = await k.m`SELECT * FROM kimlik.personel_davet WHERE kullanici_id = ${d.id}`;
  assert.equal(s.belirtec_ozet, sha256(d.belirtec));
  assert.ok(!JSON.stringify(s).includes(d.belirtec));
  const bitis = new Date(s.bitis_at).getTime() - new Date(s.olusma_at).getTime();
  assert.ok(Math.abs(bitis - 7 * 24 * 3600 * 1000) < 5000, 'sure 7 gun');
  const yenile = await k.y(sup, `/personel/${d.id}/davet`, 'POST', { gerekce: GEREKCE });
  assert.equal(yenile.durum, 200);
  assert.notEqual(yenile.veri.davetBelirteci, d.belirtec);
  assert.equal(yenile.baslik.get('cache-control'), 'no-store');
  const parola = PAROLA();
  assert.equal((await k.kabul(yenile.veri.davetBelirteci, parola)).durum, 204);
  const denetim = JSON.stringify(await k.nesneDenetimi(d.id));
  const gunluk = k.gunluk();
  for (const gizli of [d.belirtec, yenile.veri.davetBelirteci, parola, sha256(d.belirtec)]) {
    assert.ok(!denetim.includes(gizli), 'denetimde gizli deger');
    assert.ok(!gunluk.includes(gizli), 'gunlukte gizli deger');
  }
  // Ozet belirtec yerine gonderilemez; eposta, telefon, ad denetime yazilmaz.
  assert.ok(!denetim.includes(d.eposta) && !denetim.includes(d.telefon));
  assert.equal((await k.kabul(sha256(d.belirtec), PAROLA())).durum, 401);
});

test('D2 kabul: 204, cerez ve belirtec yok, oturum acilmaz; parola + kod ile giris calisir', async () => {
  const d = await k.davetliEkle(sup);
  const parola = PAROLA();
  const r = await k.kabul(d.belirtec, parola);
  assert.equal(r.durum, 204);
  assert.equal(r.cerezler.length, 0);
  assert.equal(r.metin, '');
  assert.equal((await k.m`SELECT count(*)::int n FROM kimlik.oturum WHERE kullanici_id = ${d.id}`)[0].n, 0);
  assert.equal((await k.hesap(d.id)).durum, 'aktif');
  const s = await k.girisYap({ id: d.id, eposta: d.eposta, parola });
  assert.equal((await k.y(s, '/oturum/ben')).veri.kullanici.id, d.id);
  assert.deepEqual((await davetDenetimi(d.id)).map((x) => x.eylem), ['personel.davet_kabul']);
});

test('D3 gecersiz durumlarin hepsi bayt bayt ayni 401; neden yalniz denetimde; parola politikasi sizmaz', { timeout: 60000 }, async () => {
  const bilinmeyen = await k.kabul(randomBytes(32).toString('base64url'), PAROLA());
  assert.equal(bilinmeyen.durum, 401);
  assert.equal(bilinmeyen.veri.kod, 'DAVET_GECERSIZ');

  const kullanilan = await k.davetliEkle(sup);
  assert.equal((await k.kabul(kullanilan.belirtec, PAROLA())).durum, 204);
  const dolan = await k.davetliEkle(sup);
  await k.m`UPDATE kimlik.personel_davet SET bitis_at = now() - interval '1 second' WHERE kullanici_id = ${dolan.id}`;
  const yenilenen = await k.davetliEkle(sup);
  const yeni = await k.y(sup, `/personel/${yenilenen.id}/davet`, 'POST', { gerekce: GEREKCE });
  const pasif = await k.davetliEkle(sup);
  assert.equal((await k.y(sup, `/personel/${pasif.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })).durum, 200);
  const silinen = await k.davetliEkle(sup);
  await k.m`UPDATE kimlik.kullanici SET silindi_at = now() WHERE id = ${silinen.id}`;

  const durumlar = { kullanilan, dolan, yenilenen, pasif, silinen };
  for (const [ad, d] of Object.entries(durumlar)) {
    for (const parola of [PAROLA(), 'kisa']) {
      const r = await k.kabul(d.belirtec, parola);
      assert.equal(r.durum, 401, ad);
      assert.equal(r.metin, bilinmeyen.metin, `${ad}: yanit ayni olmali`);
      assert.equal(r.cerezler.length, 0);
    }
  }
  const neden = async (d) => (await davetDenetimi(d.id)).filter((x) => x.eylem === 'oturum.davet_basarisiz').map((x) => x.sonra.neden);
  assert.ok((await neden(kullanilan)).every((n) => n === 'kullanilmis'));
  assert.ok((await neden(dolan)).every((n) => n === 'suresi_dolmus'));
  assert.ok((await neden(yenilenen)).every((n) => n === 'suresi_dolmus'), 'yenilenen eski belirtec');
  assert.ok((await neden(pasif)).every((n) => n === 'suresi_dolmus' || n === 'hesap_durumu'));
  assert.ok((await neden(silinen)).every((n) => n === 'hesap_durumu'));
  // Yeni belirtec calisir.
  assert.equal((await k.kabul(yeni.veri.davetBelirteci, PAROLA())).durum, 204);
  // Sema disi: uzun belirtec, eksik alan, ek alan 400.
  for (const g of [{ belirtec: 'a'.repeat(129), parola: PAROLA() }, { belirtec: 'a' }, { parola: 'x' }, { belirtec: 'a', parola: 'b', eposta: 'x' }, { belirtec: 1, parola: 2 }, { belirtec: '', parola: '' }]) {
    assert.equal((await k.cag('/oturum/davet-kabul', { yontem: 'POST', govde: g, baslik: WEB })).durum, 400);
  }
  // X-Istemci zorunlu.
  const nb = await k.cag('/oturum/davet-kabul', { yontem: 'POST', govde: { belirtec: 'a', parola: 'b' } });
  assert.equal(nb.durum, 403);
  assert.equal(nb.veri.kod, 'ISTEMCI_BASLIGI_GEREKLI');
});

test('D4 paralel 8 kabul: tek 204; yalniz kazananin parolasi calisir; tek denetim', { timeout: 60000 }, async () => {
  const d = await k.davetliEkle(sup);
  const parolalar = Array.from({ length: 8 }, PAROLA);
  const sonuc = await Promise.all(parolalar.map((p) => k.kabul(d.belirtec, p)));
  const kazanan = sonuc.flatMap((r, i) => (r.durum === 204 ? [i] : []));
  assert.equal(kazanan.length, 1);
  assert.ok(sonuc.every((r) => r.durum === 204 || r.durum === 401));
  assert.equal((await davetDenetimi(d.id)).filter((x) => x.eylem === 'personel.davet_kabul').length, 1);
  const kaybeden = parolalar[(kazanan[0] + 1) % 8];
  assert.equal((await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: d.eposta, parola: kaybeden } })).durum, 401);
  assert.equal((await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: d.eposta, parola: parolalar[kazanan[0]] } })).durum, 200);
});

test('D5a kabul ve pasiflestirme yarisi: 6 turda durum ve parola tutarli', { timeout: 120000 }, async () => {
  for (let i = 0; i < 6; i++) {
    const d = await k.davetliEkle(sup);
    const pPromise = k.y(sup, `/personel/${d.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
    if (i % 2) await uyu(20 * i);
    const [p, a] = await Promise.all([pPromise, k.kabul(d.belirtec, PAROLA())]);
    const h = await k.hesap(d.id);
    assert.equal(p.durum, 200);
    assert.equal(h.durum, 'pasif', `tur ${i}`);
    // Kabul basariliysa parola yazilmistir, degilse yazilmamistir; ara durum yok.
    assert.equal(h.parola_hash !== null, a.durum === 204, `tur ${i} kabul ${a.durum}`);
    const [{ n }] = await k.m`SELECT count(*)::int n FROM kimlik.personel_davet WHERE kullanici_id = ${d.id} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
    assert.equal(n, 0, 'acik davet kalmamali');
  }
});

test('D5b kabul ve yenileme yarisi: eski belirtec kazanirsa yenileme reddedilir; yenileme kazanirsa kabul reddedilir', { timeout: 120000 }, async () => {
  for (let i = 0; i < 6; i++) {
    const d = await k.davetliEkle(sup);
    const [a, y] = await Promise.all([k.kabul(d.belirtec, PAROLA()), k.y(sup, `/personel/${d.id}/davet`, 'POST', { gerekce: GEREKCE })]);
    const h = await k.hesap(d.id);
    assert.notEqual(a.durum === 204, y.durum === 200, `tur ${i}: kabul ${a.durum} yenile ${y.durum}`);
    assert.equal(h.durum, a.durum === 204 ? 'aktif' : 'davet_bekliyor');
    if (y.durum === 200) assert.equal((await k.kabul(y.veri.davetBelirteci, PAROLA())).durum, 204);
  }
});

test('D5c pasif + aktif sonrasi eski belirtec olu; hesap davet bekler; yeni davet calisir', async () => {
  const d = await k.davetliEkle(sup);
  await k.y(sup, `/personel/${d.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  const ak = await k.y(sup, `/personel/${d.id}/aktiflestir`, 'POST', { gerekce: GEREKCE });
  assert.equal(ak.veri.personel.durum, 'davet_bekliyor');
  assert.equal((await k.kabul(d.belirtec, PAROLA())).durum, 401);
  const y = await k.y(sup, `/personel/${d.id}/davet`, 'POST', { gerekce: GEREKCE });
  assert.equal(y.durum, 200);
  assert.equal((await k.kabul(y.veri.davetBelirteci, PAROLA())).durum, 204);
});

test('D6 parola sifirlama kapisi degil: aktif, pasif, kilitli, davet kabul etmis hesaba yeni davet 400; parola degismez', { timeout: 60000 }, async () => {
  const hesaplar = [
    await k.kullaniciEkle({ roller: ['finans'] }),
    await k.kullaniciEkle({ roller: ['finans'], durum: 'pasif' }),
    await k.kullaniciEkle({ roller: ['finans'], durum: 'kilitli' }),
    sup === null ? null : await k.kullaniciEkle({ roller: ['super_yonetici'] }),
  ];
  for (const h of hesaplar) {
    const once = (await k.hesap(h.id)).parola_hash;
    const r = await k.y(sup, `/personel/${h.id}/davet`, 'POST', { gerekce: GEREKCE });
    assert.equal(r.durum, 400);
    assert.equal(r.veri.parametreler.kural, 'DAVET_DURUMU_UYGUN_DEGIL');
    assert.ok(!r.metin.includes('davetBelirteci'));
    assert.equal((await k.hesap(h.id)).parola_hash, once);
    assert.equal((await k.m`SELECT count(*)::int n FROM kimlik.personel_davet WHERE kullanici_id = ${h.id}`)[0].n, 0);
  }
  const kabul = await k.davetliEkle(sup);
  await k.kabul(kabul.belirtec, PAROLA());
  assert.equal((await k.y(sup, `/personel/${kabul.id}/davet`, 'POST', { gerekce: GEREKCE })).durum, 400);
  // Super kendi hesabina davet alamaz (aktif).
  assert.equal((await k.y(sup, `/personel/${sup.id}/davet`, 'POST', { gerekce: GEREKCE })).durum, 400);
  // Parolali pasif hesap aktif'e doner, davet beklemeye donmez.
  const pp = await k.kullaniciEkle({ roller: ['finans'], durum: 'pasif' });
  assert.equal((await k.y(sup, `/personel/${pp.id}/aktiflestir`, 'POST', { gerekce: GEREKCE })).veri.personel.durum, 'aktif');
});

test('D7 hiz siniri: 21. istek 429 Retry-After; sahte XFF atlatamaz; gecerli belirtec de sinira takilir; denetim tek satir', { timeout: 60000 }, async () => {
  const d = await k.davetliEkle(sup);
  await k.sinirlariSifirla();
  for (let i = 0; i < 20; i++) {
    const r = await k.kabul(randomBytes(32).toString('base64url'), PAROLA(), { ...WEB, 'x-forwarded-for': `10.0.0.${i}` });
    assert.equal(r.durum, 401, `istek ${i}`);
  }
  const once = (await k.m`SELECT count(*)::int n FROM sistem.denetim_kaydi WHERE eylem='oturum.sinir_asildi' AND sonra->>'kapsam' = 'davet_ip'`)[0].n;
  const r = await k.kabul(d.belirtec, PAROLA());
  assert.equal(r.durum, 429);
  assert.equal(r.veri.kod, 'COK_FAZLA_DENEME');
  assert.ok(Number(r.baslik.get('retry-after')) > 0);
  assert.equal((await k.kabul(d.belirtec, PAROLA(), { ...WEB, 'x-forwarded-for': '10.9.9.9' })).durum, 429);
  const sonra = (await k.m`SELECT count(*)::int n FROM sistem.denetim_kaydi WHERE eylem='oturum.sinir_asildi' AND sonra->>'kapsam' = 'davet_ip'`)[0].n;
  assert.equal(sonra - once, 1);
  assert.equal((await k.hesap(d.id)).parola_hash, null);
  await k.sinirlariSifirla();
  assert.equal((await k.kabul(d.belirtec, PAROLA())).durum, 204);
});

test('D8 parola politikasi: gecerli belirtecte 400 ve belirtec harcanmaz; sinirlar', { timeout: 120000 }, async () => {
  const yerel = `ayse.yilmaz${randomBytes(3).toString('hex')}`;
  const eposta = `${yerel}@guvenlik.test`;
  const d = await k.davetliEkle(sup, { eposta });
  const reddedilen = [
    ['123456789', 'PAROLA_COK_KISA'],
    ['\u{1F600}'.repeat(9), 'PAROLA_COK_KISA'],
    [`x${eposta}y`, 'PAROLA_EPOSTA_ICERIYOR'],
    [`x${eposta.toUpperCase()}y`, 'PAROLA_EPOSTA_ICERIYOR'],
    [`${yerel}2026`, 'PAROLA_EPOSTA_ICERIYOR'],
    [`${yerel.toUpperCase()}2026`, 'PAROLA_EPOSTA_ICERIYOR'],
    [`${yerel.normalize('NFKC').replace(/[a-z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 97 + 0xff41))}1`, 'PAROLA_EPOSTA_ICERIYOR'], // tam genislik
  ];
  for (const [p, kural] of reddedilen) {
    const r = await k.kabul(d.belirtec, p);
    assert.equal(r.durum, 400, kural);
    assert.equal(r.veri.parametreler.kural, kural);
    assert.ok(!r.metin.includes(p));
  }
  assert.equal((await k.hesap(d.id)).parola_hash, null);
  await k.sinirlariSifirla();
  const uzun = 'Az9!Qw7k'.repeat(128); // 1024 (B-48: en az 5 cesit karakter)
  assert.equal(uzun.length, 1024);
  assert.equal((await k.kabul(d.belirtec, uzun + 'x')).durum, 400, '1025');
  assert.equal((await k.kabul(d.belirtec, uzun)).durum, 204);
  assert.equal((await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola: uzun } })).durum, 200, '1024 karakterle giris');
  assert.ok(!k.gunluk().includes(uzun));
});

test('D8b tam 10 karakter gecer; bosluk korunur, giris ayni parola ile calisir', async () => {
  const d = await k.davetliEkle(sup);
  const p = ' aB3$xY9! ';
  assert.equal(p.length, 10);
  assert.equal((await k.kabul(d.belirtec, p)).durum, 204);
  assert.equal((await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: d.eposta, parola: p } })).durum, 200);
});

test('B-48 (P6-3): yaygin ve tek karakterli parolalar politikadan gecmez', { timeout: 60000 }, async () => {
  const gecenler = [];
  for (const p of ['1234567890', 'aaaaaaaaaa', 'qwertyuiop', '          ']) {
    await k.sinirlariSifirla();
    if ((await k.dogrula(sup)).durum !== 204) throw new Error('dogrulama');
    const d = await k.davetliEkle(sup);
    if ((await k.kabul(d.belirtec, p)).durum === 204) gecenler.push(p.trim() ? p.length : 'bosluk');
  }
  assert.equal(gecenler.length, 0, `${gecenler.length} zayif parola kabul edildi`);
});
