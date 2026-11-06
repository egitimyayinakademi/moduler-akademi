// 12_* testleri (Faz 0 son QA) ortak yardimcilari. Yalniz akademi_test_qa. Belirtec ve parola assert iletisine yazilmaz.
import { Kosum11, WEB } from './11_yardimci.mjs';
import { rastgele } from './yardimci.mjs';

export { WEB };
export const GEREKCE = 'QA deneme gerekcesi';
export const IZINSIZ_ROLLER = ['yonetici', 'finans', 'planlama', 'destek', 'ogretmen', 'ogrenci', 'veli'];

export const telefonUret = () => `+905${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
export const personelVerisi = (ek = {}) => ({
  adSoyad: 'Qa Personel Deneme', eposta: `qa12-${rastgele()}@guvenlik.test`, telefon: telefonUret(), roller: ['finans'], gerekce: GEREKCE, ...ek,
});

export class Kosum12 extends Kosum11 {
  /** Cerezli, X-Istemci basligi olan istek. */
  y(s, yol, yontem = 'GET', govde, baslik = {}) {
    return this.cag(yol, { yontem, govde, cerez: s?.cerez, baslik: { ...WEB, ...baslik } });
  }

  /** Giris yapmis ve yeniden dogrulanmis Super yonetici. */
  async superHazir(sec = {}) {
    const s = await this.personel(['super_yonetici'], sec);
    const r = await this.dogrula(s);
    if (r.durum !== 204) throw new Error(`yeniden dogrulama ${r.durum}`);
    return s;
  }

  /** Onceki testlerden kalan Super rollerini bitirir: son Super sayimi bu testin hesaplariyla yapilsin. */
  async superleriBitir() {
    await this.m`UPDATE kimlik.kullanici_rol SET bitis_at = clock_timestamp()
      WHERE rol_kod = 'super_yonetici' AND (bitis_at IS NULL OR bitis_at > clock_timestamp())`;
  }

  async davetliEkle(sup, ek = {}) {
    const veri = personelVerisi(ek);
    const r = await this.y(sup, '/personel', 'POST', veri);
    if (r.durum !== 201) throw new Error(`personel eklenemedi: ${r.durum} ${r.veri?.kod}`);
    return { id: r.veri.personel.id, eposta: veri.eposta, telefon: veri.telefon, belirtec: r.veri.davetBelirteci, surum: r.veri.personel.surum };
  }

  kabul(belirtec, parola, baslik = WEB) {
    return this.cag('/oturum/davet-kabul', { yontem: 'POST', govde: { belirtec, parola }, baslik });
  }

  async hesap(id) {
    const [r] = await this.m`SELECT durum, surum, parola_hash, telefon, eposta, silindi_at FROM kimlik.kullanici WHERE id = ${id}`;
    return r;
  }

  async roller(id) {
    return (await this.m`SELECT rol_kod FROM kimlik.kullanici_rol WHERE kullanici_id = ${id} AND (bitis_at IS NULL OR bitis_at > clock_timestamp()) ORDER BY rol_kod`).map((r) => r.rol_kod);
  }

  /** Bu nesne kimligine yazilan denetim satirlari. */
  nesneDenetimi(id) {
    return this.m`SELECT id::text AS id, eylem, aktor_id, aktor_rol, once, sonra, gerekce, ip, cihaz FROM sistem.denetim_kaydi WHERE nesne_id = ${id} ORDER BY id`;
  }

  /** Verilen turde verilmemis (bekleyen) kilit gorunene kadar bekler. pg_stat_activity baska rolun sorgusunu gizler; pg_locks herkese acik. */
  async kilitBekleyeni(tur, ms = 8000) {
    const son = Date.now() + ms;
    while (Date.now() < son) {
      const [r] = await this.m`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND locktype = ${tur}`;
      if (r.n > 0) return true;
      await new Promise((c) => setTimeout(c, 25));
    }
    return false;
  }
}
