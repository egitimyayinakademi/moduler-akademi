import { Link } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { AltSayfa, Bildirim, Bos, Dugme, Hata, SabitAltCubuk, Segment, Yukleniyor } from "../../../ui";
import { gunlereBol } from "../../randevu/model";
import { DerseKatil } from "../../baglanti";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { siradakiDers, useOgretmenGun, type Mod } from "../hooks";
import { BAGLANTI_YOK, BOS_BUGUN, EylemEtiketi, SonucBildirimi, TamamlaOzeti, SiradakiAdlar, YoklamaBekleyenler, YoklamaKapali, YoklamaListesi, gun, islemOzeti, zaman } from "../ortak";

const BASLIK: Record<Mod, string> = { bugun: "Bugün", program: "Program", gecmis: "Geçmiş dersler" };

function Detay() {
  const o = useOgretmenGun();
  const d = o.ders;
  return (
    <div className="mobil-sayfa og-sayfa" data-yerlesim="mobile">
      <Link to={`/${o.mod}`} className="o-geri"><span aria-hidden="true">‹</span> {BASLIK[o.mod]}</Link>
      {o.detay.yukleniyor && <Yukleniyor />}
      {!d && o.detay.hata && <Hata tekrar={o.detay.yenile}>{o.detay.hata}</Hata>}
      {d && (
        <>
          <h1>{d.kursAd}</h1>
          <p className="soluk">{gun(d)}, {zaman(d)}</p>
          {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
          <SonucBildirimi />
          {d.eylemler.derseGir && <DerseKatil yol={`/ogretmen/dersler/${encodeURIComponent(d.id)}/baglanti`} acilisAt={null} bitisAt={d.bitisAt} metin="Derse gir" tam />}
          {d.eylemler.yoklamaGirilebilir && (
            <>
              <p><strong>{o.girilen}/{o.aktif.length} girildi</strong></p>
              <Dugme tur="ikincil" tam onClick={o.hepsiKatildi}>Hepsi katıldı</Dugme>
            </>
          )}
          <YoklamaKapali d={d} sunucuSaati={o.detay.veri?.sunucuSaati ?? new Date().toISOString()} />
          <YoklamaListesi tam />
          {d.eylemler.yapamadim && <Dugme tur="metin" tam disabled={!o.cevrimici} onClick={() => void o.yapamadimBaslat()}>Dersi yapamadım</Dugme>}
          {d.durum !== "iptal" && <DersOdevi key={`odev-${d.id}`} sahip="ogretmen" dersId={d.id} yazabilir tam />}
          {d.durum !== "iptal" && <DersKaydi key={d.id} sahip="ogretmen" dersId={d.id} yazabilir tam />}
          {d.eylemler.yoklamaGirilebilir && (
            <SabitAltCubuk>
              <Dugme tam disabled={!o.cevrimici} onClick={o.tamamlaDevam}>Dersi tamamla{o.eksik.length > 0 ? ` · ${o.eksik.length} kaldı` : ""}</Dugme>
            </SabitAltCubuk>
          )}
          {o.ozetAcik && <AltSayfa etiket="Yoklama özeti" kapat={o.ozetKapat}><TamamlaOzeti tam /></AltSayfa>}
          <HassasAkis akis={o.akis} kabuk="alt-sayfa" ozetle={islemOzeti} />
        </>
      )}
    </div>
  );
}

/**
 * MOBİL: Bugün açılışta: yoklaması bekleyenler sarı blok, sıradaki ders ve satırlar (satırda tek eylem). Program: Gün/Hafta ajanda. Yoklama: ad altında 3 eşit düğme,
 * `SabitAltCubuk` "Dersi tamamla" + kalan. Web görünümüyle düzen paylaşmaz; `useOgretmenGun` çekirdeğini paylaşır.
 */
export function OgretmenGunMobil() {
  const o = useOgretmenGun();
  if (o.dersId) return <Detay />;
  const dersler = o.liste.veri?.dersler ?? [];
  const siradaki = o.mod === "bugun" ? siradakiDers(dersler, o.liste.veri?.sunucuSaati) : undefined;
  // Sıradaki ders blokta; aşağıda bir daha yazılmaz.
  const gruplar = gunlereBol(dersler.filter((d) => d.id !== siradaki?.id), (d) => d.baslangicAt, new Date(o.liste.veri?.sunucuSaati ?? Date.now()));
  return (
    <div className="mobil-sayfa og-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>{BASLIK[o.mod]}</h1></header>
      {o.mod === "program" && <Segment tam etiket="Aralık" deger={o.aralik} secenekler={[{ deger: "gun", metin: "Gün" }, { deger: "hafta", metin: "Hafta" }]} degistir={o.aralikYaz} />}
      {o.mod === "program" && <p className="soluk">Saatlerinizi yönetim planlar. Değişiklik için akademiyle görüşün.</p>}
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      <SonucBildirimi />
      {o.mod === "bugun" && <YoklamaBekleyenler />}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && dersler.length === 0 && <Bos baslik={o.mod === "bugun" ? BOS_BUGUN : "Bu aralıkta dersiniz yok."}>{o.mod === "bugun" ? <Link to="/program">Programıma git</Link> : ""}</Bos>}
      {siradaki && (
        <section className="og-siradaki" aria-label="Sıradaki ders">
          <span className="soluk">Sıradaki ders</span>
          <strong className="an-saat">{zaman(siradaki)}</strong>
          <span><strong>{siradaki.kursAd}</strong> · {siradaki.kayitSayisi} öğrenci</span>
          <SiradakiAdlar />
          {siradaki.eylemler.yoklamaGirilebilir && <Link className="dugme dugme-tam" to={`/bugun/${siradaki.id}`}>Yoklama gir</Link>}
          {siradaki.eylemler.derseGir && <DerseKatil key={siradaki.id} yol={`/ogretmen/dersler/${encodeURIComponent(siradaki.id)}/baglanti`} acilisAt={null} bitisAt={siradaki.bitisAt} metin="Derse gir" tam />}
        </section>
      )}
      {gruplar.map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          <h2>{o.mod === "bugun" ? "Günün diğer dersleri" : g.baslik}</h2>
          <ul>
            {g.ogeler.map((d) => (
              <li key={d.id}>
                <Link className="ajanda-satir" to={`/${o.mod}/${d.id}`}>
                  <span className="saat">{zaman(d)}</span>
                  <span className="ders"><strong>{d.kursAd}</strong><span className="soluk">{d.kayitSayisi} öğrenci{d.yoklamaEksik > 0 ? ` · ${d.yoklamaEksik} eksik` : ""}</span></span>
                  <span className="og-eylem">{EylemEtiketi({ d }) ?? ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
