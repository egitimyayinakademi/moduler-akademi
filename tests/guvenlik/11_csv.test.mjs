// CSV on izleme: izin, formul kacaklari (veli_telefon istisnasi dahil), BOM, tirnak, CRLF, boyut, satir, DoS, KVKK.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum11, TUM_ROLLER, WEB } from './11_yardimci.mjs';
import { rastgele } from './yardimci.mjs';

const k = new Kosum11();
let s;
before(async () => { await k.baslat(); s = await k.personel(['destek']); });
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const BAS = 'ad,soyad,dogum_tarihi,veli_telefon,veli_eposta';
const YETiSKiN = '2000-01-01';
const satirBir = async (csv, icerik) => {
  const r = await k.csv(s, csv, icerik);
  assert.equal(r.durum, 200, `durum ${r.durum} ${r.veri?.parametreler?.kural ?? ''}`);
  return r.veri.satirlar[0];
};
const q = (h) => `"${h.replaceAll('"', '""')}"`;
const adDene = (h) => satirBir(`${BAS}\n${q(h)},Soyad,${YETiSKiN},,\n`);
const telDene = (h) => satirBir(`${BAS}\nAd,Soyad,${YETiSKiN},${q(h)},\n`);
const kayitSay = async (id) => Number((await k.m`SELECT count(*) n FROM sistem.ice_aktarim_kaydi WHERE olusturan_id = ${id}`)[0].n);

test('izin: ogrenci.duzenle Super, Yonetici, Destek; digerleri 403; kimliksiz 401; yeniden dogrulama gerekmez', async () => {
  const csv = `${BAS}\nAd,Soyad,${YETiSKiN},,\n`;
  for (const rol of TUM_ROLLER) {
    const u = await k.personel([rol]);
    const yetkili = ['super_yonetici', 'yonetici', 'destek'].includes(rol);
    const r = await k.csv(u, csv);
    assert.equal(r.durum, yetkili ? 200 : 403, rol);
    if (!yetkili) assert.deepEqual(r.veri, { kod: 'YETKISIZ', parametreler: {} });
    assert.equal(await kayitSay(u.id), yetkili ? 1 : 0, `${rol} kayit`);
  }
  assert.equal((await k.csv(null, csv)).durum, 401);
});

test('formul: = + - @ ve tam genislik esleri; bosluk/kontrol/NBSP/BOM ile gizleme; her sutunda ve fazla sutunda yakalanir', async () => {
  const yukler = ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '＝1', '＋1', '－1', '＠a', ' =1', '\t=1', '\r=1', '\n=1', '\u0001=1', ' =1', '﻿=1', '　=1', ' =1',
    "=cmd|' /C calc'!A0", '=HYPERLINK("http://kotu.example")'];
  for (const y of yukler) {
    assert.ok((await adDene(y)).hatalar.includes('FORMUL_ENJEKSIYONU'), `ad ${JSON.stringify(y)}`);
    const e = await satirBir(`${BAS}\nAd,Soyad,${YETiSKiN},,${q(y)}\n`);
    assert.ok(e.hatalar.includes('FORMUL_ENJEKSIYONU'), `eposta ${JSON.stringify(y)}`);
  }
  assert.ok((await satirBir(`${BAS}\n""=1,Soyad,${YETiSKiN},,\n`)).hatalar.includes('FORMUL_ENJEKSIYONU'), 'bos tirnak onekli');
  const fazlaSutun = await satirBir(`${BAS},not\nAd,Soyad,${YETiSKiN},,,=1\n`);
  assert.ok(fazlaSutun.hatalar.includes('FORMUL_ENJEKSIYONU'));
  const fazlaHucre = await satirBir(`ad,soyad,dogum_tarihi\nAd,Soyad,${YETiSKiN},=1\n`);
  assert.ok(fazlaHucre.hatalar.includes('FORMUL_ENJEKSIYONU') && fazlaHucre.hatalar.includes('SUTUN_SAYISI'));
  assert.ok((await satirBir(`ad,soyad,dogum_tarihi\n=1,Soyad,${YETiSKiN}\n`)).hatalar.includes('FORMUL_ENJEKSIYONU'), 'veli sutunu yok');
});

test('veli_telefon istisnasi: gecerli uluslararasi bicim gecer; icinde harf, formul, ayraç disi her sey yakalanir', async () => {
  for (const iyi of ['+90 555 123 45 67', '+905551234567', '+90 (555) 123 45 67', '05551234567', '5551234567']) {
    assert.equal((await telDene(iyi)).durum, 'gecerli', iyi);
  }
  const kotu = ['+90+cmd', "+9+cmd|' /C calc'!A0", '+1+1', '+90=1', '+90 555;=cmd()', '+SUM(1)', '=+905551234567', '@905551234567', '-905551234567', '＋905551234567',
    '+٩٠٥٥٥١٢٣٤٥٦٧', '+90555\u0000123', '+90,555', '+90/555', '+90*555', '+90^555', '+90&555', '+90%', '+90!A1', '+1:1', '+A1'];
  for (const h of kotu) {
    const r = await telDene(h);
    assert.ok(r.hatalar.includes('FORMUL_ENJEKSIYONU'), `kacak: ${JSON.stringify(h)} -> ${r.hatalar}`);
  }
  // Baska sutunda istisna yok: yalniz veli_telefon.
  assert.ok((await adDene('+905551234567')).hatalar.includes('FORMUL_ENJEKSIYONU'));
  assert.ok((await satirBir(`${BAS}\nAd,Soyad,${YETiSKiN},,+905551234567\n`)).hatalar.includes('FORMUL_ENJEKSIYONU'));
});

test('BULGU B-30: istisna telefonda satir sonu ve egzotik bosluk kabul etmemeli (regex \\s)', async () => {
  for (const h of ['+90 555\n123 45 67', '+90\r555 123 45 67', '+90\t555 123 45 67', '+90 555 123 45 67', '+90　555 123 45 67', '\n+905551234567']) {
    assert.equal((await telDene(h)).durum, 'hatali', JSON.stringify(h));
  }
});

test('BULGU B-31: istisna aritmetik ifade birakmamali: +90-555-123-45-67 tablo programinda hesaplanir', async () => {
  for (const h of ['+90-555-123-45-67', '+90.555.123.45.67']) assert.equal((await telDene(h)).durum, 'hatali', h);
});

test('BULGU B-29: C1 kontrol ve bicim karakteriyle gizlenen formul yakalanmali (karar 08: kontrol karakteri atlanir)', async () => {
  for (const c of ['\u0085', '\u0080', '\u009f', '​', '‎', '‮', '⁠', '­']) {
    const r = await adDene(`${c}=cmd()`);
    assert.ok(r.hatalar.length > 0, `kacak U+${c.codePointAt(0).toString(16)}`);
  }
});

test('BULGU B-29: yalniz gorunmez karakterli ad/soyad zorunlu alan sayilmamali', async () => {
  assert.ok((await adDene('​')).hatalar.length > 0);
});

test('BULGU B-32: ad icinde satir sonu kabul edilmemeli (yeniden disa aktarimda ikinci satir formul olur)', async () => {
  assert.ok((await adDene('Ali\n=cmd()')).hatalar.length > 0);
});

test('BOM ve kodlama: UTF-8 BOM atlanir; cift BOM; UTF-16 ve Windows-1254 dosya hatasi; U+FFFD reddedilir; kayit olusmaz', async () => {
  const bom = await k.csv(s, `﻿${BAS}\nAd,Soyad,${YETiSKiN},,\n`);
  assert.equal(bom.veri.gecerli, 1);
  assert.equal((await k.csv(s, `﻿"ad",soyad,dogum_tarihi\nAd,Soyad,${YETiSKiN}\n`)).veri.gecerli, 1);
  const once = await kayitSay(s.id);
  const utf16 = Buffer.from(`﻿${BAS}\nAd,Soyad,${YETiSKiN},,\n`, 'utf16le');
  assert.equal((await k.csv(s, utf16)).veri.parametreler.kural, 'KODLAMA_GECERSIZ');
  const win = Buffer.concat([Buffer.from(`${BAS}\nAy`), Buffer.from([0xfe]), Buffer.from(`e,Soyad,${YETiSKiN},,\n`)]);
  assert.equal((await k.csv(s, win)).veri.parametreler.kural, 'KODLAMA_GECERSIZ');
  assert.equal((await k.csv(s, `${BAS}\nA�y,Soyad,${YETiSKiN},,\n`)).veri.parametreler.kural, 'KODLAMA_GECERSIZ');
  assert.equal(await kayitSay(s.id), once);
});

test('tirnak, CRLF, CR, ayirici, bicim: RFC 4180 ve satir numaralari', async () => {
  const a = await k.csv(s, `${BAS}\r\n"Ay,şe ""A""",Soyad,${YETiSKiN},,\r\n\r\nB,C,${YETiSKiN},,\rD,E,${YETiSKiN},,`);
  assert.equal(a.durum, 200);
  assert.deepEqual(a.veri.satirlar.map((x) => [x.satir, x.durum]), [[2, 'gecerli'], [4, 'gecerli'], [5, 'gecerli']]);
  assert.equal(a.veri.toplam, 3);
  assert.equal((await k.csv(s, `${BAS}\n"kapanmadi,Soyad,${YETiSKiN},,\n`)).veri.parametreler.kural, 'KAPANMAMIS_TIRNAK');
  assert.equal((await k.csv(s, `ad;soyad;dogum_tarihi\nA;B;${YETiSKiN}\n`)).veri.gecerli, 1);
  assert.equal((await k.csv(s, '')).durum, 400);
  assert.equal((await k.csv(s, '\n\n')).veri.parametreler.kural, 'BOS_DOSYA');
  assert.equal((await k.csv(s, 'ad,soyad\nA,B\n')).veri.parametreler.kural, 'BASLIK_EKSIK');
  assert.equal((await k.csv(s, 'ad,AD,soyad,dogum_tarihi\n')).veri.parametreler.kural, 'BASLIK_YINELENEN');
  assert.equal((await k.csv(s, `Ad,Soyad,Doğum Tarihi,Veli Telefon,Veli E-posta\nA,B,${YETiSKiN},,\n`)).veri.gecerli, 1);
  assert.equal((await k.csv(s, `AD,SOYAD,DOĞUM TARİHİ\nA,B,${YETiSKiN}\n`)).veri.gecerli, 1);
});

test('tarih ve yas: gecersiz gunler, 1900 oncesi, gelecek, 18 yas veli kurali', async () => {
  const d = async (t, ek = ',') => (await satirBir(`${BAS}\nA,B,${t},${ek}\n`)).hatalar;
  for (const t of ['31.02.2010', '2010-02-30', '2011-02-29', '1899-12-31', '2010/01/01', '01-01-2010', '20100101', '１２.０１.２０１０', '2010-1-1', '00.00.0000']) {
    assert.ok((await d(t)).includes('DOGUM_TARIHI_GECERSIZ'), t);
  }
  assert.ok((await d('2100-01-01')).includes('DOGUM_TARIHI_GELECEK'));
  assert.deepEqual(await d('29.02.2012', '05551234567,'), []);
  const genc = new Date().getFullYear() - 10;
  assert.ok((await d(`${genc}-01-01`)).includes('VELI_ILETISIM_ZORUNLU'));
  assert.deepEqual(await d(`${genc}-01-01`, '05551234567,'), []);
  assert.deepEqual(await d(`${genc}-01-01`, ',veli@ornek.test'), []);
  assert.ok((await d(`${genc}-01-01`, '123,')).includes('VELI_TELEFON_GECERSIZ'));
});

test('yinelenen: Turkce buyuk/kucuk ve bosluk normalize; ilki gecerli', async () => {
  const r = await k.csv(s, `${BAS}\nIşıl  Şen,Öz,${YETiSKiN},,\nışıl şen,ÖZ,${YETiSKiN},,\n`);
  assert.deepEqual(r.veri.satirlar.map((x) => x.hatalar), [[], ['YINELENEN_SATIR']]);
});

test('boyut ve satir: tam 1 MiB gecer, 1 bayt fazlasi GOVDE_COK_BUYUK; 5000 satir gecer, 5001 SATIR_SINIRI; bos satirlar sayilir; hucre 200/201', async () => {
  const dolgu = (n) => `${BAS}\n`.padEnd(n, '\n');
  const sinir = 1024 * 1024;
  const ok = `${BAS},not\nA,B,${YETiSKiN},,,${'x'.repeat(sinir - BAS.length - 30)}\n`;
  const r = await k.csv(s, ok);
  assert.equal(r.durum, 200);
  assert.ok(r.veri.satirlar[0].hatalar.includes('HUCRE_GECERSIZ'));
  let fazla;
  try { fazla = await k.csv(s, dolgu(sinir + 1)); } catch (e) { assert.equal(e.cause?.code, 'ECONNRESET'); }
  if (fazla) assert.equal(fazla.veri.parametreler.kural, 'GOVDE_COK_BUYUK');
  const satirlar = (n) => Array.from({ length: n }, (_, i) => `A${i},B,${YETiSKiN},,`).join('\n');
  const bes = await k.csv(s, `${BAS}\n${satirlar(5000)}\n`);
  assert.equal(bes.durum, 200);
  assert.equal(bes.veri.toplam, 5000);
  assert.equal((await k.csv(s, `${BAS}\n${satirlar(5001)}\n`)).veri.parametreler.kural, 'SATIR_SINIRI');
  assert.equal((await k.csv(s, dolgu(6000))).veri.parametreler.kural, 'SATIR_SINIRI', 'bos satir');
  assert.equal((await satirBir(`${BAS}\n${'a'.repeat(200)},B,${YETiSKiN},,\n`)).durum, 'gecerli');
  assert.ok((await satirBir(`${BAS}\n${'a'.repeat(201)},B,${YETiSKiN},,\n`)).hatalar.includes('HUCRE_GECERSIZ'));
});

test('icerik turu: text/csv, charset, buyuk harf, text/plain gecer; form, multipart, octet-stream gecmez; JSON dizgisi sorunsuz', async () => {
  const c = `${BAS}\nA,B,${YETiSKiN},,\n`;
  for (const t of ['text/csv', 'text/csv; charset=utf-8', 'TEXT/CSV', 'text/plain', 'text/plain; charset=utf-8']) {
    assert.equal((await k.csv(s, c, t)).durum, 200, t);
  }
  for (const t of ['application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/octet-stream', 'text/html']) {
    assert.equal((await k.csv(s, c, t)).durum, 400, t);
  }
  assert.equal((await k.csv(s, JSON.stringify({ a: 1 }), 'application/json')).veri.parametreler.kural, 'GOVDE_METIN_OLMALI');
});

test('KVKK: yanitta, kayitta, denetimde, gunlukte hucre degeri yok; dosya hatasi yolunda da; kisi tablolarina yazilmaz', async () => {
  const c = rastgele(8);
  const ad = `Canary${c}`; const tel = `+90555${Date.now() % 10000000}`.padEnd(13, '1'); const ep = `canary${c}@ornek.test`;
  const kisiOnce = await k.m`SELECT (SELECT count(*) FROM kimlik.kullanici) AS k`;
  const r = await k.csv(s, `${BAS}\n${ad},Soyad${c},2015-01-01,"${tel}",${ep}\n${ad},Soyad${c},2015-01-01,"${tel}",${ep}\n`);
  assert.equal(r.durum, 200);
  for (const m of [ad, tel, ep, `Soyad${c}`]) assert.ok(!r.metin.includes(m), 'yanit');
  assert.deepEqual(Object.keys(r.veri).sort(), ['gecerli', 'hatali', 'kayitId', 'satirlar', 'toplam']);
  const [kayit] = await k.m`SELECT to_jsonb(i) j FROM sistem.ice_aktarim_kaydi i WHERE id = ${r.veri.kayitId}`;
  const [den] = await k.m`SELECT to_jsonb(d) j FROM sistem.denetim_kaydi d WHERE eylem = 'ice_aktarim.on_izleme' AND nesne_id = ${r.veri.kayitId}`;
  for (const m of [c, tel, ep]) {
    assert.ok(!JSON.stringify(kayit.j).includes(m), 'kayit');
    assert.ok(!JSON.stringify(den.j).includes(m), 'denetim');
  }
  assert.deepEqual(den.j.sonra, { tur: 'ogrenci', toplam: 2, gecerli: 1, hatali: 1 });
  // Dosya hatasi yolu: baslikta ve bozuk dosyada canary.
  await k.csv(s, `Canary${c}baslik,soyad\nCanary${c},x\n`);
  await k.csv(s, `${BAS}\n"Canary${c},x\n`);
  await k.csv(s, `ad,soyad,dogum_tarihi\nCanary${c},x,${YETiSKiN},,,\n`, 'application/x-www-form-urlencoded');
  assert.ok(!k.gunluk().includes(c), 'gunluk');
  assert.ok(!k.gunluk().includes(ep), 'gunluk');
  const kisiSonra = await k.m`SELECT (SELECT count(*) FROM kimlik.kullanici) AS k`;
  assert.equal(kisiSonra[0].k, kisiOnce[0].k);
});

test('uygulama rolu ice aktarim kaydini degistiremez/silemez', async () => {
  const { appBaglan } = await import('../pg/yardimci.mjs');
  const a = appBaglan();
  try {
    await assert.rejects(a`UPDATE sistem.ice_aktarim_kaydi SET toplam = 0`, { code: '42501' });
    await assert.rejects(a`DELETE FROM sistem.ice_aktarim_kaydi`, { code: '42501' });
  } finally { await a.end({ timeout: 5 }); }
});

// ---- DoS: olaylar dongusu kilitlenirse /saglik gecikir. Sinir: tek istek tum API'yi 1 sn'den uzun durdurmamali. ----
async function saglikGecikmesi(istek) {
  let bitti = false;
  const p = istek().finally(() => { bitti = true; });
  let enCok = 0;
  await new Promise((c) => setTimeout(c, 30));
  while (!bitti) {
    const t0 = performance.now();
    await k.cag('/saglik');
    enCok = Math.max(enCok, performance.now() - t0);
    await new Promise((c) => setTimeout(c, 20));
  }
  const r = await p;
  return { r, enCok: Math.round(enCok) };
}

test('BULGU B-18: veli_eposta ReDoS: tek istek API olaylar dongusunu durdurmamali', { timeout: 120000 }, async (t) => {
  const uret = (n) => `${BAS}\nA,B,${YETiSKiN},,a@${'.'.repeat(n)}@\n`;
  const { r, enCok } = await saglikGecikmesi(() => k.csv(s, uret(64000)));
  t.diagnostic(`65 KB hucre: durum ${r.durum}, /saglik en cok ${enCok} ms`);
  assert.ok(enCok < 1000, `saglik ${enCok} ms gecikti`);
});

test('BULGU B-18: genis baslik karesel: 60 bin sutun + 5000 satir API yi durdurmamali', { timeout: 120000 }, async (t) => {
  const b = `${Array.from({ length: 60000 }, (_, i) => `x${i}`).join(',')},ad,soyad,dogum_tarihi\n`;
  const { r, enCok } = await saglikGecikmesi(() => k.csv(s, b + '1\n'.repeat(5000)));
  t.diagnostic(`bayt ${Buffer.byteLength(b) + 10000}: durum ${r.durum}, /saglik en cok ${enCok} ms`);
  assert.ok(enCok < 1000, `saglik ${enCok} ms gecikti`);
});

test('bir MiB virgul ve bir MiB tirnak: dogrusal; API 2 sn icinde yanitlar', { timeout: 60000 }, async (t) => {
  const a = await saglikGecikmesi(() => k.csv(s, `${BAS}\n${','.repeat(1024 * 1000)}\n`));
  const b = await saglikGecikmesi(() => k.csv(s, `${BAS}\n"${'""'.repeat(500000)}"\n`));
  const c = await saglikGecikmesi(() => k.csv(s, `${BAS}\n${' '.repeat(1024 * 1000)}=1,,,,\n`));
  t.diagnostic(`virgul ${a.enCok} ms, tirnak ${b.enCok} ms, bosluk ${c.enCok} ms`);
  assert.ok(Math.max(a.enCok, b.enCok, c.enCok) < 2000);
});

test('BULGU B-33: on izleme hiz siniri: 120 ardisik istek sinirsiz kayit + denetim acmamali', { timeout: 120000 }, async () => {
  const c = `${BAS}\nA,B,${YETiSKiN},,\n`;
  let say429 = 0;
  for (let i = 0; i < 120; i++) if ((await k.csv(s, c)).durum === 429) say429++;
  assert.ok(say429 > 0, '429 yok');
});

test('text/csv ayristiricisi tum uygulamaya acik: giris ucu text/csv ile oturum vermez (login CSRF yok)', async () => {
  const u = await k.kullaniciEkle({ roller: ['ogrenci'] });
  const r = await k.cag('/oturum/giris', { yontem: 'POST', ham: JSON.stringify({ eposta: u.eposta, parola: u.parola }), baslik: { 'content-type': 'text/csv' } });
  assert.equal(r.durum, 400);
  assert.ok(!r.metin.includes('girisBileti'));
});
