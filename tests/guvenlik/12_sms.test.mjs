// Faz 0 son QA: SMS kodu, telefon normalizasyonu, 0011 telefon stratejisi, uretimde saglayicisiz acilis. Agdan cikilmaz.
// Kabul olcutu:
//  S1 Saglayici hatasi yaniti degistirmez; numaralandirma acmaz; gunlukte telefon, kod, saglayici iletisi yok; denetim kod_gonderilemedi.
//  S2 Telefonsuz hesap dogru parolayla bile parolasiz hesapla ayni 401, kod uretilmez, saglayici cagrilmaz.
//  S3 Uretimde saglayici yoksa sunucu acilmaz (tanimsiz NODE_ENV dahil).
//  S4 telefonNormalize E.164; DB anahtari ile ayni numaraya duser.
//  S5 0011: davet bekleyen telefonsuz yasak; dolu telefon bosaltilamaz; eski telefonsuz satir guncellenebilir.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appUrl } from '../pg/yardimci.mjs';
import { acilisBekle, dinliyorMu, Kosum, ortanca, PORT, SERVER_TS, surecBaslat, temizOrtam, uyu } from './yardimci.mjs';

const SUNUCU = path.join(path.dirname(fileURLToPath(import.meta.url)), '12_qa_sunucu.ts');

class KosumSms extends Kosum {
  async sunucuAc(sec = {}) {
    if (await dinliyorMu()) throw new Error('3199 dolu');
    this.s = surecBaslat(SUNUCU, temizOrtam({ DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', ...sec.ortam }));
    if (!(await acilisBekle(this.s))) throw new Error(`API acilmadi (${this.s.kod})`);
  }
  async yenidenAc(mod) { await this.sunucuKapat(); await this.sunucuAc({ ortam: { QA12_MOD: mod } }); }
  giris(eposta, parola, sec = {}) { return this.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola }, ...sec }); }
  async smsSay() { return (await this.cag('/qa12/sms')).veri.cagri; }
  esle(h, telefon) { return this.cag('/qa12/esle', { yontem: 'POST', govde: { telefon, id: h.id } }); }
}

const k = new KosumSms();
const tel = () => `+905${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
before(async () => { await k.baslat({ ortam: { QA12_MOD: 'tamam' } }); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); });

const tn = async (ham) => (await k.cag('/qa12/tel', { yontem: 'POST', govde: { ham: ham ?? null } })).veri.e164;

test('S1 saglayici hatasi: basariyla ayni 200 ve alanlar; denetim kod_gonderilemedi; gunlukte iz yok', { timeout: 60000 }, async () => {
  const t1 = tel();
  const h1 = await k.kullaniciEkle({ roller: ['finans'], telefon: t1 });
  await k.esle(h1, t1);
  const ok = await k.giris(h1.eposta, h1.parola);
  assert.equal(ok.durum, 200);
  assert.equal(await k.smsSay(), 1);

  await k.yenidenAc('hata');
  const t2 = tel();
  const h2 = await k.kullaniciEkle({ roller: ['finans'], telefon: t2 });
  const hata = await k.giris(h2.eposta, h2.parola);
  assert.equal(hata.durum, 200, 'saglayici hatasi yaniti degistirmemeli');
  assert.deepEqual(Object.keys(hata.veri).sort(), Object.keys(ok.veri).sort());
  assert.equal(hata.veri.durum, ok.veri.durum);
  const yanlis = await k.giris(h2.eposta, 'yanlis-parola-qa');
  assert.equal(yanlis.durum, 401);

  const dn = await k.denetimler(h2.id);
  assert.ok(dn.some((d) => d.eylem === 'oturum.kod_gonderilemedi'));
  assert.ok(!dn.some((d) => d.eylem === 'oturum.kod_gonderildi'));
  const gunluk = k.s.cikti + k.s.hata;
  assert.ok(!gunluk.includes(t2), 'telefon gunlukte');
  assert.ok(!gunluk.includes('SAGLAYICI_ILETISI'), 'saglayici iletisi gunlukte');
  assert.ok(gunluk.includes('sms saglayicisi hata dondu'));
  assert.ok(!JSON.stringify(dn).includes(t2), 'telefon denetimde');
  await k.yenidenAc('tamam');
});

test('S2 telefonsuz, bicimsiz, sabit hatli: dogru parolayla bile parolasizla ayni 401; kod yok; SMS yok; zaman farki yok', { timeout: 120000 }, async () => {
  const yok = await k.kullaniciEkle({ roller: ['finans'], telefon: null });
  const bicimsiz = await k.kullaniciEkle({ roller: ['finans'], telefon: `abc${Date.now()}` });
  const sabit = await k.kullaniciEkle({ roller: ['finans'], telefon: `+90212${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}` });
  const parolasiz = await k.kullaniciEkle({ roller: ['finans'], parolasiz: true });
  const once = await k.smsSay();
  const taban = await k.giris(parolasiz.eposta, parolasiz.parola);
  assert.equal(taban.durum, 401);
  const nedenler = [];
  for (const h of [yok, bicimsiz, sabit]) {
    const r = await k.giris(h.eposta, h.parola);
    assert.equal(r.durum, 401);
    assert.equal(r.metin, taban.metin);
    assert.equal((await k.m`SELECT count(*)::int n FROM kimlik.dogrulama_kodu WHERE kullanici_id=${h.id}`)[0].n, 0);
    const d = await k.denetimler(h.id);
    nedenler.push(d.at(-1).sonra.neden);
  }
  assert.deepEqual(nedenler, ['kod_hedefi_yok', 'kod_hedefi_yok', 'kod_hedefi_yok']);
  assert.equal(await k.smsSay(), once);
  // Yanlis parola ile de ayni; neden 'parola': telefon durumu parolayi bilmeyene hic sizmaz.
  const yp = await k.giris(yok.eposta, 'yanlis-parola-qa');
  assert.equal(yp.metin, taban.metin);
  assert.equal((await k.denetimler(yok.id)).at(-1).sonra.neden, 'parola');
  // Zaman: bilinmeyen e-posta / telefonsuz ayni scrypt maliyetinde (kaba olcum).
  const olc = async (fn) => { const d = []; for (let i = 0; i < 5; i++) { await k.sinirlariSifirla(); const t = performance.now(); await fn(); d.push(performance.now() - t); } return ortanca(d); };
  const a = await olc(() => k.giris(yok.eposta, yok.parola));
  const b = await olc(() => k.giris('bilinmeyen-qa@guvenlik.test', yok.parola));
  assert.ok(Math.abs(a - b) < 80, `telefonsuz ${Math.round(a)} ms, bilinmeyen ${Math.round(b)} ms`);
});

test('S3 uretimde saglayicisiz acilmaz: production, tanimsiz, yazim hatasi, staging; cikista baglanti adresi yazilmaz', { timeout: 120000 }, async () => {
  await k.sunucuKapat();
  try {
    for (const NODE_ENV of ['production', undefined, 'Production', 'staging', 'dev']) {
      const ek = { DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', TRUST_PROXY: 'loopback', IDEMPOTENCY_SIFRE_ANAHTARI: Buffer.alloc(32, 7).toString('base64'), WEB_ORIGIN: 'https://ornek.test' };
      if (NODE_ENV) ek.NODE_ENV = NODE_ENV;
      const s = surecBaslat(SERVER_TS, temizOrtam(ek));
      const acildi = await acilisBekle(s, 8000);
      if (s.kod === undefined) { s.c.kill(); await s.bitti; }
      assert.equal(acildi, false, `NODE_ENV=${NODE_ENV} ile acildi`);
      assert.notEqual(s.kod, 0);
      assert.ok(`${s.hata}${s.cikti}`.includes('sağlayıcısı'), `NODE_ENV=${NODE_ENV} gerekce`);
      assert.ok(!`${s.hata}${s.cikti}`.includes(appUrl()), 'adres cikmamali');
    }
  } finally {
    await k.sunucuAc({ ortam: { QA12_MOD: 'tamam' } });
  }
});

test('S4 telefonNormalize: bicim tablosu; kabul edilen her numara DB anahtariyla ayni', async () => {
  const gecerli = {
    '05551234567': '+905551234567', '5551234567': '+905551234567', '+905551234567': '+905551234567', '+90 555 123 45 67': '+905551234567',
    '0090 555 123 45 67': '+905551234567', '0090-555-123-45-67': '+905551234567', '(0555) 123 45 67': '+905551234567', '905551234567': '+905551234567',
    '+14155552671': '+14155552671', '0014155552671': '+14155552671',
  };
  for (const [ham, e164] of Object.entries(gecerli)) {
    assert.equal(await tn(ham), e164, ham);
    const [r] = await k.m`SELECT kimlik.telefon_normalize(${ham}) AS d`;
    assert.equal(`+${r.d}`, e164, `DB ${ham}`);
  }
  for (const ham of ['', ' ', null, undefined, 123, '02125551234', '+902125551234', '0212 555 12 34', '555', 'abc', '+', '+0', '+90555123456', '+9055512345678', '05551234567x', '٠٥٥٥', '０５５５１２３４５６７', '+1 415 555\n2671', '055 5123 4567 8', '00']) {
    assert.equal(await tn(ham), null, String(ham));
  }
});

test('S5 0011 stratejisi: davet bekleyen telefonsuz yasak; dolu telefon bosaltilamaz; eski telefonsuz satir guncellenir', async () => {
  const e = () => `qa12-${Math.random().toString(36).slice(2)}@guvenlik.test`;
  await assert.rejects(k.m`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${e()}, NULL, 'Q', 'A', 'davet_bekliyor')`, /kullanici_davet_telefon/);
  await assert.rejects(k.m`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${e()}, '', 'Q', 'A', 'davet_bekliyor')`, /kullanici_davet_telefon/);
  const h = await k.kullaniciEkle({ roller: ['finans'] });
  await assert.rejects(k.m`UPDATE kimlik.kullanici SET telefon = NULL WHERE id = ${h.id}`, /bosaltilamaz/);
  await assert.rejects(k.m`UPDATE kimlik.kullanici SET telefon = 'xyz' WHERE id = ${h.id}`, /bosaltilamaz/);
  const eski = await k.kullaniciEkle({ roller: ['finans'], telefon: null });
  await k.m`UPDATE kimlik.kullanici SET durum='pasif', son_giris_at=now(), silindi_at=NULL WHERE id = ${eski.id}`;
  await k.m`UPDATE kimlik.kullanici SET durum='aktif' WHERE id = ${eski.id}`;
  await assert.rejects(k.m`UPDATE kimlik.kullanici SET durum='davet_bekliyor' WHERE id = ${eski.id}`, /kullanici_davet_telefon/);
});

test('B-49 (0016): telefonsuz yeni aktif hesap DB tarafindan reddedilir (K-2 istisnasi disinda)', async () => {
  const e = `qa12-${Math.random().toString(36).slice(2)}@guvenlik.test`;
  let eklendi = true;
  try { await k.m`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${e}, NULL, 'Q', 'A', 'aktif')`; } catch { eklendi = false; }
  assert.equal(eklendi, false, 'telefonsuz yeni aktif hesap DB tarafindan reddedilmeli');
});

test('B-50 (kapandi): asili saglayici giris istegini sonsuza dek tutmaz: SmsKodGonderici zaman asimi var, yanit 12 sn icinde', { timeout: 30000 }, async () => {
  await k.yenidenAc('asili');
  try {
    const h = await k.kullaniciEkle({ roller: ['finans'] });
    const sonuc = await Promise.race([
      k.giris(h.eposta, h.parola).then((r) => r.durum).catch(() => 'hata'),
      uyu(12000).then(() => 'asili'),
    ]);
    assert.notEqual(sonuc, 'asili', '12 sn sonra yanit yok');
  } finally {
    await k.yenidenAc('tamam');
  }
});

test('B-55 (K-2, P6-3): telefon tekil; kendi numarasi olmayan 13-17 ogrenci giris yapar, kod birincil veliye gider; velisiz/18 yas yapamaz', { timeout: 60000 }, async () => {
  const t = tel();
  const veli = await k.kullaniciEkle({ roller: ['veli'], telefon: t });
  await assert.rejects(k.kullaniciEkle({ roller: ['ogrenci'], telefon: t }), /kullanici_telefon_uq/);
  const [v] = await k.m`INSERT INTO kisi.veli (kullanici_id) VALUES (${veli.id}) RETURNING id`;
  const yil = new Date().getFullYear();
  const ogrenci = async (yas) => {
    const o = await k.kullaniciEkle({ roller: ['ogrenci'], telefon: null });
    const [p] = await k.m`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${o.id}, 'QA', 'Ogrenci', ${`${yil - yas}-01-01`}::date) RETURNING id`;
    return { ...o, profil: p.id };
  };
  const o = await ogrenci(15);
  await k.m`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v.id}, ${o.profil}, true)`;
  const once = await k.smsSay();
  const r = await k.giris(o.eposta, o.parola);
  assert.equal(r.durum, 200, 'K-2: telefonsuz 13-17 ogrencinin giris yolu olmali');
  assert.equal(await k.smsSay(), once + 1, 'kod veli numarasina bir SMS');
  assert.ok(!r.metin.includes(t.slice(-7)), 'veli numarasi yanitta');
  assert.ok(!JSON.stringify(await k.denetimler(o.id)).includes(t.slice(-7)), 'veli numarasi denetimde');

  const velisiz = await ogrenci(15);                        // bagsiz: hedef yok
  const yasli = await ogrenci(20);                          // 18+: veli hedef olamaz
  await k.m`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v.id}, ${yasli.profil}, true)`;
  const sms = await k.smsSay();
  for (const x of [velisiz, yasli]) {
    const y = await k.giris(x.eposta, x.parola);
    assert.equal(y.durum, 401);
  }
  assert.equal(await k.smsSay(), sms, 'hedefsiz hesaba SMS gitmemeli');
});

test('S6 SMS maliyeti: dogru parolayla tek IP den 15 dk da en cok 10 SMS (giris_hesap_ip)', { timeout: 60000 }, async () => {
  const h = await k.kullaniciEkle({ roller: ['finans'] });
  const once = await k.smsSay();
  const durumlar = [];
  for (let i = 0; i < 12; i++) durumlar.push((await k.giris(h.eposta, h.parola)).durum);
  assert.deepEqual(durumlar, [...Array(10).fill(200), 429, 429]);
  assert.equal(await k.smsSay(), once + 10);
});
