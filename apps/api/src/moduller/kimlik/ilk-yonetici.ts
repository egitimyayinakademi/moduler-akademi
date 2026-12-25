import { adSoyadAyir, adSoyadSemasi, parolaPolitikaIhlali, telefonNormalize } from "@akademi/shared";
import type { Sql } from "../../cekirdek/db";
import { gonderilebilirEpostaMi } from "./kod-gonderici";
import { epostaNormalizeEt } from "./kullanici-depo";
import { parolaOzetle } from "./parola";

/** pg_advisory_xact_lock anahtarı: eşzamanlı iki açılışın ikisi de "Süper yok" görüp iki hesap açmasın. migrate.mjs'in anahtarından (7_201_105) farklıdır. */
const KILIT_ANAHTARI = 7_201_106;

export type IlkYoneticiHataKodu = "ZATEN_VAR" | "EPOSTA_GECERSIZ" | "AD_GECERSIZ" | "TELEFON_GECERSIZ" | "PAROLA_KURALI" | "EPOSTA_KULLANIMDA" | "TELEFON_KULLANIMDA";

/** Betiğe gösterilecek ayrıntısız hata: mesajda parola, e-posta veya telefon taşınmaz. */
export class IlkYoneticiHatasi extends Error {
  constructor(readonly kod: IlkYoneticiHataKodu, ileti: string) {
    super(ileti);
    this.name = "IlkYoneticiHatasi";
  }
}

export interface IlkYoneticiGirdisi {
  eposta: string;
  /** "Ad Soyad": son sözcük soyad. */
  adSoyad: string;
  telefon: string;
  parola: string;
}

/**
 * Üretimde ilk Süper yöneticiyi açar (QA B-53). Yalnız sistemde HİÇ aktif Süper yönetici yokken çalışır; sonrası için personel
 * eklemek zaten bir Süper ister. Tek işlemdir: hesap, rol ve denetim kaydı birlikte yazılır ya da hiçbiri yazılmaz.
 * Parola yalnız bellekte tutulur ve scrypt özeti olarak saklanır; denetim kaydında e-posta, telefon ve parola yoktur, yalnız hesap kimliği.
 */
export async function ilkYoneticiOlustur(
  sql: Sql,
  g: IlkYoneticiGirdisi,
  ozetle: (parola: string) => Promise<string> = parolaOzetle,
): Promise<{ id: string }> {
  const eposta = epostaNormalizeEt(g.eposta);
  // Kod bu adrese gideceği için gönderilebilir olmalı (e-posta kanalı, karar 46).
  if (!gonderilebilirEpostaMi(eposta)) throw new IlkYoneticiHatasi("EPOSTA_GECERSIZ", "E-posta adresi geçerli değil.");
  const ad = adSoyadSemasi.safeParse(g.adSoyad);
  if (!ad.success) throw new IlkYoneticiHatasi("AD_GECERSIZ", "Ad ve soyad gerekli (en az iki sözcük, görünmez karakter yok).");
  const { ad: adi, soyad } = adSoyadAyir(ad.data);
  const telefon = telefonNormalize(g.telefon);
  if (!telefon) throw new IlkYoneticiHatasi("TELEFON_GECERSIZ", "Telefon geçerli değil (Türkiye cep numarası ya da + ile uluslararası).");
  const ihlal = parolaPolitikaIhlali(g.parola, eposta);
  if (ihlal) {
    throw new IlkYoneticiHatasi("PAROLA_KURALI", ihlal === "PAROLA_COK_KISA" ? "Parola en az 10 karakter olmalı." : "Parola e-postayı ya da yerel bölümünü içeremez.");
  }
  const ozet = await ozetle(g.parola);

  try {
    return await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(${KILIT_ANAHTARI})`;
      const [var_] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n
          FROM kimlik.kullanici_rol r JOIN kimlik.kullanici k ON k.id = r.kullanici_id
         WHERE r.rol_kod = 'super_yonetici' AND (r.bitis_at IS NULL OR r.bitis_at > now()) AND k.durum = 'aktif' AND k.silindi_at IS NULL`;
      if (var_!.n > 0) throw new IlkYoneticiHatasi("ZATEN_VAR", "Sistemde zaten aktif bir Süper yönetici var; bu betik yalnız ilk açılış içindir.");
      const [k] = await tx<{ id: string }[]>`
        INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
        VALUES (${eposta}, ${telefon}, ${ozet}, ${adi}, ${soyad}, 'aktif') RETURNING id`;
      await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, 'super_yonetici')`;
      await tx`
        INSERT INTO sistem.denetim_kaydi (aktor_id, aktor_rol, eylem, nesne_tur, nesne_id, sonra, gerekce)
        VALUES (NULL, NULL, 'sistem.ilk_super_olusturuldu', 'kullanici', ${k!.id}, ${tx.json({ rol: "super_yonetici" })}, 'Üretimde ilk Süper yönetici açılışı (QA B-53)')`;
      return { id: k!.id };
    });
  } catch (e) {
    if (e instanceof IlkYoneticiHatasi) throw e;
    // Tekillik ihlali: hangi sütun olduğu kısıt adından anlaşılır; değer (e-posta/telefon) hataya taşınmaz.
    const durum = e as { code?: string; constraint_name?: string };
    if (durum.code === "23505") {
      throw durum.constraint_name?.includes("telefon")
        ? new IlkYoneticiHatasi("TELEFON_KULLANIMDA", "Bu telefon başka bir hesapta kayıtlı.")
        : new IlkYoneticiHatasi("EPOSTA_KULLANIMDA", "Bu e-posta başka bir hesapta kayıtlı.");
    }
    throw e;
  }
}
