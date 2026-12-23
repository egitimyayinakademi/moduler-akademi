import { Link } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Hata, Pencere, Segment, Yukleniyor } from "../../../ui";
import { gunlereBol } from "../../randevu/model";
import { DerseKatil } from "../../baglanti";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { useOgretmenGun, type Mod } from "../hooks";
import { BAGLANTI_YOK, BOS_BUGUN, EylemEtiketi, SonucBildirimi, TamamlaOzeti, YoklamaKapali, YoklamaListesi, gun, islemOzeti, siradakiDers, zaman } from "../ortak";

const BASLIK: Record<Mod, string> = { bugun: "Bugün", program: "Program", gecmis: "Geçmiş dersler" };

function Detay() {
  const o = useOgretmenGun();
  const d = o.ders;
  return (
    <div className="og-sayfa" data-yerlesim="web">
      <Link to={`/${o.mod}`} className="o-geri"><span aria-hidden="true">‹</span> {BASLIK[o.mod]}</Link>
      {o.detay.yukleniyor && <Yukleniyor />}
      {!d && o.detay.hata && <Hata tekrar={o.detay.yenile}>{o.detay.hata}</Hata>}
      {d && (
        <>
          <h1>{d.kursAd}</h1>
          <p className="soluk">{gun(d)}, {zaman(d)} · {d.sureDk} dk · {d.kayitSayisi} öğrenci</p>
          {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
          <SonucBildirimi />
          <div className="og-yoklama-govde">
            <section aria-label="Yoklama">
              {d.eylemler.yoklamaGirilebilir && (
                <div className="og-sayac">
                  <strong>{o.girilen}/{o.aktif.length} girildi</strong>
                  <Dugme tur="ikincil" onClick={o.hepsiKatildi}>Hepsi katıldı</Dugme>
                </div>
              )}
              <YoklamaKapali d={d} sunucuSaati={o.detay.veri?.sunucuSaati ?? new Date().toISOString()} />
              <YoklamaListesi />
            </section>
            <aside className="og-panel" aria-label="Ders özeti">
              {d.durum === "tamamlandi" && <p><strong>✓ Tamamlandı</strong></p>}
              {d.eylemler.derseGir && <DerseKatil yol={`/ogretmen/dersler/${encodeURIComponent(d.id)}/baglanti`} acilisAt={null} bitisAt={d.bitisAt} metin="Derse gir" />}
              {d.eylemler.yoklamaGirilebilir && <Dugme disabled={!o.cevrimici} onClick={o.tamamlaDevam}>Dersi tamamla</Dugme>}
              {d.eylemler.yapamadim && <Dugme tur="metin" disabled={!o.cevrimici} onClick={() => void o.yapamadimBaslat()}>Dersi yapamadım</Dugme>}
              {d.durum !== "iptal" && <DersOdevi key={`odev-${d.id}`} sahip="ogretmen" dersId={d.id} yazabilir />}
              {d.durum !== "iptal" && <DersKaydi key={d.id} sahip="ogretmen" dersId={d.id} yazabilir />}
            </aside>
          </div>
          {o.ozetAcik && <Pencere etiket="Yoklama özeti"><TamamlaOzeti /></Pencere>}
          <HassasAkis akis={o.akis} kabuk="pencere" ozetle={islemOzeti} />
        </>
      )}
    </div>
  );
}

/**
 * WEB: Bugün (sıradaki ders blok, bugünün satırları, sağda eksik yoklama), Program (Gün/Hafta, salt okunur), Geçmiş. Ders sayfası: iki sütun yoklama.
 * Mobil görünümle düzen paylaşmaz; `useOgretmenGun` çekirdeğini paylaşır. Metinler: ekip/faz1/03_ekranlar 9, 10.
 */
export function OgretmenGunWeb() {
  const o = useOgretmenGun();
  if (o.dersId) return <Detay />;
  const dersler = o.liste.veri?.dersler ?? [];
  const siradaki = o.mod === "bugun" ? siradakiDers(dersler, o.liste.veri?.sunucuSaati) : undefined;
  const gruplar = gunlereBol(dersler, (d) => d.baslangicAt, new Date(o.liste.veri?.sunucuSaati ?? Date.now()));
  return (
    <div className="og-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div><h1>{BASLIK[o.mod]}</h1>{o.mod === "program" && <p className="soluk">Saatlerinizi yönetim planlar. Değişiklik için akademiyle görüşün.</p>}</div>
        {o.mod === "program" && <Segment etiket="Aralık" deger={o.aralik} secenekler={[{ deger: "gun", metin: "Gün" }, { deger: "hafta", metin: "Hafta" }]} degistir={o.aralikYaz} />}
      </header>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      <SonucBildirimi />
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && dersler.length === 0 && <Bos baslik={o.mod === "bugun" ? BOS_BUGUN : "Bu aralıkta dersiniz yok."}>{o.mod === "bugun" ? <Link to="/program">Programıma git</Link> : ""}</Bos>}
      <div className="og-govde">
        <section aria-label="Dersler">
          {siradaki && (
            <div className="og-siradaki">
              <span className="soluk">Sıradaki ders</span>
              <strong>{zaman(siradaki)} · {siradaki.kursAd}</strong>
              <span>{siradaki.kayitSayisi} öğrenci</span>
              {siradaki.eylemler.derseGir && <DerseKatil key={siradaki.id} yol={`/ogretmen/dersler/${encodeURIComponent(siradaki.id)}/baglanti`} acilisAt={null} bitisAt={siradaki.bitisAt} metin="Derse gir" />}
              {EylemEtiketi({ d: siradaki }) && <Link className="dugme dugme-birincil" to={`/bugun/${siradaki.id}`}>Yoklama gir</Link>}
            </div>
          )}
          {gruplar.map((g) => (
            <div key={g.anahtar} className="og-gun">
              {o.mod !== "bugun" && <h2>{g.baslik}</h2>}
              <ul>
                {g.ogeler.map((d) => (
                  <li key={d.id}>
                    <Link className="og-satir" to={`/${o.mod}/${d.id}`}>
                      <span className="saat">{zaman(d)}</span>
                      <span className="ders"><strong>{d.kursAd}</strong><span className="soluk">{d.kayitSayisi} öğrenci{d.yoklamaEksik > 0 ? ` · ${d.yoklamaEksik} yoklama eksik` : ""}</span></span>
                      <span className="og-eylem">{EylemEtiketi({ d }) ?? ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {o.mod === "bugun" && (
          <aside className="og-panel" aria-label="Yoklaması eksik">
            <h2>Yoklaması eksik</h2>
            {dersler.filter((d) => d.yoklamaEksik > 0).length === 0 ? <p className="soluk">Eksik yoklama yok.</p> : (
              <ul>{dersler.filter((d) => d.yoklamaEksik > 0).map((d) => <li key={d.id}><Link to={`/bugun/${d.id}`}>{d.kursAd} · {zaman(d)}</Link></li>)}</ul>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
