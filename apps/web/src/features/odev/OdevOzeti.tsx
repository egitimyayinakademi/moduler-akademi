import { Link } from "react-router";
import { useSorgu } from "../../shared/sorgu";
import { odevApi } from "./api";
import { gecikti, odevleriAyir, sonTarihMetni } from "./model";

/** Açılış sayfası için en yakın iki ödev. Ödev yoksa ya da yüklenemezse yer kaplamaz; tam liste kendi ekranında. */
export function OdevOzeti({ cocukId, yol }: { cocukId: string | null; yol: string }) {
  const s = useSorgu(`odevler?${cocukId ?? "kendi"}`, (x) => odevApi.liste(cocukId, x));
  const veri = s.eski ? undefined : s.veri;
  if (!veri) return null;
  const { bekleyen } = odevleriAyir(veri);
  if (bekleyen.length === 0) return null;
  return (
    <section className="od-ozet" aria-label="Yapılacak ödevler">
      <header><h2>Ödev</h2><Link to={yol} {...(cocukId ? { state: { cocukId } } : {})}>{bekleyen.length > 2 ? `Tümü (${bekleyen.length})` : "Ödevlere git"}</Link></header>
      <ul>
        {bekleyen.slice(0, 2).map((o) => (
          <li key={o.oturumId}>
            <strong>{o.kursAd}</strong>
            <p>{o.metin}</p>
            {o.sonTarih && <span className={gecikti(o, veri.bugun) ? "od-gec" : "soluk"}>{gecikti(o, veri.bugun) ? "Süresi geçti. " : ""}{sonTarihMetni(o.sonTarih)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
