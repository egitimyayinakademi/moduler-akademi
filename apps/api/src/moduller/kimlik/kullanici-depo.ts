import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { KullaniciDeposu, KullaniciKaydi } from "./tipler";
import type { HesapProfili } from "@akademi/shared";

/** NFC + kenarlardaki boşluk + dilden bağımsız küçük harf (Türkçe I/İ tuzağı yok). */
export function epostaNormalizeEt(eposta: string): string {
  return eposta.normalize("NFC").trim().toLowerCase();
}

export class PgKullaniciDeposu implements KullaniciDeposu {
  constructor(private readonly sql: Sql) {}

  async epostaIleBul(eposta: string, baglam?: Baglam): Promise<KullaniciKaydi | null> {
    const e = epostaNormalizeEt(eposta);
    const [k] = await (baglam ?? this.sql)<{
      id: string; eposta: string | null; ad: string; soyad: string; telefon: string | null;
      durum: KullaniciKaydi["durum"]; parola_hash: string | null; roller: string[];
    }[]>`
      SELECT k.id, k.eposta, k.ad, k.soyad, k.telefon, k.durum, k.parola_hash,
             COALESCE(array_agg(r.rol_kod ORDER BY r.rol_kod) FILTER (WHERE r.rol_kod IS NOT NULL), '{}') AS roller
      FROM kimlik.kullanici k
      LEFT JOIN kimlik.kullanici_rol r
        ON r.kullanici_id = k.id AND (r.bitis_at IS NULL OR r.bitis_at > now())
      WHERE lower(k.eposta) = ${e} AND k.silindi_at IS NULL
      GROUP BY k.id`;
    return k ? { id: k.id, eposta: k.eposta, ad: k.ad, soyad: k.soyad, telefon: k.telefon, durum: k.durum, parolaHash: k.parola_hash, roller: k.roller } : null;
  }

  async profil(id: string): Promise<HesapProfili | null> {
    const [k] = await this.sql<{ ad: string; soyad: string; eposta: string | null; telefon: string | null }[]>`
      SELECT ad, soyad, eposta, telefon FROM kimlik.kullanici WHERE id = ${id} AND silindi_at IS NULL`;
    return k ? { adSoyad: `${k.ad} ${k.soyad}`.trim(), eposta: k.eposta, telefon: k.telefon } : null;
  }
}
