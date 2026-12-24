import { useState } from "react";
import { izinVarMi, useOturum } from "../../../app/oturum";
import { Bildirim, Bos, Dugme, Hata, Segment, YanPanel, Yukleniyor } from "../../../ui";
import { SihirbazWeb } from "../../dersplan/web/SihirbazWeb";
import { saatYaz } from "../../../shared/tarih";
import type { OturumGorunumu } from "../../ders/api";
import { turMetni } from "../../ders/ortak";
import { useTakvim } from "../hooks";
import { ayGunleri, GUN_ADLARI, gunAdi, gunNo, haftaGunleri, SAAT_BASI, SAAT_YUKSEKLIGI, saatler, sutunYerlesimi } from "../model";
import { Ayrinti, BOS_AY, BOS_GUN, BOS_HAFTA, GORUNUMLER,  FILTRE_YOK, Suzgec, Uyari, aralikBasligi, renkDurumu } from "../ortak";

function Sutun({ baslik, alt, oturumlar, vurgu }: { baslik: string; alt?: string; oturumlar: readonly OturumGorunumu[]; vurgu?: boolean }) {
  const t = useTakvim();
  const yer = sutunYerlesimi(oturumlar);
  return (
    <div className={vurgu ? "tk-sutun tk-bugun" : "tk-sutun"} role="group" aria-label={baslik}>
      <div className="tk-sutun-baslik"><strong>{baslik}</strong>{alt && <span className="soluk">{alt}</span>}</div>
      <div className="tk-sutun-govde" style={{ height: saatler.length * SAAT_YUKSEKLIGI }}>
        {yer.map((y) => (
          <button
            key={y.oturum.id} type="button" aria-pressed={y.oturum.id === t.seciliId}
            className={`tk-blok tk-r-${renkDurumu(y.oturum)} tk-blok-${y.oturum.durum}${y.cakisma ? " tk-cakisma" : ""}`}
            style={{ top: y.ust, height: y.yukseklik, left: `${(y.serit / y.seritSayisi) * 100}%`, width: `${100 / y.seritSayisi}%` }}
            onClick={() => t.sec(y.oturum.id)}
          >
            <strong>{saatYaz(y.oturum.baslangicAt)} {y.oturum.kursAd}</strong>
            <span>{turMetni(y.oturum.tur)} · {y.oturum.randevuSayisi}/{y.oturum.max}{y.cakisma ? " · Çakışma" : ""}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const AY_SATIR = 3;
/** Ay: günde en çok üç ders satırı, fazlası "+n ders"; gün numarası o günün ayrıntılı görünümünü açar. */
function AyIzgarasi() {
  const t = useTakvim();
  const ay = t.odak.slice(0, 7);
  return (
    <div className="tk-ay" role="group" aria-label="Ay">
      {GUN_ADLARI.map((g) => <div key={g} className="tk-ay-ad" aria-hidden="true">{g}</div>)}
      {ayGunleri(t.odak).map((g) => {
        const dersler = t.gunOturumlari(g);
        return (
          <div key={g} className={`tk-ay-gun${g.slice(0, 7) === ay ? "" : " tk-ay-dis"}${t.bugunMu(g) ? " tk-ay-bugun" : ""}`}>
            <button type="button" className="tk-ay-no" aria-label={`${aralikBasligi(g, "gun")}, ${dersler.length} ders`} onClick={() => t.gunSec(g)}>{gunNo(g)}</button>
            {dersler.slice(0, AY_SATIR).map((o) => (
              <button key={o.id} type="button" aria-pressed={o.id === t.seciliId} className={`tk-ay-ders tk-r-${renkDurumu(o)} tk-blok-${o.durum}`} onClick={() => t.sec(o.id)}>{saatYaz(o.baslangicAt)} {o.kursAd}</button>
            ))}
            {dersler.length > AY_SATIR && <button type="button" className="tk-ay-fazla" onClick={() => t.gunSec(g)}>+{dersler.length - AY_SATIR} ders</button>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * WEB: ‹ Bugün ›, tarih aralığı, Gün/Hafta/Ay; süzgeç satırı. Hafta: Pzt-Cmt sütun (Pazar'da ders varsa açılır), 08:00-24:00, süre kadar uzayan bloklar,
 * kesişenler yan yana, aynı öğretmenin kesişeni "Çakışma". Gün: her öğretmen bir sütun. Bloğa tıkla: yan panel. Sürükle-bırak yok (L-20, kütüphane yok).
 */
export function TakvimWeb() {
  const t = useTakvim();
  const duzenleyebilir = izinVarMi(useOturum(), "takvim.duzenle");
  const [yeniAcik, setYeniAcik] = useState(false);
  const [yeniMesaj, setYeniMesaj] = useState<string | null>(null);
  const gunler = haftaGunleri(t.odak, t.gorunen);
  const ogretmenSutunlari = t.ogretmenler.filter((o) => t.gorunen.some((d) => d.ogretmenId === o.id));
  const bos = t.liste.veri && t.gorunen.length === 0;
  return (
    <div className="tk-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div>
          <h1>Takvim</h1>
          <div className="tk-gezin">
            <Dugme tur="ikincil" aria-label="Önceki" onClick={t.onceki}>‹</Dugme>
            <Dugme tur="ikincil" onClick={t.bugunGit}>Bugün</Dugme>
            <Dugme tur="ikincil" aria-label="Sonraki" onClick={t.sonraki}>›</Dugme>
            <strong>{aralikBasligi(t.odak, t.gorunum, gunler)}</strong>
          </div>
        </div>
        {duzenleyebilir && <Dugme tur="ana" onClick={() => { setYeniMesaj(null); setYeniAcik(true); }}>Yeni ders</Dugme>}
        <Segment etiket="Görünüm" deger={t.gorunum} secenekler={GORUNUMLER} degistir={t.gorunumYaz} />
      </header>
      {yeniMesaj && <Bildirim ton="ok" kapat={() => setYeniMesaj(null)}>{yeniMesaj}</Bildirim>}
      <Suzgec />
      <ul className="tk-lejant" aria-label="Renklerin anlamı">
        <li><i className="tk-r-min_eksik" />Kayıt az ya da yoklama eksik</li><li><i className="tk-r-kesinlesti" />Kesinleşti</li><li><i className="tk-r-devam_ediyor" />Şu an sürüyor</li><li><i />Kayıt yok ya da bitti</li>
      </ul>
      <Uyari />
      {t.liste.yukleniyor && <Yukleniyor />}
      {!t.liste.veri && t.liste.hata && <Hata tekrar={t.liste.yenile}>{t.liste.hata}</Hata>}
      {bos && (t.filtreli
        ? <div><p className="soluk">{FILTRE_YOK}</p><Dugme tur="ikincil" onClick={t.filtreTemizle}>Filtreleri temizle</Dugme></div>
        : <Bos baslik={t.gorunum === "ay" ? BOS_AY : t.gorunum === "hafta" ? BOS_HAFTA : BOS_GUN}>{""}</Bos>)}
      <div className={t.secili ? "tk-govde tk-govde-panelli" : "tk-govde"}>
        {!!t.liste.veri && !bos && t.gorunum === "ay" && <AyIzgarasi />}
        {!!t.liste.veri && !bos && t.gorunum !== "ay" && (
          <div className="tk-izgara" style={{ ["--saat-yuksekligi" as string]: `${SAAT_YUKSEKLIGI}px` }}>
            <div className="tk-saatler" aria-hidden="true">
              <div className="tk-sutun-baslik" />
              <div style={{ height: saatler.length * SAAT_YUKSEKLIGI, position: "relative" }}>
                {saatler.map((s) => <span key={s} className="tk-saat" style={{ top: (s - SAAT_BASI) * SAAT_YUKSEKLIGI }}>{String(s).padStart(2, "0")}:00</span>)}
              </div>
            </div>
            {t.gorunum === "hafta"
              ? gunler.map((g) => <Sutun key={g} baslik={`${gunAdi(g)} ${gunNo(g)}`} oturumlar={t.gunOturumlari(g)} vurgu={t.bugunMu(g)} />)
              : ogretmenSutunlari.map((o) => <Sutun key={o.id} baslik={o.ad} alt={`${t.gorunen.filter((d) => d.ogretmenId === o.id).length} ders`} oturumlar={t.gorunen.filter((d) => d.ogretmenId === o.id)} />)}
          </div>
        )}
        {t.secili && (
          <YanPanel etiket="Ders ayrıntısı" baslik={t.secili.kursAd} kapat={() => t.sec(null)}>
            <Ayrinti o={t.secili} />
          </YanPanel>
        )}
      </div>
      {yeniAcik && <SihirbazWeb onBitti={(m) => { setYeniAcik(false); setYeniMesaj(m); }} kapat={() => setYeniAcik(false)} />}
    </div>
  );
}
