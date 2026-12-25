// Giris/oturum guvenlik testleri icin ortak kosum.
// - API, akademi_test_qa'ya bagli ve yalniz bu kosumun baslattigi sureç olarak calisir (127.0.0.1:3199).
// - Dosyalar paralel calissa da advisory lock ile sira sira ilerler (port ve sinir tablosu paylasildigi icin).
// - Parola, kod, belirtec ve baglanti adresi assert iletisine/ciktiya YAZILMAZ: karsilastirmalar boolean yapilir.
import { spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appUrl, migrateBaglan, semaHazir } from '../pg/yardimci.mjs';
import { parolaOzetle } from '../../apps/api/src/moduller/kimlik/parola.ts';

const BURASI = path.dirname(fileURLToPath(import.meta.url));
export const KOK = path.resolve(BURASI, '..', '..');
const API = path.join(KOK, 'apps', 'api');
export const TSX_LOADER = pathToFileURL(path.join(API, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href;
export const SERVER_TS = path.join(API, 'src', 'server.ts');
export const QA_SUNUCU_TS = path.join(BURASI, 'qa-sunucu.ts');
export const PORT = 3199;
export const ADRES = `http://127.0.0.1:${PORT}`;
const KILIT = 7201200;

export const sha256 = (m) => createHash('sha256').update(m, 'utf8').digest('hex');
export const uyu = (ms) => new Promise((c) => setTimeout(c, ms));
export const rastgele = (n = 8) => randomBytes(n).toString('hex');

export const ORTAK_PAROLA = randomBytes(18).toString('base64url');
const ortakOzet = parolaOzetle(ORTAK_PAROLA);

/** Alt surec ortami: bu kosumun verdigi disinda guvenlikle ilgili degisken miras alinmaz. */
export function temizOrtam(ek = {}) {
  const e = { ...process.env };
  for (const k of ['NODE_ENV', 'DATABASE_URL', 'TRUST_PROXY', 'WEB_ORIGIN', 'PORT', 'HOST', 'NODE_OPTIONS']) delete e[k];
  return { ...e, ...ek };
}

/** tsx yukleyicisiyle tek surec (cli ara sureci yok): kill gercekten API'yi kapatir. */
export function surecBaslat(betik, ortam, ekArgv = []) {
  const c = spawn(process.execPath, ['--no-warnings', '--import', TSX_LOADER, ...ekArgv, betik], {
    cwd: API, env: ortam, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const s = { c, cikti: '', hata: '', kod: undefined, bitti: null };
  c.stdout.setEncoding('utf8').on('data', (d) => { s.cikti += d; });
  c.stderr.setEncoding('utf8').on('data', (d) => { s.hata += d; });
  s.bitti = new Promise((coz) => c.on('exit', (kod) => { s.kod = kod; coz(kod); }));
  return s;
}

export async function dinliyorMu() {
  try { return (await fetch(`${ADRES}/saglik`, { signal: AbortSignal.timeout(500) })).ok; } catch { return false; }
}

/** Dinlemeye baslarsa true; once cikarsa false. */
export async function acilisBekle(s, ms = 20000) {
  const son = Date.now() + ms;
  while (Date.now() < son) {
    if (s.kod !== undefined) return false;
    if (await dinliyorMu()) return true;
    await uyu(100);
  }
  return false;
}

export class Kosum {
  constructor() { this.m = null; this.kilit = null; this.s = null; }

  /** @param {{qa?: boolean, ortam?: object}} sec qa: test rotali sunucu; yoksa gercek server.ts */
  async baslat(sec = {}) {
    this.kilit = migrateBaglan();
    await this.kilit`SELECT pg_advisory_lock(${KILIT})`;
    await semaHazir();
    this.m = migrateBaglan({ max: 2 });
    await this.sunucuAc(sec);
    return this;
  }

  async sunucuAc(sec = {}) {
    if (await dinliyorMu()) throw new Error('3199 portu dolu: baska bir API calisiyor');
    this.s = surecBaslat(sec.qa ? QA_SUNUCU_TS : SERVER_TS, temizOrtam({
      DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', ...sec.ortam,
    }));
    if (!(await acilisBekle(this.s))) throw new Error(`API acilmadi (cikis: ${this.s.kod})`);
  }

  async sunucuKapat() {
    if (!this.s) return;
    if (this.s.kod === undefined) { this.s.c.kill(); await this.s.bitti; }
    this.s = null;
  }

  async durdur() {
    await this.sunucuKapat();
    if (this.m) await this.m.end({ timeout: 5 });
    if (this.kilit) {
      await this.kilit`SELECT pg_advisory_unlock(${KILIT})`;
      await this.kilit.end({ timeout: 5 });
    }
  }

  /** Bu testin sinir sayaclari digerlerini etkilemesin. Yalniz akademi_test_qa. */
  async sinirlariSifirla() { await this.m`TRUNCATE kimlik.giris_siniri`; }

  async kullaniciEkle({ roller = ['ogrenci'], durum = 'aktif', parolasiz = false, silinmis = false, eposta, telefon = `905${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, rolBitti = false } = {}) { // karar 14: giris icin telefon gerekir; telefonsuz hesap icin null verin
    const e = eposta ?? `qa-${rastgele()}@guvenlik.test`;
    const ozet = parolasiz ? null : await ortakOzet;
    const ekle = (t) => t`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum, silindi_at)
      VALUES (${e}, ${telefon}, ${ozet}, 'QA', 'Guvenlik', ${durum}, ${silinmis ? new Date() : null}) RETURNING id`;
    // 0016 (B-49): telefonsuz AKTIF hesap uygulama yolundan acilamaz; ESKI satiri taklit icin tetikleyici yalniz bu eklemede kapatilir.
    const eskiTelefonsuz = (telefon === null || String(telefon).trim() === '') && durum === 'aktif';
    const [k] = eskiTelefonsuz
      ? await this.m.begin(async (t) => {
        await t`ALTER TABLE kimlik.kullanici DISABLE TRIGGER kullanici_telefon`;
        const r = await ekle(t);
        await t`ALTER TABLE kimlik.kullanici ENABLE TRIGGER kullanici_telefon`;
        return r;
      })
      : await ekle(this.m);
    for (const r of roller) {
      await this.m`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, bitis_at)
        VALUES (${k.id}, ${r}, ${rolBitti ? new Date(Date.now() - 1000) : null})`;
    }
    return { id: k.id, eposta: e, parola: ORTAK_PAROLA };
  }

  async cag(yol, { yontem = 'GET', govde, ham, baslik = {}, cerez, bearer } = {}) {
    const b = { ...baslik };
    if (govde !== undefined) { b['content-type'] ??= 'application/json'; }
    if (cerez) b.cookie = cerez;
    if (bearer) b.authorization = `Bearer ${bearer}`;
    const y = await fetch(`${ADRES}${yol}`, {
      method: yontem, headers: b, redirect: 'manual',
      ...(govde !== undefined ? { body: JSON.stringify(govde) } : ham !== undefined ? { body: ham } : {}),
    });
    const metin = await y.text();
    let veri = null;
    try { veri = JSON.parse(metin); } catch { /* govdesiz */ }
    return { durum: y.status, veri, metin, baslik: y.headers, cerezler: y.headers.getSetCookie() };
  }

  /** Sunucu gunlugunden bu kullanicinin SON gelistirme kodu (imlecten sonra). */
  async kodOku(kullaniciId, imlec = 0) {
    const son = Date.now() + 5000;
    while (Date.now() < son) {
      let bulunan;
      for (const satir of this.s.cikti.slice(imlec).split('\n')) {
        if (!satir.includes('gelistirmeKodu')) continue;
        try {
          const j = JSON.parse(satir);
          if (j.kullaniciId === kullaniciId && j.gelistirmeKodu) bulunan = j.gelistirmeKodu;
        } catch { /* yarim satir */ }
      }
      if (bulunan) return bulunan;
      await uyu(25);
    }
    throw new Error('gelistirme kodu gunlukte bulunamadi');
  }

  /** Parola adimi: { bilet, kod }. Basarisizsa assert firlatir. */
  async biletAl(k, baslik = {}) {
    const imlec = this.s.cikti.length;
    const r = await this.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: k.eposta, parola: k.parola }, baslik });
    if (r.durum !== 200) throw new Error(`giris basarisiz: ${r.durum} ${r.veri?.kod}`);
    return { bilet: r.veri.girisBileti, kod: await this.kodOku(k.id, imlec) };
  }

  /** Tam giris. web: {cerez, belirtec}; mobil: {belirtec}. */
  async girisYap(k, { mobil = false, baslik = {} } = {}) {
    const { bilet, kod } = await this.biletAl(k, baslik);
    const r = await this.cag('/oturum/kod', {
      yontem: 'POST', govde: { girisBileti: bilet, kod }, baslik: { ...baslik, ...(mobil ? { 'x-istemci': 'mobil' } : {}) },
    });
    if (r.durum !== 200) throw new Error(`kod basarisiz: ${r.durum} ${r.veri?.kod}`);
    if (mobil) return { belirtec: r.veri.belirtec, yanit: r };
    const belirtec = cerezDegeri(r.cerezler[0]);
    return { cerez: `akademi_oturum=${belirtec}`, belirtec, yanit: r };
  }

  denetimler(aktorId) {
    return this.m`SELECT eylem, aktor_id, nesne_tur, nesne_id, sonra, ip, cihaz, istek_id
      FROM sistem.denetim_kaydi WHERE aktor_id = ${aktorId} ORDER BY id`;
  }
}

export const cerezDegeri = (setCookie) => /^akademi_oturum=([^;]*)/.exec(setCookie ?? '')?.[1] ?? '';

/** Yanlis kod: gercek koddan farkli olmasi garanti. */
export const yanlisKod = (dogru, i = 0) => String((Number(dogru) + 1 + i) % 1_000_000).padStart(6, '0');

export const ortanca = (d) => {
  const s = [...d].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
