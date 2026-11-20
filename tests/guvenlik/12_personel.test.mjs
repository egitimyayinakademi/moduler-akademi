// Faz 0 son QA: Personel uclari. Senaryolar uygulamadan once yazildi; kaynak karar 04/12 ve PLAN 3 (karar 09 degil, o sozlesme iddiasi).
// Kabul olcutu (API, web ve mobil ayni uc):
//  P1 Yalniz Super. Diger 7 rol ve anonim hic bir uca erisemez, etki birakmaz.
//  P2 Her yazma yeniden dogrulama ister; baska oturumun, suresi gecmis ya da yanlis dogrulama gecmez.
//  P3 Kimse kendi rolunu degistiremez, kendini pasiflestiremez (buyuk harf, kodlanmis yol dahil).
//  P4 Son giris yapabilen Super paralelde de kaybolmaz.
//  P5 Ogrenci/veli/ogretmen hesabi bu uclarla okunamaz, degismez; yanit bilinmeyen kimlikle ayni.
//  P6 Yinelenen: hesap turu sizmaz, satir ve denetim olusmaz.
//  P7 Denetim yazilamazsa degisiklik geri alinir, belirtec donmez.
//  P8 Surum yarisinda tek kazanan.
//  P9 Girdi kacaklari 400, 500 yok, mass-assignment yok.
//  P10 Pasiflestirme oturumu hemen keser, aktiflestirme eski oturumu diriltmez.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GEREKCE, IZINSIZ_ROLLER, Kosum12, personelVerisi, telefonUret, WEB } from './12_yardimci.mjs';
import { KOK } from './yardimci.mjs';

const k = new Kosum12();
before(async () => { await k.baslat(); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); });

const YOKTUR = '00000000-0000-4000-8000-000000000000';
const yazmalar = (id, surum = 1) => [
  ['POST', '/personel', personelVerisi()],
  ['PUT', `/personel/${id}/roller`, { roller: ['destek'], surum, gerekce: GEREKCE }],
  ['POST', `/personel/${id}/pasiflestir`, { gerekce: GEREKCE }],
  ['POST', `/personel/${id}/aktiflestir`, { gerekce: GEREKCE }],
  ['POST', `/personel/${id}/davet`, { gerekce: GEREKCE }],
];

test('P1 yalniz Super: 7 rol ve anonim GET ve yazmalarda reddedilir, yeniden dogrulansa da', { timeout: 120000 }, async () => {
  const hedef = await k.kullaniciEkle({ roller: ['finans'] });
  for (const rol of IZINSIZ_ROLLER) {
    const s = await k.personel([rol]);
    assert.equal((await k.dogrula(s)).durum, 204);
    assert.equal((await k.y(s, '/personel')).durum, 403, rol);
    for (const [y, yol, g] of yazmalar(hedef.id)) {
      const r = await k.y(s, yol, y, g);
      assert.equal(r.durum, 403, `${rol} ${y} ${yol}`);
      assert.equal(r.veri.kod, 'YETKISIZ');
    }
  }
  assert.equal((await k.y(null, '/personel')).durum, 401);
  for (const [y, yol, g] of yazmalar(hedef.id)) assert.equal((await k.y(null, yol, y, g)).durum, 401);
  assert.equal((await k.nesneDenetimi(hedef.id)).length, 0);
  assert.equal((await k.hesap(hedef.id)).durum, 'aktif');
});

test('P2 yeniden dogrulama: yok, yanlis, baska oturum, suresi gecmis hepsi 403; etki yok', { timeout: 60000 }, async () => {
  const hedef = await k.kullaniciEkle({ roller: ['finans'] });
  const s = await k.personel(['super_yonetici']);
  const kontrol = async (etiket, sx) => {
    for (const [y, yol, g] of yazmalar(hedef.id)) {
      const r = await k.y(sx, yol, y, g);
      assert.equal(r.durum, 403, `${etiket} ${yol}`);
      assert.equal(r.veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
    }
  };
  await kontrol('hic', s);
  assert.equal((await k.dogrula(s, 'yanlis-parola-qa')).durum, 401);
  await kontrol('yanlis', s);
  // Ayni kullanicinin ikinci (mobil) oturumu dogrulanmis olsa da web oturumu dogrulanmamis sayilir.
  const m = await k.girisYap(s, { mobil: true });
  const mr = await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', bearer: m.belirtec, govde: { parola: s.parola } });
  assert.equal(mr.durum, 204);
  await kontrol('baska oturum', s);
  // Suresi gecmis.
  assert.equal((await k.dogrula(s)).durum, 204);
  await k.m`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '6 minutes' WHERE kullanici_id = ${s.id}`;
  await kontrol('suresi gecmis', s);
  assert.equal((await k.hesap(hedef.id)).surum, 1);
  assert.equal((await k.nesneDenetimi(hedef.id)).length, 0);
  // Yol oyunlari yetki kancasini atlatamaz (yetkili olmayan hic bir yanit 2xx degil).
  const f = await k.personel(['finans']);
  for (const yol of ['/personel/', '//personel', '/personel?x=1', '/PERSONEL', `/personel/${hedef.id}/roller/`, `/personel/%2e%2e/personel`]) {
    const r = await k.y(f, yol);
    assert.ok(r.durum >= 400 && r.durum < 500, `${yol}: ${r.durum}`);
    assert.ok(!r.metin.includes('eposta'), yol);
  }
  const ovr = await k.y(f, `/personel/${hedef.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }, { 'x-http-method-override': 'GET' });
  assert.equal(ovr.durum, 403);
});

test('P3 kendi rolu ve kendini pasiflestirme: kucuk/buyuk harf ve kodlanmis kimlik dahil', async () => {
  const s = await k.superHazir();
  const b = await k.kullaniciEkle({ roller: ['super_yonetici'] }); // sayim kurali devreye girmesin
  assert.ok(b.id);
  const [hes] = await k.m`SELECT surum FROM kimlik.kullanici WHERE id = ${s.id}`;
  const kodlu = s.id.split('').map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
  for (const id of [s.id, s.id.toUpperCase(), kodlu]) {
    const r = await k.y(s, `/personel/${id}/roller`, 'PUT', { roller: ['finans'], surum: hes.surum, gerekce: GEREKCE });
    assert.equal(r.durum, 403, `roller ${id.length}`);
    assert.equal(r.veri.parametreler.kural, 'KENDI_ROLU');
    const p = await k.y(s, `/personel/${id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
    assert.equal(p.durum, 403);
    assert.equal(p.veri.parametreler.kural, 'KENDINI_PASIFLESTIRME');
  }
  assert.deepEqual(await k.roller(s.id), ['super_yonetici']);
  assert.equal((await k.hesap(s.id)).durum, 'aktif');
});

test('P4a iki Super birbirini paralel pasiflestirir: her turda giris yapabilen en az biri kalir', { timeout: 180000 }, async (t) => {
  let ikisiBasarili = 0;
  for (let i = 0; i < 8; i++) {
    await k.sinirlariSifirla();
    await k.superleriBitir();
    const a = await k.superHazir();
    const b = await k.superHazir();
    const [ra, rb] = await Promise.all([
      k.y(a, `/personel/${b.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }),
      k.y(b, `/personel/${a.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }),
    ]);
    const durumlar = [(await k.hesap(a.id)).durum, (await k.hesap(b.id)).durum];
    if (ra.durum === 200 && rb.durum === 200) ikisiBasarili += 1;
    assert.ok(durumlar.includes('aktif'), `tur ${i}: ${durumlar} ${ra.durum}/${rb.durum}`);
    const basarili = (await k.m`SELECT count(*)::int n FROM sistem.denetim_kaydi WHERE eylem='personel.pasiflestirildi' AND nesne_id IN (${a.id}, ${b.id})`)[0].n;
    assert.equal(basarili, durumlar.filter((d) => d === 'pasif').length);
  }
  assert.equal(ikisiBasarili, 0);
  t.diagnostic('8 turda ikisi birden basarili olmadi');
});

test('P4b uclu dongu ve karisik (rol alma + pasiflestirme): en az bir giris yapabilen Super kalir', { timeout: 240000 }, async () => {
  for (let i = 0; i < 6; i++) {
    await k.sinirlariSifirla();
    await k.superleriBitir();
    const [a, b, c] = [await k.superHazir(), await k.superHazir(), await k.superHazir()];
    const surum = async (u) => (await k.hesap(u.id)).surum;
    const [sa, sb] = [await surum(a), await surum(b)];
    await Promise.all([
      k.y(a, `/personel/${b.id}/roller`, 'PUT', { roller: ['finans'], surum: sb, gerekce: GEREKCE }),
      k.y(b, `/personel/${c.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }),
      k.y(c, `/personel/${a.id}/roller`, 'PUT', { roller: ['destek'], surum: sa, gerekce: GEREKCE }),
    ]);
    const [{ n }] = await k.m`SELECT count(*)::int n FROM kimlik.kullanici u JOIN kimlik.kullanici_rol r ON r.kullanici_id = u.id
      WHERE r.rol_kod='super_yonetici' AND (r.bitis_at IS NULL OR r.bitis_at > clock_timestamp()) AND u.durum='aktif' AND u.parola_hash IS NOT NULL AND u.id IN (${a.id}, ${b.id}, ${c.id})`;
    assert.ok(n >= 1, `tur ${i}: ${n}`);
  }
});

test('P4c son sayilabilir Super korunur: aktor parolasiz kaldiysa digerini kaldiramaz', async () => {
  await k.superleriBitir();
  const a = await k.superHazir();
  const b = await k.superHazir();
  await k.m`UPDATE kimlik.kullanici SET parola_hash = NULL WHERE id = ${a.id}`;
  const r = await k.y(a, `/personel/${b.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  assert.equal(r.durum, 400);
  assert.equal(r.veri.parametreler.kural, 'SON_SUPER_YONETICI');
  const r2 = await k.y(a, `/personel/${b.id}/roller`, 'PUT', { roller: ['finans'], surum: (await k.hesap(b.id)).surum, gerekce: GEREKCE });
  assert.equal(r2.veri.parametreler.kural, 'SON_SUPER_YONETICI');
  assert.equal((await k.hesap(b.id)).durum, 'aktif');
});

// Sayim DB normalize'i ile, giris JS normalize'i ile yapiliyor. Sabit hatli Super sayiliyor ama giris yapamiyor.
test('B-42: sabit hat telefonlu Super giris yapamaz; son Super sayiminda da sayilmaz', async () => {
  await k.superleriBitir();
  const a = await k.superHazir();
  const b = await k.superHazir();
  await k.m`UPDATE kimlik.kullanici SET telefon = ${`+90212${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`} WHERE id = ${a.id}`;
  const giris = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: a.eposta, parola: a.parola } });
  assert.equal(giris.durum, 401, 'sabit hatli hesap giris yapamamali');
  const r = await k.y(a, `/personel/${b.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  await k.m`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${b.id}`; // sonraki testler icin
  assert.equal(r.durum, 400, `pasiflestirme ${r.durum}: geriye giris yapabilen Super kalmadi`);
});

test('P5 ogrenci/veli/ogretmen ve bilinmeyen kimlik: ayni 404, listede yok, etki yok', { timeout: 60000 }, async () => {
  const s = await k.superHazir();
  const hesaplar = [];
  for (const rol of ['ogrenci', 'veli', 'ogretmen']) hesaplar.push(await k.kullaniciEkle({ roller: [rol] }));
  const liste = await k.y(s, '/personel');
  for (const h of hesaplar) {
    assert.ok(!liste.metin.includes(h.id), 'liste personel disini icermemeli');
    assert.ok(!liste.metin.includes(h.eposta));
  }
  const taban = await k.y(s, `/personel/${YOKTUR}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  assert.equal(taban.durum, 404);
  for (const h of [...hesaplar, { id: YOKTUR }, { id: 'abc' }, { id: "x' OR '1'='1" }, { id: `${YOKTUR}x` }]) {
    const id = encodeURIComponent(h.id);
    for (const [y, yol, g] of yazmalar(id).slice(1)) {
      const r = await k.y(s, yol, y, g);
      assert.equal(r.durum, 404, `${h.id} ${yol}`);
      assert.equal(r.metin, taban.metin, 'yanit bilinmeyenle ayni olmali');
    }
  }
  for (const h of hesaplar) {
    const u = await k.hesap(h.id);
    assert.equal(u.durum, 'aktif');
    assert.equal(u.surum, 1);
    assert.equal((await k.nesneDenetimi(h.id)).length, 0);
    assert.equal((await k.roller(h.id)).length, 1);
  }
  // Rolu bitmis eski personel de disarida.
  const eski = await k.kullaniciEkle({ roller: ['finans'], rolBitti: true });
  assert.equal((await k.y(s, `/personel/${eski.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })).durum, 404);
  const sil = await k.kullaniciEkle({ roller: ['finans'], silinmis: true });
  assert.equal((await k.y(s, `/personel/${sil.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })).durum, 404);
});

test('P5b personel + ogretmen hesabi: ogretmen rolu listede yok ve korunur; ogretmen rolu verilemez', async () => {
  const s = await k.superHazir();
  const h = await k.kullaniciEkle({ roller: ['destek', 'ogretmen'] });
  const satir = (await k.y(s, '/personel')).veri.personel.find((p) => p.id === h.id);
  assert.deepEqual(satir.roller, ['destek']);
  for (const roller of [['ogretmen'], ['veli'], ['ogrenci'], ['finans', 'ogretmen'], ['yok_boyle'], ['SUPER_YONETICI']]) {
    const r = await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller, surum: satir.surum, gerekce: GEREKCE });
    assert.equal(r.durum, 400, roller.join());
    assert.equal(r.veri.parametreler.kural, 'PERSONEL_ROLU_DEGIL');
  }
  assert.equal((await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: [], surum: satir.surum, gerekce: GEREKCE })).durum, 400);
  const r = await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: ['finans'], surum: satir.surum, gerekce: GEREKCE });
  assert.equal(r.durum, 200);
  assert.deepEqual(await k.roller(h.id), ['finans', 'ogretmen']);
});

test('P6 yinelenen: e-posta (buyuk harf dahil) ve telefon bicimleri 409; ogrenci hesabi personelle ayni yanit; satir ve denetim yok', async () => {
  const s = await k.superHazir();
  const ogr = await k.kullaniciEkle({ roller: ['ogrenci'] });
  const per = await k.kullaniciEkle({ roller: ['finans'] });
  const a = await k.y(s, '/personel', 'POST', personelVerisi({ eposta: ogr.eposta }));
  const b = await k.y(s, '/personel', 'POST', personelVerisi({ eposta: per.eposta.toUpperCase() }));
  assert.equal(a.durum, 409);
  assert.equal(a.metin, b.metin, 'hesap turu sizmamali');
  assert.equal(a.veri.parametreler.alan, 'eposta');
  const tel = telefonUret();
  const once = await k.davetliEkle(s, { telefon: tel });
  assert.ok(once.id);
  const ulusal = tel.slice(3); // 5XXXXXXXXX
  for (const bicim of [tel, `0${ulusal}`, ulusal, `0090${ulusal}`, `+90 ${ulusal.slice(0, 3)} ${ulusal.slice(3, 6)} ${ulusal.slice(6)}`]) {
    const v = personelVerisi({ telefon: bicim });
    const r = await k.y(s, '/personel', 'POST', v);
    assert.equal(r.durum, 409, 'telefon bicimi');
    assert.equal(r.veri.parametreler.alan, 'telefon');
    assert.equal((await k.m`SELECT count(*)::int n FROM kimlik.kullanici WHERE eposta = ${v.eposta}`)[0].n, 0);
  }
});

test('P7 denetim yazilamazsa: bes yazma da geri alinir, belirtec donmez', { timeout: 60000 }, async () => {
  const s = await k.superHazir();
  const hedef = await k.kullaniciEkle({ roller: ['finans'] });
  const davetli = await k.davetliEkle(s);
  const pasif = await k.kullaniciEkle({ roller: ['destek'], durum: 'pasif' });
  const eposta = `qa12-atom-${Date.now()}@guvenlik.test`;
  const [ozetOnce] = await k.m`SELECT belirtec_ozet FROM kimlik.personel_davet WHERE kullanici_id = ${davetli.id}`;
  await k.m`REVOKE INSERT ON sistem.denetim_kaydi FROM akademi_app`;
  try {
    const sonuc = await Promise.all([
      k.y(s, '/personel', 'POST', personelVerisi({ eposta })),
      k.y(s, `/personel/${hedef.id}/roller`, 'PUT', { roller: ['destek'], surum: 1, gerekce: GEREKCE }),
      k.y(s, `/personel/${hedef.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }),
      k.y(s, `/personel/${pasif.id}/aktiflestir`, 'POST', { gerekce: GEREKCE }),
      k.y(s, `/personel/${davetli.id}/davet`, 'POST', { gerekce: GEREKCE }),
    ]);
    for (const r of sonuc) {
      assert.equal(r.durum, 500);
      assert.ok(!r.metin.includes('davetBelirteci'));
    }
  } finally {
    await k.m`GRANT INSERT ON sistem.denetim_kaydi TO akademi_app`;
  }
  assert.equal((await k.m`SELECT count(*)::int n FROM kimlik.kullanici WHERE eposta = ${eposta}`)[0].n, 0);
  assert.ok(!k.gunluk().includes(eposta), '500 gunlugunde e-posta (SQL parametresi) olmamali');
  assert.ok(!k.gunluk().includes(GEREKCE), '500 gunlugunde gerekce olmamali');
  assert.deepEqual(await k.roller(hedef.id), ['finans']);
  assert.equal((await k.hesap(hedef.id)).durum, 'aktif');
  assert.equal((await k.hesap(hedef.id)).surum, 1);
  assert.equal((await k.hesap(pasif.id)).durum, 'pasif');
  // Davet yenileme geri alindi: eski belirtec hala gecerli, yenisi yok.
  const dv = await k.m`SELECT belirtec_ozet, bitis_at > now() AS gecerli FROM kimlik.personel_davet WHERE kullanici_id = ${davetli.id}`;
  assert.equal(dv.length, 1);
  assert.equal(dv[0].belirtec_ozet, ozetOnce.belirtec_ozet);
  assert.equal(dv[0].gecerli, true);
});

test('P8 surum yarisi: ayni surumle 10 paralel PUT tek basari; eski surum 409 guncelSurum; denetim tek', { timeout: 60000 }, async () => {
  const s = await k.superHazir();
  const h = await k.kullaniciEkle({ roller: ['finans'] });
  const istekler = Array.from({ length: 10 }, (_, i) => k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: [i % 2 ? 'destek' : 'planlama'], surum: 1, gerekce: GEREKCE }));
  const sonuc = await Promise.all(istekler);
  assert.equal(sonuc.filter((r) => r.durum === 200).length, 1);
  assert.equal(sonuc.filter((r) => r.durum === 409).length, 9);
  for (const r of sonuc.filter((x) => x.durum === 409)) assert.equal(r.veri.parametreler.guncelSurum, 2);
  assert.equal((await k.nesneDenetimi(h.id)).length, 1);
  assert.equal((await k.hesap(h.id)).surum, 2);
  // Ayni liste + guncel surum: no-op, surum artmaz, denetim yazilmaz.
  const rol = (await k.roller(h.id));
  assert.equal((await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: rol, surum: 2, gerekce: GEREKCE })).durum, 200);
  assert.equal((await k.hesap(h.id)).surum, 2);
  assert.equal((await k.nesneDenetimi(h.id)).length, 1);
});

test('P9 girdi kacaklari 400; 500 yok; mass-assignment yok', { timeout: 60000 }, async () => {
  const s = await k.superHazir();
  const h = await k.kullaniciEkle({ roller: ['finans'] });
  const kotu = [
    { adSoyad: 'Tek' }, { adSoyad: 'Ali‮Veli Deneme' }, { adSoyad: 'Ali\u0000 Veli' }, { adSoyad: 'x '.repeat(200) },
    { eposta: 'a@b' }, { eposta: 'a b@c.d' }, { eposta: `${'a'.repeat(330)}@c.d` }, { eposta: 'a\u0000@c.d' },
    { telefon: '02125551234' }, { telefon: '+90 212 555 12 34' }, { telefon: '555' }, { telefon: 'abc' }, { telefon: '' }, { telefon: null }, { telefon: 5551234567 },
    { telefon: '+905551234567; DROP' }, { telefon: '０５５５' },
    { roller: 'finans' }, { roller: [] }, { roller: [1] }, { roller: ['x'.repeat(41)] },
    { gerekce: '' }, { gerekce: 'ab' }, { gerekce: '   ' }, { gerekce: 'a'.repeat(501) }, { gerekce: 'ab\u0000cdef' }, { gerekce: null },
    { durum: 'aktif' }, { parola_hash: 'x' }, { id: h.id }, { surum: 99 },
  ];
  for (const ek of kotu) {
    const r = await k.y(s, '/personel', 'POST', personelVerisi(ek));
    assert.equal(r.durum, 400, JSON.stringify(Object.keys(ek)) + ' ' + r.durum);
  }
  for (const ham of ['[]', 'null', '"x"', '{', '{"__proto__":{"roller":["super_yonetici"]}}']) {
    const r = await k.cag('/personel', { yontem: 'POST', ham, cerez: s.cerez, baslik: { ...WEB, 'content-type': 'application/json' } });
    assert.equal(r.durum, 400, ham);
  }
  for (const surum of [0, -1, 1.5, '1', null, 2 ** 40]) {
    const r = await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: ['destek'], surum, gerekce: GEREKCE });
    assert.ok(r.durum === 400 || r.durum === 409, `surum ${surum}: ${r.durum}`);
  }
  // Kod/HTML metni oldugu gibi saklanir, calistirilmaz (React kacisi web testinde).
  const v = await k.y(s, '/personel', 'POST', personelVerisi({ adSoyad: "<img src=x onerror=1> O'Neil; DROP" }));
  assert.equal(v.durum, 201);
  assert.equal(v.veri.personel.adSoyad, "<img src=x onerror=1> O'Neil; DROP");
  assert.equal(v.baslik.get('cache-control'), 'no-store');
  assert.ok(!('parola_hash' in v.veri.personel) && !('parolaVar' in v.veri.personel) && !('son_giris_at' in v.veri.personel));
});

test('P10 pasiflestirme oturumu hemen keser; aktiflestirme eski oturumu diriltmez, parola korunur', { timeout: 60000 }, async () => {
  const s = await k.superHazir();
  const h = await k.personel(['finans']);
  assert.equal((await k.y(h, '/oturum/ben')).durum, 200);
  assert.equal((await k.y(s, `/personel/${h.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })).durum, 200);
  assert.equal((await k.y(h, '/oturum/ben')).durum, 401);
  const g = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: h.eposta, parola: h.parola } });
  assert.equal(g.durum, 401);
  assert.equal((await k.y(s, `/personel/${h.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })).durum, 200, 'zaten pasif: no-op');
  assert.equal((await k.nesneDenetimi(h.id)).filter((d) => d.eylem === 'personel.pasiflestirildi').length, 1);
  assert.equal((await k.y(s, `/personel/${h.id}/aktiflestir`, 'POST', { gerekce: GEREKCE })).veri.personel.durum, 'aktif');
  assert.equal((await k.y(h, '/oturum/ben')).durum, 401, 'eski oturum dirilmemeli');
  const yeni = await k.girisYap(h);
  assert.equal((await k.y(yeni, '/oturum/ben')).durum, 200);
});

test('P11 rol degisikligi izinleri bir sonraki istekte degistirir', async () => {
  const s = await k.superHazir();
  const h = await k.personel(['destek']);
  const izinOnce = (await k.y(h, '/oturum/ben')).veri.kullanici.izinler;
  assert.ok(izinOnce.includes('veli.baglanti'));
  const [{ surum }] = await k.m`SELECT surum FROM kimlik.kullanici WHERE id = ${h.id}`;
  assert.equal((await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: ['finans'], surum, gerekce: GEREKCE })).durum, 200);
  const izinSonra = (await k.y(h, '/oturum/ben')).veri.kullanici.izinler;
  assert.ok(!izinSonra.includes('veli.baglanti') && izinSonra.includes('finans.tam'));
});

test('B-45: rol onay metni davranisla ayni: oturum acik kalir, metin kapanir demez', async () => {
  const s = await k.superHazir();
  const h = await k.personel(['destek']);
  const [{ surum }] = await k.m`SELECT surum FROM kimlik.kullanici WHERE id = ${h.id}`;
  await k.y(s, `/personel/${h.id}/roller`, 'PUT', { roller: ['finans'], surum, gerekce: GEREKCE });
  const oturumAcik = (await k.y(h, '/oturum/ben')).durum === 200;
  const metin = readFileSync(path.join(KOK, 'apps/web/src/features/personel/hooks.tsx'), 'utf8');
  const metinKapanirDiyor = /Yetkileri hemen değişir, açık oturumları kapanır/.test(metin);
  assert.ok(!(oturumAcik && metinKapanirDiyor), 'onay metni ile davranis ayni degil');
});

test('B-46 (0016): telefon normalize DB ile JS ayni: yabanci 10 haneli numara Turkiye cep numarasiyla carpisir (hatali 409)', async () => {
  const s = await k.superHazir();
  const son = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const yabanci = `+55${son.slice(0, 8)}`; // 10 hane: DB '90' on eki ekler
  const tr = `+90${yabanci.slice(1)}`;
  const a = await k.y(s, '/personel', 'POST', personelVerisi({ telefon: yabanci }));
  assert.equal(a.durum, 201, 'yabanci numara kabul edilmeli');
  const b = await k.y(s, '/personel', 'POST', personelVerisi({ telefon: tr }));
  assert.equal(b.durum, 201, `farkli numara ${b.durum} ${b.veri?.parametreler?.alan}`);
});

test('B-47 (kapandi): kilitli hesap pasif + aktif ara yoluyla kilitten cikamaz: pasiflestirme kilitliyi reddeder', async () => {
  const s = await k.superHazir();
  const h = await k.kullaniciEkle({ roller: ['finans'], durum: 'kilitli' });
  assert.equal((await k.y(s, `/personel/${h.id}/aktiflestir`, 'POST', { gerekce: GEREKCE })).veri.parametreler.kural, 'DURUM_UYGUN_DEGIL');
  const pasif = await k.y(s, `/personel/${h.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  assert.equal(pasif.durum, 400);
  assert.equal(pasif.veri.parametreler.kural, 'DURUM_UYGUN_DEGIL');
  const r = await k.y(s, `/personel/${h.id}/aktiflestir`, 'POST', { gerekce: GEREKCE });
  assert.notEqual(r.veri.personel?.durum, 'aktif', 'kilit ara yoldan kalkmamali');
  assert.equal((await k.hesap(h.id)).durum, 'kilitli');
});

test('B-43 (kapandi): telefon ve e-posta duzeltilir: yalniz Super, gerekce zorunlu, kendi hesabi yasak, eski oturum kesilir, cakisma 409', async () => {
  const s = await k.superHazir();
  const h = await k.davetliEkle(s);
  const yeni = telefonUret();
  const yol = `/personel/${h.id}/iletisim`;
  assert.equal((await k.y(s, yol, 'POST', { telefon: yeni })).durum, 400, 'gerekcesiz');
  assert.equal((await k.y(s, yol, 'POST', { gerekce: GEREKCE })).durum, 400, 'bos govde');
  assert.equal((await k.y(s, `/personel/${s.id}/iletisim`, 'POST', { telefon: yeni, gerekce: GEREKCE })).durum, 403, 'kendi hesabi');
  const yabanci = await k.personel(['finans']);
  assert.equal((await k.y(yabanci, yol, 'POST', { telefon: yeni, gerekce: GEREKCE })).durum, 403, 'Super disi');
  const r = await k.y(s, yol, 'POST', { telefon: yeni, gerekce: GEREKCE });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  assert.equal((await k.hesap(h.id)).telefon, yeni);
  const yeniEposta = `d${Date.now()}@ornek.test`;
  assert.equal((await k.y(s, yol, 'POST', { eposta: yeniEposta, gerekce: GEREKCE })).durum, 200);
  assert.equal((await k.hesap(h.id)).eposta, yeniEposta);
  const baska = await k.davetliEkle(s);
  const cakisma = await k.y(s, yol, 'POST', { eposta: yeniEposta, gerekce: GEREKCE });
  assert.ok([400, 409].includes(cakisma.durum));
  const cakisma2 = await k.y(s, `/personel/${baska.id}/iletisim`, 'POST', { eposta: yeniEposta, gerekce: GEREKCE });
  assert.equal(cakisma2.durum, 409);
});
