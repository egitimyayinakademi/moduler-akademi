// 11_* testlerinin ortak kosumu: Kosum + 11_qa_sunucu.ts (gercek PG idempotency deposu ile).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appUrl } from '../pg/yardimci.mjs';
import { acilisBekle, dinliyorMu, Kosum, ORTAK_PAROLA, PORT, surecBaslat, temizOrtam, rastgele } from './yardimci.mjs';

const SUNUCU = path.join(path.dirname(fileURLToPath(import.meta.url)), '11_qa_sunucu.ts');
export const WEB = { 'x-istemci': 'web' };
export const IPTAL = 'iptal.ucretsiz_sure_saat';
export const KONTROL = 'min_katilimci.kontrol_saat';
export const VARSAYILAN = {
  'iptal.ucretsiz_sure_saat': 6, 'telafi.gecerlilik_gun': 60, 'min_katilimci.kontrol_saat': 24,
  'katilim.girme_sure_saat': 24, 'hak.bitis_bildirim_gun': [7, 1], 'hatirlatma.saat': [24, 1],
};
export const TUM_ROLLER = ['super_yonetici', 'yonetici', 'finans', 'planlama', 'destek', 'ogretmen', 'ogrenci', 'veli'];

export class Kosum11 extends Kosum {
  async sunucuAc(sec = {}) {
    if (await dinliyorMu()) throw new Error('3199 portu dolu: baska bir API calisiyor');
    this.s = surecBaslat(SUNUCU, temizOrtam({
      DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', ...sec.ortam,
    }));
    if (!(await acilisBekle(this.s))) throw new Error(`API acilmadi (cikis: ${this.s.kod})`);
  }

  async personel(roller = ['yonetici'], sec = {}) {
    const u = await this.kullaniciEkle({ roller, ...sec });
    const s = await this.girisYap(u);
    return { ...u, ...s };
  }

  dogrula(s, parola = ORTAK_PAROLA) {
    return this.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: s.cerez, baslik: WEB, govde: { parola } });
  }

  put(s, anahtar, govde, ek = {}) {
    return this.cag(`/ayarlar/${anahtar}`, { yontem: 'PUT', cerez: s.cerez, baslik: { ...WEB, ...ek }, govde });
  }

  csv(s, ham, icerik = 'text/csv') {
    return this.cag('/ice-aktarim/ogrenci/on-izleme', { yontem: 'POST', cerez: s?.cerez, baslik: { ...WEB, 'content-type': icerik }, ham });
  }

  async ayarSifirla() {
    for (const [a, d] of Object.entries(VARSAYILAN)) {
      await this.m`UPDATE sistem.ayar SET deger = ${this.m.json(d)}, surum = 1, guncelleyen_id = NULL WHERE anahtar = ${a}`;
    }
  }

  async ayarDurumu() {
    return Object.fromEntries((await this.m`SELECT anahtar, deger, surum FROM sistem.ayar`).map((r) => [r.anahtar, { deger: r.deger, surum: r.surum }]));
  }

  /** PLAN matrisine dokunmadan izin verir; rolSil ile geri alinir. Yalniz akademi_test_qa. */
  async testRolu(izin) {
    const kod = `qa11_${rastgele(4)}`;
    await this.m`INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES (${kod}, 'QA 11', 'yonetici', false)`;
    await this.m`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES (${kod}, ${izin})`;
    return kod;
  }

  async rolSil(kod) {
    await this.m`DELETE FROM kimlik.rol_izin WHERE rol_kod = ${kod}`;
    await this.m`DELETE FROM kimlik.kullanici_rol WHERE rol_kod = ${kod}`;
    await this.m`DELETE FROM kimlik.rol WHERE kod = ${kod}`;
  }

  /** Sunucu ciktisi: tum gunluk metni. Assert icinde icerik yazdirilmaz. */
  gunluk() { return `${this.s?.cikti ?? ''}${this.s?.hata ?? ''}`; }
}
