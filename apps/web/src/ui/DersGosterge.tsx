import { DERS_DURUMLARI, durumBul, PLANLAMA_DEGISTI } from "../shared/durumSozlugu";

/** Ders oturumu durumu: zemin + simge + metin (`faz1/03` bölüm 0). Kod sunucudan gelir, ekran türetmez (L-18). */
export function DersDurumu({ durum, planDegisti }: { durum: string; planDegisti?: boolean }) {
  const b = durumBul(DERS_DURUMLARI, durum);
  return (
    <span className="ders-durum-kap">
      <span className={`ders-durumu ders-durumu-${durum}`}>
        <span aria-hidden="true">{b.simge}</span> {b.metin}
      </span>
      {planDegisti && (
        <span className="ders-durumu ders-durumu-min_eksik">
          <span aria-hidden="true">{PLANLAMA_DEGISTI.simge}</span> {PLANLAMA_DEGISTI.metin}
        </span>
      )}
    </span>
  );
}

/** Doluluk: "5/8" + çubuk. En az sayı altındaysa çubuk uyarı rengi alır, metin de söyler. */
export function Doluluk({ dolu, max, min }: { dolu: number; max: number; min?: number }) {
  const oran = max > 0 ? Math.min(100, Math.round((dolu / max) * 100)) : 0;
  const eksik = min !== undefined && dolu < min;
  const metin = `${dolu}/${max}`;
  return (
    <span className="doluluk" role="img" aria-label={`${max} kişilik, ${dolu} dolu${min !== undefined ? `, en az ${min}` : ""}`}>
      <span aria-hidden="true">{metin}</span>
      <span aria-hidden="true" className={eksik ? "doluluk-cubuk doluluk-eksik" : "doluluk-cubuk"}>
        <span style={{ width: `${oran}%` }} />
      </span>
    </span>
  );
}
