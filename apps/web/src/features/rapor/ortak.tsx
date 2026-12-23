import { Bos, Girdi, Hata, Segment, Yukleniyor } from "../../ui";
import { HakedisGovdesi } from "../hakedis";
import { useRapor } from "./hooks";
import { HAZIR_METNI, gunYazi, paraYaz, yontemMetni, type Hazir, type RaporTuru } from "./model";

const TUR_METNI: Record<RaporTuru, string> = { ders: "Dersler", finans: "Tahsilat", hakedis: "Hakediş" };

export function TurSecimi({ tam }: { tam?: boolean }) {
  const k = useRapor();
  if (k.turler.length < 2 || !k.tur) return null;
  return <Segment etiket="Rapor" secenekler={k.turler.map((t) => ({ deger: t, metin: TUR_METNI[t] }))} deger={k.tur} degistir={k.tureGit} {...(tam ? { tam } : {})} />;
}

/** Hazır aralıklar + elle tarih. Web yan yana, mobil alt alta (sınıf `tam`). */
export function AralikSecimi({ tam }: { tam?: boolean }) {
  const k = useRapor();
  return (
    <div className={`rp-aralik${tam ? " rp-tam" : ""}`}>
      <Segment<Hazir | "ozel"> etiket="Tarih aralığı" secenekler={[...HAZIR_METNI, { deger: "ozel", metin: "Özel" }]} deger={k.hazir ?? "ozel"} degistir={(d) => (d === "ozel" ? k.aralikYaz(k.aralik.bas, k.aralik.bit) : k.hazirSec(d))} {...(tam ? { tam } : {})} />
      {k.hazir === null && (
        <div className="rp-tarihler">
          <Girdi etiket="Başlangıç" type="date" value={k.aralik.bas} onChange={(e) => k.aralikYaz(e.target.value, k.aralik.bit)} />
          <Girdi etiket="Bitiş" type="date" value={k.aralik.bit} onChange={(e) => k.aralikYaz(k.aralik.bas, e.target.value)} />
        </div>
      )}
      {!k.gecerli && <p role="alert" className="sonuc sonuc-hata">Tarih aralığı geçersiz: bitiş başlangıçtan önce olamaz ve en çok 92 gün seçilebilir.</p>}
    </div>
  );
}

function Rakam({ ad, deger }: { ad: string; deger: string | number }) {
  return <div className="rp-rakam"><dt className="soluk">{ad}</dt><dd>{deger}</dd></div>;
}

/** Rapor gövdesi: yükleme/hata/boş durum + özet rakamlar + günlük döküm. `tam`: mobil (satır listesi), değilse web (tablo). */
export function RaporGovdesi({ tam }: { tam?: boolean }) {
  const k = useRapor();
  if (!k.tur) return <Bos baslik="Rapor yok">Bu hesabın görebileceği bir rapor tanımlı değil.</Bos>;
  if (!k.gecerli) return null;
  if (k.tur === "hakedis") return <HakedisGovdesi bas={k.aralik.bas} bit={k.aralik.bit} tam={!!tam} />;
  const s = k.tur === "ders" ? k.ders : k.finans;
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>{k.cevrimici ? "Rapor yüklenemedi." : "Bağlantı yok. Rapor bağlanınca görünür."}</Hata>;
  if (k.tur === "ders" && k.ders.veri) return <DersGovdesi tam={!!tam} />;
  if (k.tur === "finans" && k.finans.veri) return <FinansGovdesi tam={!!tam} />;
  return null;
}

function DersGovdesi({ tam }: { tam: boolean }) {
  const r = useRapor().ders.veri!;
  const t = r.toplam;
  const bos = t.planli + t.tamamlanan + t.iptal === 0;
  return (
    <div className="rp-govde">
      <dl className="rp-ozet" aria-label="Ders özeti">
        <Rakam ad="Planlı" deger={t.planli} />
        <Rakam ad="Tamamlanan" deger={t.tamamlanan} />
        <Rakam ad="İptal" deger={t.iptal} />
        <Rakam ad="Randevu" deger={t.randevu} />
      </dl>
      {t.minKatilimciIptali > 0 && <p className="soluk">{t.minKatilimciIptali} ders minimum katılımcı sayısına ulaşılmadığı için iptal edildi.</p>}
      {bos ? <Bos baslik="Bu aralıkta ders yok">Başka bir tarih aralığı seçin.</Bos> : (
        <>
          <Gunluk tam={tam} baslik="Günlük" sutunlar={["Planlı", "Tamamlanan", "İptal", "Randevu"]} satirlar={r.gunler.filter((g) => g.planli + g.tamamlanan + g.iptal > 0).map((g) => ({ gun: g.gun, degerler: [g.planli, g.tamamlanan, g.iptal, g.randevu] }))} />
          {r.ogretmenler.length > 0 && (
            <section aria-label="Öğretmenlere göre">
              <h2 className="rp-alt">Öğretmenlere göre</h2>
              <ul className="rp-liste">
                {r.ogretmenler.map((o) => <li key={o.ogretmenId}><span>{o.ad}</span><span className="soluk">{o.planli} planlı · {o.tamamlanan} tamamlanan · {o.iptal} iptal</span></li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function FinansGovdesi({ tam }: { tam: boolean }) {
  const r = useRapor().finans.veri!;
  return (
    <div className="rp-govde">
      <dl className="rp-ozet" aria-label="Tahsilat özeti">
        <Rakam ad="Tahsilat" deger={paraYaz(r.tahsilat.kurus)} />
        <Rakam ad="İade" deger={r.iade.adet === 0 ? "Yok" : paraYaz(r.iade.kurus)} />
        <Rakam ad="Net" deger={paraYaz(r.netKurus)} />
        <Rakam ad="Bekleyen" deger={r.bekleyen.adet === 0 ? "Yok" : `${r.bekleyen.adet} · ${paraYaz(r.bekleyen.kurus)}`} />
      </dl>
      <p className="soluk">Tahsilat {r.tahsilat.adet} onaylı ödemenin toplamıdır. İade, aralıkta tamamlanan para iadeleridir; daha önce alınmış bir ödemeye ait olabilir. Bekleyen, aralıktan bağımsız şu an karar bekleyen ödemelerdir.</p>
      {r.tahsilat.adet + r.iade.adet === 0 ? <Bos baslik="Bu aralıkta tahsilat yok">Başka bir tarih aralığı seçin.</Bos> : (
        <>
          <Gunluk tam={tam} baslik="Günlük" sutunlar={["Ödeme", "Tutar", "İade"]} satirlar={r.gunler.filter((g) => g.adet + g.iadeAdet > 0).map((g) => ({ gun: g.gun, degerler: [g.adet, paraYaz(g.kurus), g.iadeAdet === 0 ? null : paraYaz(g.iadeKurus)] }))} />
          {r.yontemler.length > 0 && (
            <section aria-label="Yönteme göre">
              <h2 className="rp-alt">Yönteme göre</h2>
              <ul className="rp-liste">{r.yontemler.map((y) => <li key={y.yontem}><span>{yontemMetni(y.yontem)}</span><span className="soluk">{y.adet} ödeme · {paraYaz(y.kurus)}</span></li>)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Günlük döküm. Web: sade tablo. Mobil: tarih + özet satırı (yatay kaydırma yok). null değer: webde çizgi, mobilde yazılmaz. */
function Gunluk({ tam, baslik, sutunlar, satirlar }: { tam: boolean; baslik: string; sutunlar: string[]; satirlar: { gun: string; degerler: (string | number | null)[] }[] }) {
  if (tam) {
    return (
      <section aria-label={baslik}>
        <h2 className="rp-alt">{baslik}</h2>
        <ul className="rp-liste">{satirlar.map((s) => <li key={s.gun}><span>{gunYazi(s.gun)}</span><span className="soluk">{s.degerler.flatMap((d, i) => (d === null ? [] : [`${d} ${sutunlar[i]!.toLocaleLowerCase("tr")}`])).join(" · ")}</span></li>)}</ul>
      </section>
    );
  }
  return (
    <section aria-label={baslik}>
      <h2 className="rp-alt">{baslik}</h2>
      <table className="rp-tablo">
        <thead><tr><th scope="col">Gün</th>{sutunlar.map((c) => <th key={c} scope="col" className="rp-sayi">{c}</th>)}</tr></thead>
        <tbody>{satirlar.map((s) => <tr key={s.gun}><th scope="row">{gunYazi(s.gun)}</th>{s.degerler.map((d, i) => <td key={i} className="rp-sayi">{d ?? "–"}</td>)}</tr>)}</tbody>
      </table>
    </section>
  );
}
