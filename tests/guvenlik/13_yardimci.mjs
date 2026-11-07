// 13_* testleri ortak kosumu. Yalniz akademi_test_qa. Parola, kod, belirtec, baglanti adresi assert iletisine yazilmaz.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appUrl } from '../pg/yardimci.mjs';
import { Kosum12, telefonUret, WEB, GEREKCE } from './12_yardimci.mjs';
import { acilisBekle, dinliyorMu, PORT, rastgele, surecBaslat, temizOrtam } from './yardimci.mjs';

const SUNUCU = path.join(path.dirname(fileURLToPath(import.meta.url)), '13_qa_sunucu.ts');
export { telefonUret, WEB, GEREKCE, rastgele };
export const YOK = '00000000-0000-4000-8000-000000000000';

export class Kosum13 extends Kosum12 {
  async sunucuAc(sec = {}) {
    if (await dinliyorMu()) throw new Error('3199 portu dolu: baska bir API calisiyor');
    this.s = surecBaslat(SUNUCU, temizOrtam({
      DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', ...sec.ortam,
    }));
    if (!(await acilisBekle(this.s, 40000))) throw new Error(`API acilmadi (cikis: ${this.s.kod})`);
  }

  async rotalar() { return (await this.cag('/qa13/rotalar')).veri.filter((r) => !r.yol.startsWith('/qa13/')); }

  /** Yeniden dogrulanmis personel. */
  async hazir(roller) {
    const s = await this.personel(roller);
    const r = await this.dogrula(s);
    if (r.durum !== 204) throw new Error(`yeniden dogrulama ${r.durum}`);
    return s;
  }

  async bransEkle(s, ad = `Qa Brans ${rastgele(4)}`) {
    const r = await this.y(s, '/branslar', 'POST', { ad });
    if (r.durum !== 201) throw new Error(`brans ${r.durum} ${r.veri?.kod}`);
    return r.veri.brans;
  }

  ogretmenVerisi(branslar, ek = {}) {
    return { adSoyad: 'Qa Ogretmen Deneme', eposta: `qa13-${rastgele()}@guvenlik.test`, telefon: telefonUret(), branslar, gerekce: GEREKCE, ...ek };
  }
}
