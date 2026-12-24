import { useState } from "react";
import { SihirbazMobil } from "../../dersplan/mobile/SihirbazMobil";
import { AltSayfa, Bos, Dugme, Fab, Hata, Segment, Yukleniyor } from "../../../ui";
import { gunBasligi, saatYaz } from "../../../shared/tarih";
import { useDersler } from "../../ders/hooks";
import { DersSayfasi } from "../../ders/mobile/DersSayfasi";
import { SonucBildirimi, turMetni } from "../../ders/ortak";
import { useTakvim } from "../hooks";
import { ayGunleri, GUN_ADLARI, gunAdi, gunNo, haftaGunleri } from "../model";
import { BOS_AY, BOS_GUN, BOS_HAFTA, Durum, GORUNUMLER, FILTRE_YOK, Suzgec, Uyari, aralikBasligi } from "../ortak";

/** Ay: gün başına yalnız ders sayısı; güne dokununca o günün ajandası açılır. */
function AySecici() {
  const t = useTakvim();
  const ay = t.odak.slice(0, 7);
  return (
    <div className="tk-aym" role="group" aria-label="Ay">
      {GUN_ADLARI.map((g) => <span key={g} className="tk-ay-ad" aria-hidden="true">{g}</span>)}
      {ayGunleri(t.odak).map((g) => {
        if (g.slice(0, 7) !== ay) return <span key={g} aria-hidden="true" />;
        const n = t.gunOturumlari(g).length;
        return (
          <button key={g} type="button" className="tk-aym-gun" aria-current={t.bugunMu(g) ? "date" : undefined} aria-label={`${aralikBasligi(g, "gun")}, ${n} ders`} onClick={() => t.gunSec(g)}>
            <strong>{gunNo(g)}</strong><span className="soluk">{n > 0 ? `${n} ders` : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * MOBİL: başlık + filtre; `GunSeridi` (‹ Pzt-Cmt ›, günde ders sayısı); Gün/Hafta/Ay; ajanda (Hafta: ızgara değil, günler ardışık, gün başlıklı).
 * Satıra dokun: dersin yönetildiği alt sayfa. Günün "+" düğmesi o günle ders formunu açar; Gün'de dersi olmayan öğretmenler listelenir, dokununca onunla açılır. Web görünümüyle düzen paylaşmaz; `useTakvim` çekirdeğini paylaşır.
 */
export function TakvimMobil() {
  const t = useTakvim();
  const [filtreAcik, setFiltreAcik] = useState(false);
  const d = useDersler();
  const gunler = haftaGunleri(t.odak, t.tumu);
  // Haftada boş gün de yazılır ki oraya ders eklenebilsin; geçmiş boş gün yazılmaz.
  const gosterilen = t.gorunum === "ay" ? [] : t.gorunum === "gun" ? [t.odak] : gunler.filter((g) => t.eklenebilir(g) || t.gunOturumlari(g).length > 0);
  const { bosta } = t.gunOgretmenleri(t.odak);
  const ekle = (gun?: string, ogretmenId?: string) => { d.sonucuKapat(); t.ekleAc({ ...(gun ? { gun } : {}), ...(ogretmenId ? { ogretmenId } : {}) }); };
  const bos = t.liste.veri && t.gorunen.length === 0;
  return (
    <div className="mobil-sayfa tk-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Takvim</h1></header>
      <div className="tk-gezin">
        <Dugme tur="ikincil" aria-label="Önceki" onClick={t.onceki}>‹</Dugme>
        <strong>{aralikBasligi(t.odak, t.gorunum, gunler)}</strong>
        <Dugme tur="ikincil" aria-label="Sonraki" onClick={t.sonraki}>›</Dugme>
        <Dugme tur="metin" onClick={t.bugunGit}>Bugün</Dugme>
      </div>
      {t.gorunum === "ay" ? <AySecici /> : <div className="tk-seritler" role="group" aria-label="Haftanın günleri">
        {gunler.map((g) => (
          <button key={g} type="button" className="tk-gun" aria-pressed={t.gorunum === "gun" && g === t.odak} aria-current={t.bugunMu(g) ? "date" : undefined} onClick={() => t.gunSec(g)}>
            <span>{gunAdi(g)}</span><strong>{gunNo(g)}</strong><span className="soluk">{t.gunOturumlari(g).length}</span>
          </button>
        ))}
      </div>}
      <Segment tam etiket="Görünüm" deger={t.gorunum} secenekler={GORUNUMLER} degistir={t.gorunumYaz} />
      <Dugme tur="ikincil" onClick={() => setFiltreAcik(true)}>Filtre{t.filtreli ? " (açık)" : ""}</Dugme>
      {(!t.secili || d.duzenleAcik || !!d.etkilenenId) && <SonucBildirimi />}
      <Uyari />
      {t.liste.yukleniyor && <Yukleniyor />}
      {!t.liste.veri && t.liste.hata && <Hata tekrar={t.liste.yenile}>{t.liste.hata}</Hata>}
      {bos && (t.filtreli
        ? <div><p className="soluk">{FILTRE_YOK}</p><Dugme tur="ikincil" tam onClick={t.filtreTemizle}>Filtreleri temizle</Dugme></div>
        : t.gorunum === "gun"
          ? <Bos baslik={BOS_GUN} eylem={t.eklenebilir(t.odak) ? <Dugme onClick={() => ekle(t.odak)}>Bu güne ders ekle</Dugme> : undefined}>{""}</Bos>
          : <p className="soluk">{t.gorunum === "ay" ? BOS_AY : BOS_HAFTA}</p>)}
      {!!t.liste.veri && gosterilen.map((g) => {
        const baslik = gunBasligi(`${g}T09:00:00+03:00`, new Date());
        const dersler = t.gunOturumlari(g);
        return (
          <section key={g} className="ajanda-gun" aria-label={baslik}>
            {t.gorunum === "hafta" && (
              <div className="tk-gun-baslik tk-gun-ust">
                <h2>{baslik}</h2>
                {t.eklenebilir(g) && <button type="button" className="tk-arti" aria-label={`${baslik}: ders ekle`} onClick={() => ekle(g)}>+</button>}
              </div>
            )}
            {t.gorunum === "hafta" && dersler.length === 0 && <p className="soluk">Ders yok</p>}
            <ul>
              {dersler.map((o) => (
                <li key={o.id}>
                  <button type="button" className="ajanda-satir" onClick={() => d.sec(o.id)}>
                    <span className="saat">{saatYaz(o.baslangicAt)}</span>
                    <span className="ders"><strong>{o.kursAd} · {turMetni(o.tur)}</strong><span className="soluk">{o.ogretmenAd} · {o.randevuSayisi}/{o.max}</span></span>
                    <Durum o={o} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {t.gorunum === "gun" && t.eklenebilir(t.odak) && bosta.length > 0 && (
        <details className="tk-bosta">
          <summary>Dersi olmayan öğretmenler ({bosta.length})</summary>
          <ul>
            {bosta.map((o) => (
              <li key={o.id}><button type="button" aria-label={`${o.ad}: ders ekle`} onClick={() => ekle(t.odak, o.id)}><span><strong>{o.ad}</strong><span className="soluk">{o.branslar.map((b) => b.ad).join(", ")}</span></span><span aria-hidden="true">+</span></button></li>
            ))}
          </ul>
        </details>
      )}
      {t.duzenleyebilir && !t.secili && <Fab onClick={() => ekle(t.gorunum === "gun" && t.eklenebilir(t.odak) ? t.odak : undefined)}>Yeni ders</Fab>}
      {t.yeni && <SihirbazMobil baslangic={t.yeni} onBitti={(m) => { t.yeniKapat(); d.yeniBitti(m); }} kapat={t.yeniKapat} />}
      {filtreAcik && (
        <AltSayfa etiket="Filtre" kapat={() => setFiltreAcik(false)}>
          <div className="onay"><h2>Filtre</h2><Suzgec tam /><Dugme tam onClick={() => setFiltreAcik(false)}>Uygula</Dugme></div>
        </AltSayfa>
      )}
      <DersSayfasi />
    </div>
  );
}
