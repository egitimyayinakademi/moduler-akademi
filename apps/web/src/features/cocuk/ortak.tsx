import { Bos, Etiket, Hata, Segment, Yukleniyor } from "../../ui";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { DerseKatil } from "../baglanti";
import { useCocuk, useCocukOdemeleri, useCocukProgrami } from "./hooks";
import { gunlereBol, katilimGorunumu, katilimOzeti, odemeBasligi, odemeBekleniyor, odemeGorunumu, paraYaz, type CocukEkrani } from "./model";
import type { CocukDersi } from "./api";

/** Birden çok çocuk varsa ad seçimi; tek çocukta yalnız ad satırı. */
export function CocukSecimi({ tam }: { tam?: boolean }) {
  const k = useCocuk();
  if (k.cocuklar.length < 2 || !k.cocuk) return k.cocuk ? <p className="soluk cc-ad">{k.cocuk.ad}</p> : null;
  return <Segment etiket="Çocuk" secenekler={k.cocuklar.map((c) => ({ deger: c.id, metin: c.ad }))} deger={k.cocuk.id} degistir={k.cocukSec} {...(tam ? { tam } : {})} />;
}

/** Çocuk listesi yüklenirken/boşken ortak durumlar. Dönüş true: içerik çizilebilir. */
export function CocukDurumu() {
  const k = useCocuk();
  if (k.liste.yukleniyor) return <Yukleniyor />;
  if (k.liste.hata && !k.liste.veri) return <Hata tekrar={k.liste.yenile}>{k.cevrimici ? "Bilgiler yüklenemedi." : "Bağlantı yok. Bilgiler bağlanınca görünür."}</Hata>;
  if (!k.cocuk) return <Bos baslik="Bağlı öğrenci yok">Hesabınıza bağlı 18 yaş altı bir öğrenci görünmüyor. Akademi ile iletişime geçin.</Bos>;
  return null;
}

const saatAraligi = (b: string, e: string) => `${saatYaz(b)}–${saatYaz(e)}`;

/** Çocuğun dersine veli ekranından giriş (13 yaş altının kendi girişi yoktur). */
export function CocukDerseKatil({ cocukId, d, tam, yalnizAcikken }: { cocukId: string; d: CocukDersi; tam?: boolean; yalnizAcikken?: boolean }) {
  if (!d.baglantiAcilisAt) return null;
  return <DerseKatil yol={`/cocuklarim/${encodeURIComponent(cocukId)}/dersler/${encodeURIComponent(d.id)}/baglanti`} acilisAt={d.baglantiAcilisAt} bitisAt={d.bitisAt} {...(tam ? { tam } : {})} {...(yalnizAcikken ? { yalnizAcikken } : {})} />;
}

function ProgramGovdesi({ tam }: { tam: boolean }) {
  const { cocuk } = useCocuk();
  const s = useCocukProgrami("yaklasan");
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Program yüklenemedi.</Hata>;
  const gunler = gunlereBol(s.veri?.dersler ?? []);
  if (gunler.length === 0) return <Bos baslik="Yaklaşan ders yok">Yeni ders planlanınca burada görünür.</Bos>;
  return (
    <div className="cc-govde">
      {gunler.map((g) => (
        <section key={g.gun} aria-label={gunYaz(g.dersler[0]!.baslangicAt)}>
          <h2 className="cc-gun">{gunYaz(g.dersler[0]!.baslangicAt)}</h2>
          <ul className={`cc-liste${tam ? " cc-tam" : ""}`}>
            {g.dersler.map((d) => (
              <li key={d.id}>
                <span className="cc-saat">{saatAraligi(d.baslangicAt, d.bitisAt)}</span>
                <span className="cc-ders"><strong>{d.kursAd}</strong><span className="soluk">{d.ogretmenAd}</span></span>
                {odemeBekleniyor(d) && <Etiket ton="uyari">Ödeme bekleniyor</Etiket>}
                {cocuk && <CocukDerseKatil cocukId={cocuk.id} d={d} tam={tam} yalnizAcikken />}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function KatilimGovdesi({ tam }: { tam: boolean }) {
  const s = useCocukProgrami("gecmis");
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Geçmiş yüklenemedi.</Hata>;
  const dersler = s.veri?.dersler ?? [];
  if (dersler.length === 0) return <Bos baslik="Geçmiş ders yok">Ders yapıldıkça katılım durumu burada görünür.</Bos>;
  const o = katilimOzeti(dersler);
  return (
    <div className="cc-govde">
      <dl className="cc-ozet" aria-label="Katılım özeti">
        <div><dt className="soluk">Katıldı</dt><dd>{o.katildi}</dd></div>
        <div><dt className="soluk">Katılmadı</dt><dd>{o.katilmadi}</dd></div>
        <div><dt className="soluk">İptal</dt><dd>{o.iptal}</dd></div>
      </dl>
      <ul className={`cc-liste${tam ? " cc-tam" : ""}`} aria-label="Geçmiş dersler">
        {dersler.map((d) => {
          const g = katilimGorunumu(d);
          return (
            <li key={d.id}>
              <span className="cc-saat">{gunYaz(d.baslangicAt)} · {saatYaz(d.baslangicAt)}</span>
              <span className="cc-ders"><strong>{d.kursAd}</strong><span className="soluk">{d.ogretmenAd}</span></span>
              <Etiket ton={g.ton}>{g.metin}</Etiket>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OdemeGovdesi({ tam }: { tam: boolean }) {
  const s = useCocukOdemeleri();
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Ödemeler yüklenemedi.</Hata>;
  const odemeler = s.veri?.odemeler ?? [];
  if (odemeler.length === 0) return <Bos baslik="Ödeme kaydı yok">Paket satın alındığında ödeme durumu burada görünür.</Bos>;
  return (
    <ul className={`cc-liste${tam ? " cc-tam" : ""}`} aria-label="Ödemeler">
      {odemeler.map((o) => {
        const g = odemeGorunumu(o.durum);
        return (
          <li key={o.id}>
            <span className="cc-saat">{gunYaz(o.olusmaAt)}</span>
            <span className="cc-ders"><strong>{odemeBasligi(o)}</strong><span className="soluk">{paraYaz(o.tutarKurus)}</span></span>
            <Etiket ton={g.ton}>{g.metin}</Etiket>
          </li>
        );
      })}
    </ul>
  );
}

/** Ekranın gövdesi: çocuk seçimi + yükleme/boş durum + seçilen rapor. Web ve mobil kendi çerçevesini çizer. */
export function CocukGovdesi({ ekran, tam }: { ekran: CocukEkrani; tam?: boolean }) {
  const durum = CocukDurumu();
  return (
    <>
      <CocukSecimi {...(tam ? { tam } : {})} />
      {durum ?? (ekran === "program" ? <ProgramGovdesi tam={!!tam} /> : ekran === "katilim" ? <KatilimGovdesi tam={!!tam} /> : <OdemeGovdesi tam={!!tam} />)}
    </>
  );
}
