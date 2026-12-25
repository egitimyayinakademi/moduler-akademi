import { DENETIM_LIMIT_VARSAYILAN, denetimSorguSemasi, UygulamaHatasi, type DenetimAyrinti, type DenetimSatiri } from "@akademi/shared";
import type { Depolar } from "../../depolar";
import type { DenetimOkumaKaydi } from "./tipler";

const IMLEC_BICIMI = /^[1-9]\d{0,18}$/;
const BIGINT_EN_COK = 9223372036854775807n;

/** Opak imleç: istemci içeriğine güvenmez, yalnız geri gönderir. */
export function imlecUret(id: string): string {
  return Buffer.from(`v1:${id}`, "utf8").toString("base64url");
}

/** Geçersizse null. Sonuç, PostgreSQL bigint aralığında bir ondalık sayı metnidir (aşım sorguda 500 olmasın). */
export function imlecCoz(imlec: string): string | null {
  const metin = Buffer.from(imlec, "base64url").toString("utf8");
  if (!metin.startsWith("v1:")) return null;
  const id = metin.slice(3);
  if (!IMLEC_BICIMI.test(id) || BigInt(id) > BIGINT_EN_COK) return null;
  return id;
}

const KISA_KOD = /^[a-z0-9_]{1,40}$/;
const tamSayiMi = (v: unknown): v is number => Number.isInteger(v);
const degerMi = (v: unknown) => tamSayiMi(v) || (Array.isArray(v) && v.every(tamSayiMi));
const nesneMi = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const kodListesiMi = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string" && KISA_KOD.test(x));

/**
 * Yanıttaki tek "serbest" alan. İzin listesi: yalnız bilinen eylemlerden, yalnız bilinen ve biçimi denetlenen alanlar.
 * IP, cihaz, gerekçe, e-posta özeti ve ham once/sonra hiçbir koşulda buraya girmez. Bilinmeyen eylem: null.
 */
export function denetimOzeti(k: Pick<DenetimOkumaKaydi, "eylem" | "nesneId" | "once" | "sonra">): string | null {
  const { once, sonra } = k;
  if (k.eylem === "ayar.guncellendi") {
    if (!nesneMi(once) || !nesneMi(sonra) || !degerMi(once.deger) || !degerMi(sonra.deger)) return null;
    return `${JSON.stringify(once.deger)} -> ${JSON.stringify(sonra.deger)}`;
  }
  if (k.eylem === "ice_aktarim.on_izleme") {
    if (!nesneMi(sonra) || !tamSayiMi(sonra.toplam) || !tamSayiMi(sonra.gecerli) || !tamSayiMi(sonra.hatali)) return null;
    return `toplam=${sonra.toplam} gecerli=${sonra.gecerli} hatali=${sonra.hatali}`;
  }
  if (k.eylem === "personel.roller_degisti") {
    if (!nesneMi(once) || !nesneMi(sonra) || !kodListesiMi(once.roller) || !kodListesiMi(sonra.roller)) return null;
    return `${once.roller.join(",")} -> ${sonra.roller.join(",")}`;
  }
  if (k.eylem.startsWith("personel.") && nesneMi(sonra)) {
    const parcalar = typeof sonra.durum === "string" && KISA_KOD.test(sonra.durum) ? [`durum=${sonra.durum}`] : [];
    if (kodListesiMi(sonra.roller)) parcalar.push(`roller=${sonra.roller.join(",")}`);
    return parcalar.length ? parcalar.join(" ") : null;
  }
  if (/^(brans|kurs|ogretmen)\./.test(k.eylem) && nesneMi(sonra)) {
    const parcalar = typeof sonra.durum === "string" && KISA_KOD.test(sonra.durum) ? [`durum=${sonra.durum}`] : [];
    if (kodListesiMi(sonra.roller)) parcalar.push(`roller=${sonra.roller.join(",")}`);
    if (kodListesiMi(sonra.degisen)) parcalar.push(`degisen=${sonra.degisen.join(",")}`);
    return parcalar.length ? parcalar.join(" ") : null;
  }
  if (k.eylem.startsWith("oturum.") && nesneMi(sonra)) {
    const parcalar = (["neden", "kapsam"] as const).flatMap((a) => {
      const v = sonra[a];
      return typeof v === "string" && KISA_KOD.test(v) ? [`${a}=${v}`] : [];
    });
    return parcalar.length ? parcalar.join(" ") : null;
  }
  return null;
}

export class DenetimServisi {
  constructor(private readonly d: Pick<Depolar, "denetim">) {}

  /** En yeniden eskiye, id üzerinde imleçli. Bitiş hariç, başlangıç dahil. */
  async listele(sorgu: unknown): Promise<{ kayitlar: DenetimSatiri[]; sonrakiImlec: string | null }> {
    const q = denetimSorguSemasi.parse(sorgu);
    const baslangic = q.baslangic ? new Date(q.baslangic) : undefined;
    const bitis = q.bitis ? new Date(q.bitis) : undefined;
    if (baslangic && bitis && baslangic > bitis) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["baslangic", "bitis"] });
    const onceId = q.imlec ? imlecCoz(q.imlec) : undefined;
    if (onceId === null) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["imlec"] });

    const limit = q.limit ?? DENETIM_LIMIT_VARSAYILAN;
    const satirlar = await this.d.denetim.listele({
      eylem: q.eylem, nesneTur: q.nesne, aktorId: q.aktor, baslangic, bitis, onceId, adet: limit + 1,
    });
    const sayfa = satirlar.slice(0, limit);
    return {
      kayitlar: sayfa.map((k) => ({
        id: k.id, zaman: k.zaman.toISOString(), eylem: k.eylem, aktorAd: k.aktorAd,
        nesneTur: k.nesneTur, nesneId: k.nesneId, ozet: denetimOzeti(k),
      })),
      sonrakiImlec: satirlar.length > limit ? imlecUret(sayfa.at(-1)!.id) : null,
    };
  }

  /** Biçimsiz ya da bigint dışı kimlik sorguya gitmez: bilinmeyen kayıtla aynı 404. */
  async ayrinti(id: string): Promise<DenetimAyrinti> {
    if (!IMLEC_BICIMI.test(id) || BigInt(id) > BIGINT_EN_COK) throw new UygulamaHatasi("BULUNAMADI", {});
    const k = await this.d.denetim.bul(id);
    if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
    return {
      id: k.id, zaman: k.zaman.toISOString(), eylem: k.eylem, aktorAd: k.aktorAd,
      nesneTur: k.nesneTur, nesneId: k.nesneId, ozet: denetimOzeti(k), gerekce: k.gerekce,
    };
  }
}
