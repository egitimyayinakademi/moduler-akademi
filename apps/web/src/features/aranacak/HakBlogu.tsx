import { hakKirilimMetni, type HakKirilimi } from "@akademi/shared";
import { hakTonu } from "../../shared/hak";
import { kisaTarihYaz } from "../../shared/tarih";
import { PaketIste } from "./ortak";

interface Ozellikler {
  kalan: number;
  telafi?: number;
  bitisAt: string | null;
  /** `bitisAt` günü süresi dolacak ders: toplamın hepsi yanacak sanılmasın. */
  biten: number;
  /** Hangi derste geçtiği: branş ve tür. */
  haklar?: readonly HakKirilimi[];
  /** Yeni paket isteyebiliyorsa düğme, hak azalınca kendiliğinden görünür. */
  iste: boolean;
  cocukId?: string;
  tam?: boolean;
}

/** "Matematik, grup: 5". Hak yanlış derste kullanılmaya çalışılmasın diye her yerde aynı yazılır. */
export function HakDokumu({ haklar }: { haklar: readonly HakKirilimi[] }) {
  if (haklar.length === 0) return null;
  return <ul className="hb-dokum" aria-label="Hakların geçtiği dersler">{haklar.map((h) => <li key={`${h.bransAd}|${h.dersTuru}`}><span>{hakKirilimMetni(h)}</span> <strong>{h.adet}</strong></li>)}</ul>;
}

/** Kalan ders sayacı: öğrenci ve veli aynı sayıyı, aynı renkle görür. Yeşil yeterli, sarı azaldı, pembe bitti; sayı ve metin rengi tekrar eder. */
export function HakBlogu({ kalan, telafi = 0, bitisAt, biten, haklar = [], iste, cocukId, tam }: Ozellikler) {
  const toplam = kalan + telafi;
  const ton = hakTonu(toplam, bitisAt, new Date());
  return (
    <section className={`hb-blok hb-${ton}`} aria-label="Kalan ders hakkı">
      <p className="hb-sayi"><strong>{toplam}</strong> <span>ders hakkı</span></p>
      {toplam === 0 ? <p>Kullanılabilir ders hakkı yok.</p> : (
        <p>{telafi > 0 && `${telafi} tanesi telafi. `}{bitisAt && `${biten >= toplam ? "Süresi" : `${biten} dersin süresi`} ${kisaTarihYaz(bitisAt)} günü doluyor.`}</p>
      )}
      <HakDokumu haklar={haklar} />
      {iste && ton !== "ok" && <PaketIste {...(cocukId ? { cocukId } : {})} {...(tam ? { tam } : {})} />}
    </section>
  );
}
