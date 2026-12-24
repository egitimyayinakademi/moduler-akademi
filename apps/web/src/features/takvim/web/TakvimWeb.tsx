import { useState, type MouseEvent } from "react";
import { Dugme, Hata, Segment, Yukleniyor } from "../../../ui";
import { SihirbazWeb } from "../../dersplan/web/SihirbazWeb";
import { saatYaz } from "../../../shared/tarih";
import type { OturumGorunumu } from "../../ders/api";
import { useDersler } from "../../ders/hooks";
import { SonucBildirimi, turMetni } from "../../ders/ortak";
import { DersKatmanlari, DersPaneli } from "../../ders/web/DersPaneli";
import { useTakvim } from "../hooks";
import { ayGunleri, gelecekMi, GUN_ADLARI, gunAdi, gunNo, haftaGunleri, SAAT_BASI, SAAT_YUKSEKLIGI, saatBul, saatler, sutunYerlesimi } from "../model";
import { BOS_AY, BOS_GUN, BOS_HAFTA, GORUNUMLER, FILTRE_YOK, Suzgec, Uyari, aralikBasligi, renkDurumu } from "../ortak";

/** Bir günün (hafta) ya da bir öğretmenin (gün) sütunu. Boş saate tıklamak o saatle, başlıktaki "+" yalnız günle ders formunu açar (klavye yolu). */
function Sutun({ gun, ogretmenId, baslik, alt, oturumlar, vurgu }: { gun: string; ogretmenId?: string; baslik: string; alt?: string; oturumlar: readonly OturumGorunumu[]; vurgu?: boolean }) {
  const t = useTakvim();
  const d = useDersler();
  const [uzerinde, setUzerinde] = useState<string | null>(null);
  const yer = sutunYerlesimi(oturumlar);
  const ekler = t.eklenebilir(gun);
  const kim = ogretmenId ? { ogretmenId } : {};
  // Yalnız boş alan: blokların üstü kendi düğmesidir.
  const bosSaat = (e: MouseEvent<HTMLDivElement>) => {
    if (!ekler || e.target !== e.currentTarget) return null;
    const saat = saatBul(e.clientY - e.currentTarget.getBoundingClientRect().top);
    return gelecekMi(gun, saat) ? saat : null;
  };
  const ekle = (saat?: string) => { d.sonucuKapat(); t.ekleAc({ gun, ...(saat ? { saat } : {}), ...kim }); };
  return (
    <div className={vurgu ? "tk-sutun tk-bugun" : "tk-sutun"} role="group" aria-label={baslik}>
      <div className="tk-sutun-baslik">
        <span className="tk-sutun-ad"><strong>{baslik}</strong>{alt && <span className="soluk">{alt}</span>}</span>
        {ekler && <button type="button" className="tk-arti" aria-label={`${baslik}: ders ekle`} onClick={() => ekle()}>+</button>}
      </div>
      <div
        className={ekler ? "tk-sutun-govde tk-bosluk" : "tk-sutun-govde"} style={{ height: saatler.length * SAAT_YUKSEKLIGI }}
        onClick={(e) => { const s = bosSaat(e); if (s) ekle(s); }} onMouseMove={(e) => setUzerinde(bosSaat(e))} onMouseLeave={() => setUzerinde(null)}
      >
        {uzerinde && <span className="tk-hayalet" aria-hidden="true" style={{ top: ((Number(uzerinde.slice(0, 2)) - SAAT_BASI) + Number(uzerinde.slice(3)) / 60) * SAAT_YUKSEKLIGI }}>+ {uzerinde}</span>}
        {yer.map((y) => (
          <button
            key={y.oturum.id} type="button" aria-pressed={y.oturum.id === t.seciliId}
            className={`tk-blok tk-r-${renkDurumu(y.oturum)} tk-blok-${y.oturum.durum}${y.cakisma ? " tk-cakisma" : ""}`}
            style={{ top: y.ust, height: y.yukseklik, left: `${(y.serit / y.seritSayisi) * 100}%`, width: `${100 / y.seritSayisi}%` }}
            onClick={() => d.sec(y.oturum.id)}
          >
            <strong>{saatYaz(y.oturum.baslangicAt)} {y.oturum.kursAd}</strong>
            <span>{ogretmenId ? turMetni(y.oturum.tur) : y.oturum.ogretmenAd} · {y.oturum.randevuSayisi}/{y.oturum.max}{y.cakisma ? " · Çakışma" : ""}</span>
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
  const d = useDersler();
  const ay = t.odak.slice(0, 7);
  return (
    <div className="tk-ay" role="group" aria-label="Ay">
      {GUN_ADLARI.map((g) => <div key={g} className="tk-ay-ad" aria-hidden="true">{g}</div>)}
      {ayGunleri(t.odak).map((g) => {
        const dersler = t.gunOturumlari(g);
        const ekler = t.eklenebilir(g);
        const ekle = () => { d.sonucuKapat(); t.ekleAc({ gun: g }); };
        return (
          <div key={g} onClick={(e) => { if (ekler && e.target === e.currentTarget) ekle(); }} className={`tk-ay-gun${ekler ? " tk-bosluk" : ""}${g.slice(0, 7) === ay ? "" : " tk-ay-dis"}${t.bugunMu(g) ? " tk-ay-bugun" : ""}`}>
            <button type="button" className="tk-ay-no" aria-label={`${aralikBasligi(g, "gun")}, ${dersler.length} ders`} onClick={() => t.gunSec(g)}>{gunNo(g)}</button>
            {ekler && <button type="button" className="tk-arti tk-ay-arti" aria-label={`${aralikBasligi(g, "gun")}: ders ekle`} onClick={ekle}>+</button>}
            {dersler.slice(0, AY_SATIR).map((o) => (
              <button key={o.id} type="button" aria-pressed={o.id === t.seciliId} className={`tk-ay-ders tk-r-${renkDurumu(o)} tk-blok-${o.durum}`} title={o.ogretmenAd} onClick={() => d.sec(o.id)}>{saatYaz(o.baslangicAt)} {o.kursAd}</button>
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
 * kesişenler yan yana, aynı öğretmenin kesişeni "Çakışma". Gün: her öğretmen bir sütun, dersi olmayan da görünür. Bloğa tıkla: dersin yönetildiği yan panel.
 * Boş saate ya da güne tıkla: ders formu o an, öğretmen ve süzgeçle dolu açılır; boş takvimde ızgara yine durur. Sürükle-bırak yok (L-20, kütüphane yok).
 */
export function TakvimWeb() {
  const t = useTakvim();
  const d = useDersler();
  const gunler = haftaGunleri(t.odak, t.gorunen);
  const { dolu, bosta } = t.gunOgretmenleri(t.odak);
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
        {t.duzenleyebilir && <Dugme tur="ana" onClick={() => { d.sonucuKapat(); t.ekleAc(t.gorunum === "gun" && t.eklenebilir(t.odak) ? { gun: t.odak } : {}); }}>Yeni ders</Dugme>}
        <Segment etiket="Görünüm" deger={t.gorunum} secenekler={GORUNUMLER} degistir={t.gorunumYaz} />
      </header>
      {!t.secili && <SonucBildirimi />}
      <Suzgec />
      <ul className="tk-lejant" aria-label="Renklerin anlamı">
        <li><i className="tk-r-min_eksik" />Kayıt az ya da yoklama eksik</li><li><i className="tk-r-kesinlesti" />Kesinleşti</li><li><i className="tk-r-devam_ediyor" />Şu an sürüyor</li><li><i />Kayıt yok ya da bitti</li>
      </ul>
      <Uyari />
      {t.liste.yukleniyor && <Yukleniyor />}
      {!t.liste.veri && t.liste.hata && <Hata tekrar={t.liste.yenile}>{t.liste.hata}</Hata>}
      {bos && (t.filtreli
        ? <div><p className="soluk">{FILTRE_YOK}</p><Dugme tur="ikincil" onClick={t.filtreTemizle}>Filtreleri temizle</Dugme></div>
        : <p className="soluk">{t.gorunum === "ay" ? BOS_AY : t.gorunum === "hafta" ? BOS_HAFTA : BOS_GUN}</p>)}
      {!!t.liste.veri && t.duzenleyebilir && <p className="soluk">{t.gorunum === "ay" ? "Ders eklemek için boş bir güne tıklayın." : "Ders eklemek için boş bir saate tıklayın."}</p>}
      <div className={t.secili ? "tk-govde tk-govde-panelli" : "tk-govde"}>
        {!!t.liste.veri && t.gorunum === "ay" && <AyIzgarasi />}
        {!!t.liste.veri && (t.gorunum === "hafta" || dolu.length + bosta.length > 0) && t.gorunum !== "ay" && (
          <div className="tk-izgara" style={{ ["--saat-yuksekligi" as string]: `${SAAT_YUKSEKLIGI}px` }}>
            <div className="tk-saatler" aria-hidden="true">
              <div className="tk-sutun-baslik" />
              <div style={{ height: saatler.length * SAAT_YUKSEKLIGI, position: "relative" }}>
                {saatler.map((s) => <span key={s} className="tk-saat" style={{ top: (s - SAAT_BASI) * SAAT_YUKSEKLIGI }}>{String(s).padStart(2, "0")}:00</span>)}
              </div>
            </div>
            {t.gorunum === "hafta"
              ? gunler.map((g) => <Sutun key={g} gun={g} baslik={`${gunAdi(g)} ${gunNo(g)}`} oturumlar={t.gunOturumlari(g)} vurgu={t.bugunMu(g)} />)
              : [...dolu, ...bosta].map((o) => {
                const dersleri = t.gorunen.filter((x) => x.ogretmenId === o.id);
                return <Sutun key={o.id} gun={t.odak} ogretmenId={o.id} baslik={o.ad} alt={dersleri.length ? `${dersleri.length} ders` : "Boş"} oturumlar={dersleri} />;
              })}
          </div>
        )}
        <DersPaneli />
      </div>
      {t.yeni && <SihirbazWeb baslangic={t.yeni} onBitti={(m) => { t.yeniKapat(); d.yeniBitti(m); }} kapat={t.yeniKapat} />}
      <DersKatmanlari />
    </div>
  );
}
