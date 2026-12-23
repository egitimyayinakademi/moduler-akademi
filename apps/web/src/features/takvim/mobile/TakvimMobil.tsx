import { useState } from "react";
import { izinVarMi, useOturum } from "../../../app/oturum";
import { SihirbazMobil } from "../../dersplan/mobile/SihirbazMobil";
import { AltSayfa, Bildirim, Bos, Dugme, Fab, Hata, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { turMetni } from "../../ders/ortak";
import { useTakvim } from "../hooks";
import { ayGunleri, GUN_ADLARI, gunAdi, gunNo, gunSayisi, haftaGunleri } from "../model";
import { Ayrinti, BOS_AY, BOS_GUN, BOS_HAFTA, Durum, GORUNUMLER, FILTRE_YOK, Suzgec, Uyari, aralikBasligi } from "../ortak";
import { gunlereBol } from "../../randevu/model";

/** Ay: gün başına yalnız ders sayısı; güne dokununca o günün ajandası açılır. */
function AySecici() {
  const t = useTakvim();
  const ay = t.odak.slice(0, 7);
  return (
    <div className="tk-aym" role="group" aria-label="Ay">
      {GUN_ADLARI.map((g) => <span key={g} className="tk-ay-ad" aria-hidden="true">{g}</span>)}
      {ayGunleri(t.odak).map((g) => {
        if (g.slice(0, 7) !== ay) return <span key={g} aria-hidden="true" />;
        const n = gunSayisi(t.gorunen, g);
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
 * Satıra dokun: alt sayfa. Planlama sihirbazı sonraki dilim. Web görünümüyle düzen paylaşmaz; `useTakvim` çekirdeğini paylaşır.
 */
export function TakvimMobil() {
  const t = useTakvim();
  const [filtreAcik, setFiltreAcik] = useState(false);
  const duzenleyebilir = izinVarMi(useOturum(), "takvim.duzenle");
  const [yeniAcik, setYeniAcik] = useState(false);
  const [yeniMesaj, setYeniMesaj] = useState<string | null>(null);
  const gunler = haftaGunleri(t.odak, t.tumu);
  const secilenler = t.gorunum === "gun" ? t.gunOturumlari(t.odak) : t.gorunen;
  const gruplar = gunlereBol(secilenler, (o) => o.baslangicAt, new Date());
  const bos = t.liste.veri && secilenler.length === 0;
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
            <span>{gunAdi(g)}</span><strong>{gunNo(g)}</strong><span className="soluk">{gunSayisi(t.gorunen, g)}</span>
          </button>
        ))}
      </div>}
      <Segment tam etiket="Görünüm" deger={t.gorunum} secenekler={GORUNUMLER} degistir={t.gorunumYaz} />
      <Dugme tur="ikincil" onClick={() => setFiltreAcik(true)}>Filtre{t.filtreli ? " (açık)" : ""}</Dugme>
      {yeniMesaj && <Bildirim ton="ok" kapat={() => setYeniMesaj(null)}>{yeniMesaj}</Bildirim>}
      <Uyari />
      {t.liste.yukleniyor && <Yukleniyor />}
      {!t.liste.veri && t.liste.hata && <Hata tekrar={t.liste.yenile}>{t.liste.hata}</Hata>}
      {bos && (t.filtreli
        ? <div><p className="soluk">{FILTRE_YOK}</p><Dugme tur="ikincil" tam onClick={t.filtreTemizle}>Filtreleri temizle</Dugme></div>
        : <Bos baslik={t.gorunum === "ay" ? BOS_AY : t.gorunum === "hafta" ? BOS_HAFTA : BOS_GUN}>{""}</Bos>)}
      {t.gorunum !== "ay" && gruplar.map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          {t.gorunum === "hafta" && <h2 className="tk-gun-baslik">{g.baslik}</h2>}
          <ul>
            {g.ogeler.map((o) => (
              <li key={o.id}>
                <button type="button" className="ajanda-satir" onClick={() => t.sec(o.id)}>
                  <span className="saat">{saatYaz(o.baslangicAt)}</span>
                  <span className="ders"><strong>{o.kursAd} · {turMetni(o.tur)}</strong><span className="soluk">{o.ogretmenAd} · {o.randevuSayisi}/{o.max}</span></span>
                  <Durum o={o} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {duzenleyebilir && !t.secili && <Fab onClick={() => { setYeniMesaj(null); setYeniAcik(true); }}>Yeni ders</Fab>}
      {yeniAcik && <SihirbazMobil onBitti={(m) => { setYeniAcik(false); setYeniMesaj(m); }} kapat={() => setYeniAcik(false)} />}
      {filtreAcik && (
        <AltSayfa etiket="Filtre" kapat={() => setFiltreAcik(false)}>
          <div className="onay"><h2>Filtre</h2><Suzgec tam /><Dugme tam onClick={() => setFiltreAcik(false)}>Uygula</Dugme></div>
        </AltSayfa>
      )}
      {t.secili && (
        <AltSayfa etiket="Ders ayrıntısı" kapat={() => t.sec(null)}>
          <div className="onay"><h2>{t.secili.kursAd}</h2><Ayrinti o={t.secili} /><Dugme tur="metin" tam onClick={() => t.sec(null)}>Kapat</Dugme></div>
        </AltSayfa>
      )}
    </div>
  );
}
