import { iletimAdresiGecerli } from "@akademi/shared";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { IsGunlugu } from "../../cekirdek/gunluk";
import type { EpostaKanali } from "./kanal-ayari";
import { pushGonder, type VapidKimligi } from "./push";
import { abonelikOldu, teslimAl, teslimBitir, teslimTemizle } from "./teslim-depo";
import type { TeslimKanali, TeslimKaydi } from "./tipler";

const TUR_SINIRI = 100;
const PARALEL = 10;

async function sinirliKos<T>(isler: readonly T[], n: number, f: (x: T) => Promise<void>): Promise<void> {
  const kuyruk = [...isler];
  await Promise.all(Array.from({ length: Math.min(n, kuyruk.length) }, async () => { for (let x = kuyruk.shift(); x !== undefined; x = kuyruk.shift()) await f(x); }));
}

export interface IletimSonucu { gonderilen: number; basarisiz: number }

/**
 * Dış bildirim iletimi (0040), worker'da dakikada bir. Hangi bildirimin kime gideceğine veritabanı karar verir (`bildirim.teslim_al`: geçerli oturum, tercih, okunmamış,
 * son 2 saat); burada yalnız gönderilir. Bağlantı aktörsüzdür. Günlüğe adres, ad ya da metin yazılmaz.
 */
export class IletimServisi {
  constructor(private readonly sql: Sql, private readonly push: VapidKimligi | null, private readonly eposta: EpostaKanali | null, private readonly gunluk?: IsGunlugu, private readonly getir: typeof fetch = fetch) {}

  get acik(): boolean { return this.push !== null || this.eposta !== null; }

  async calistir(): Promise<IletimSonucu> {
    const s: IletimSonucu = { gonderilen: 0, basarisiz: 0 };
    if (this.push) await this.kanal("push", (k) => this.pushIlet(k), PARALEL, s);
    // SMTP sunucusunu yormamak için e-posta daha az paralel gider.
    if (this.eposta) await this.kanal("eposta", (k) => this.epostaIlet(k), 3, s);
    return s;
  }

  async temizle(): Promise<number> {
    return teslimTemizle(this.sql);
  }

  private async kanal(ad: TeslimKanali, ilet: (k: TeslimKaydi) => Promise<boolean>, paralel: number, s: IletimSonucu): Promise<void> {
    const rows = await teslimAl(ad, TUR_SINIRI, this.sql);
    await sinirliKos(rows, paralel, async (r) => {
      let tamam = false;
      try {
        tamam = await ilet(r);
      } catch (e) {
        // Hata nesnesinin tamamı yazılmaz: SMTP hatası alıcı adresini taşır.
        this.gunluk?.error({ hata: e instanceof Error ? e.name : "bilinmiyor", kod: (e as { code?: unknown } | null)?.code ?? null, kanal: ad }, "bildirim iletilemedi");
      }
      if (tamam) s.gonderilen += 1; else s.basarisiz += 1;
      await teslimBitir(r.bildirimId, ad, tamam, this.sql);
    });
  }

  /** En az bir cihaz aldıysa tamam sayılır: yeniden denemede aynı bildirim o cihaza ikinci kez gitmesin. Bütün cihazlar kalkmışsa da iş bitmiştir. */
  private async pushIlet(k: TeslimKaydi): Promise<boolean> {
    let alan = 0; let tekrar = 0;
    for (const a of k.abonelikler) {
      if (!iletimAdresiGecerli(a.adres)) continue;
      const sonuc = await pushGonder(this.push!, a, { b: k.baslik, m: k.metin, y: k.hedefYol, i: k.bildirimId }, this.getir).catch(() => "tekrar" as const);
      if (sonuc === "tamam") alan += 1;
      else if (sonuc === "oldu") await abonelikOldu(a.id, this.sql);
      else tekrar += 1;
    }
    return alan > 0 || tekrar === 0;
  }

  private async epostaIlet(k: TeslimKaydi): Promise<boolean> {
    if (!k.eposta) return true;
    const adres = this.eposta!.adres;
    await this.eposta!.saglayici.gonder(k.eposta, k.baslik, [k.metin, "", ...(k.hedefYol ? [`Ayrıntı: ${adres}${k.hedefYol}`, ""] : []), `Bu e-postaları almak istemiyorsanız ${adres}/bildirimler ekranından kapatabilirsiniz.`].join("\n"));
    return true;
  }
}
