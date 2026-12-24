import { useRef } from "react";
import { Link } from "react-router";
import { AltSayfa, Bildirim, Bos, Dugme, Etiket, Hata, Pencere, Segment, Yukleniyor } from "../../ui";
import { takvimeEkle } from "../../shared/takvimDosyasi";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { HavaleBilgisi } from "../banka";
import { DerseKatil, KaydiIzle } from "../baglanti";
import { OdevListesi } from "../odev/liste";
import { DEKONT_UZANTI_METNI } from "../paketlerim/model";
import { useCocuk, useCocukOdemeleri, useCocukProgrami } from "./hooks";
import { BIRAKMA_METNI, birakilabilir, birakmaTuru, dekontYuklenebilir, gunlereBol, katilimGorunumu, katilimOzeti, odemeBasligi, odemeBekleniyor, odemeGorunumu, paraYaz, type CocukEkrani } from "./model";
import { EksikKisi } from "../randevu/EksikKisi";
import type { CocukDersi, CocukOdemesi, CocukOzeti } from "./api";

/** Birden çok çocuk varsa ad seçimi; tek çocukta yalnız ad satırı. */
export function CocukSecimi({ tam, onek }: { tam?: boolean; onek?: string }) {
  const { cocuk, elenenler } = useCocuk();
  return (
    <>
      <Secimi {...(tam ? { tam } : {})} {...(onek ? { onek } : {})} />
      {cocuk && elenenler.length > 0 && <p className="soluk cc-ad">{elenenler.map((c) => c.ad).join(", ")} 13 yaşını doldurduğu için randevusunu kendi hesabından alır.</p>}
    </>
  );
}

function Secimi({ tam, onek }: { tam?: boolean; onek?: string }) {
  const k = useCocuk();
  if (k.cocuklar.length < 2 || !k.cocuk) return k.cocuk ? <p className="soluk cc-ad">{onek ? `${onek}: ` : ""}{k.cocuk.ad}</p> : null;
  return <Segment etiket="Çocuk" secenekler={k.cocuklar.map((c) => ({ deger: c.id, metin: c.ad }))} deger={k.cocuk.id} degistir={k.cocukSec} {...(tam ? { tam } : {})} />;
}

/** Çocuk listesi yüklenirken/boşken ortak durumlar. Dönüş true: içerik çizilebilir. */
export function CocukDurumu() {
  const k = useCocuk();
  if (k.liste.yukleniyor) return <Yukleniyor />;
  if (k.liste.hata && !k.liste.veri) return <Hata tekrar={k.liste.yenile}>{k.cevrimici ? "Bilgiler yüklenemedi." : "Bağlantı yok. Bilgiler bağlanınca görünür."}</Hata>;
  if (k.hepsiElendi) return <Bos baslik="Buradan randevu alınacak öğrenci yok">13 yaş ve üzeri öğrenciler randevusunu kendi hesabından alır. Programını Ders Programı ekranından izleyebilirsiniz.</Bos>;
  if (!k.cocuk) return <Bos baslik="Bağlı öğrenci yok">Hesabınıza bağlı 18 yaş altı bir öğrenci görünmüyor. Akademi ile iletişime geçin.</Bos>;
  return null;
}

const saatAraligi = (b: string, e: string) => `${saatYaz(b)}–${saatYaz(e)}`;

/** Çocuğun dersine veli ekranından giriş (13 yaş altının kendi girişi yoktur). */
export function CocukDerseKatil({ cocukId, d, tam, yalnizAcikken }: { cocukId: string; d: CocukDersi; tam?: boolean; yalnizAcikken?: boolean }) {
  if (!d.baglantiAcilisAt) return null;
  return <DerseKatil yol={`/cocuklarim/${encodeURIComponent(cocukId)}/dersler/${encodeURIComponent(d.id)}/baglanti`} acilisAt={d.baglantiAcilisAt} bitisAt={d.bitisAt} {...(tam ? { tam } : {})} {...(yalnizAcikken ? { yalnizAcikken } : {})} />;
}

function SonucBildirimi() {
  const { sonuc, sonucuKapat } = useCocuk();
  return sonuc ? <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={sonucuKapat}>{sonuc.mesaj}</Bildirim> : null;
}

/** 13 yaş altı çocuğun dersinde bırakma eylemi; eylem kararı sunucudan. Süre geçtiyse nedeni yazılır. */
function BirakmaEylemi({ cocuk, d }: { cocuk: CocukOzeti; d: CocukDersi }) {
  const k = useCocuk();
  if (birakilabilir(d)) return <Dugme tur="metin" disabled={!k.cevrimici} onClick={() => k.birakmaAc(cocuk.id, d)} aria-label={`${BIRAKMA_METNI[birakmaTuru(d)].ac}: ${d.kursAd}, ${gunYaz(d.baslangicAt)}`}>{BIRAKMA_METNI[birakmaTuru(d)].ac}</Dugme>;
  return cocuk.randevuAlabilir && d.iptalSonuAt ? <span className="soluk">İptal süresi geçti</span> : null;
}

/** Bırakma özeti ve onayı: web'de ortada pencere, mobilde alt sayfa. */
function BirakmaOnayi({ tam }: { tam: boolean }) {
  const k = useCocuk();
  const d = k.birakma;
  if (!d) return null;
  const m = BIRAKMA_METNI[birakmaTuru(d)];
  const Kabuk = tam ? AltSayfa : Pencere;
  return (
    <Kabuk etiket={m.baslik} kapat={k.birakMesgul ? undefined : k.birakmaKapat}>
      <div className="onay">
        <h2>{m.baslik}</h2>
        <p>{d.kursAd}, {gunYaz(d.baslangicAt)} {saatYaz(d.baslangicAt)}</p>
        <ul>{m.sonuclar.map((s) => <li key={s}>{s}</li>)}</ul>
        <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
          <Dugme tam={tam} disabled={!k.cevrimici} mesgul={k.birakMesgul} mesgulMetni="Kaydediliyor…" onClick={() => void k.birak()}>{m.onay}</Dugme>
          <Dugme tur="metin" tam={tam} disabled={k.birakMesgul} onClick={k.birakmaKapat}>Geri dön</Dugme>
        </div>
      </div>
    </Kabuk>
  );
}

function DersBulBaglantisi({ cocuk, tam }: { cocuk: CocukOzeti; tam: boolean }) {
  return <Link to="/cocuk-ders-bul" state={{ cocukId: cocuk.id }} className={`dugme dugme-birincil cc-ders-bul${tam ? " dugme-tam" : ""}`}>Ders bul</Link>;
}

function ProgramGovdesi({ tam }: { tam: boolean }) {
  const { cocuk } = useCocuk();
  const s = useCocukProgrami("yaklasan");
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Program yüklenemedi.</Hata>;
  const gunler = gunlereBol(s.veri?.dersler ?? []);
  const yonetir = !!cocuk?.randevuAlabilir;
  const ust = (
    <>
      <SonucBildirimi />
      {yonetir && <DersBulBaglantisi cocuk={cocuk} tam={tam} />}
    </>
  );
  if (gunler.length === 0) return <div className="cc-govde">{ust}<Bos baslik="Yaklaşan ders yok">{yonetir ? "Ders bul ekranından randevu alabilirsiniz." : "Yeni ders planlanınca burada görünür."}</Bos></div>;
  return (
    <div className="cc-govde">
      {ust}
      {gunler.map((g) => (
        <section key={g.gun} aria-label={gunYaz(g.dersler[0]!.baslangicAt)}>
          <h2 className="cc-gun">{gunYaz(g.dersler[0]!.baslangicAt)}</h2>
          <ul className={`cc-liste${tam ? " cc-tam" : ""}`}>
            {g.dersler.map((d) => (
              <li key={d.id}>
                <span className="cc-saat">{saatAraligi(d.baslangicAt, d.bitisAt)}</span>
                <span className="cc-ders"><strong>{d.kursAd}</strong><span className="soluk">{d.ogretmenAd}{d.kayitAlinabilir ? " · Bu ders kaydedilebilir" : ""}</span><EksikKisi n={d.eksikKisi} kisa /></span>
                <span className="cc-eylem">
                  {odemeBekleniyor(d) && <Etiket ton="uyari">Ödeme bekleniyor</Etiket>}
                  {d.durum === "onaylandi" && <Dugme tur="metin" onClick={() => takvimeEkle(d)} aria-label={`Takvime ekle: ${d.kursAd}, ${gunYaz(d.baslangicAt)}`}>Takvime ekle</Dugme>}
                  {cocuk && <BirakmaEylemi cocuk={cocuk} d={d} />}
                </span>
                {cocuk && <CocukDerseKatil cocukId={cocuk.id} d={d} tam={tam} yalnizAcikken />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <BirakmaOnayi tam={tam} />
    </div>
  );
}

function KatilimGovdesi({ tam }: { tam: boolean }) {
  const { cocuk } = useCocuk();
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
              {cocuk && d.kayitBitisAt && <KaydiIzle yol={`/cocuklarim/${encodeURIComponent(cocuk.id)}/dersler/${encodeURIComponent(d.id)}/kayit`} bitisAt={d.kayitBitisAt} tam={tam} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Açık ödemede yapılabilecekler: havale açıklamasına yazılacak kod, kartla ödeme, dekont. Kart bilgisi bu uygulamaya girilmez. */
function OdemeEylemleri({ cocuk, o, tam }: { cocuk: CocukOzeti; o: CocukOdemesi; tam: boolean }) {
  const k = useCocuk();
  const girdi = useRef<HTMLInputElement>(null);
  const dekont = dekontYuklenebilir(o);
  if (!cocuk.odemeYapabilir || (!dekont && !o.kartlaOdenebilir)) return null;
  return (
    <div className="cc-ode">
      {dekont && o.eslestirmeKodu && <p>Havale açıklamasına <strong className="cc-kod">{o.eslestirmeKodu}</strong> yazın, ardından dekontu yükleyin.</p>}
      <div className="cc-ode-dugme">
        {o.kartlaOdenebilir && <Dugme {...(dekont ? { tur: "ikincil" as const } : {})} tam={tam} disabled={!k.cevrimici || k.dekontMesgul} mesgul={k.kartMesgul} mesgulMetni="Ödeme sayfası açılıyor…" onClick={() => void k.kartlaOde(cocuk.id, o.id)}>Kartla öde</Dugme>}
        {dekont && (
          <>
            <input ref={girdi} type="file" accept="application/pdf,image/jpeg,image/png" hidden aria-label="Dekont dosyası"
              onChange={(e) => { const d = e.target.files?.[0]; e.target.value = ""; if (d) void k.dekontYukle(cocuk.id, o.id, d); }} />
            <Dugme tam={tam} disabled={!k.cevrimici || k.kartMesgul} mesgul={k.dekontMesgul} mesgulMetni="Yükleniyor…" onClick={() => girdi.current?.click()}>{o.dekontVar ? "Dekontu değiştir" : "Dekont yükle"}</Dugme>
          </>
        )}
      </div>
      {dekont && <p className="soluk">{o.dekontVar ? "Dekont yüklendi. " : ""}{DEKONT_UZANTI_METNI}</p>}
    </div>
  );
}

function OdemeGovdesi({ tam }: { tam: boolean }) {
  const { cocuk } = useCocuk();
  const s = useCocukOdemeleri();
  if (s.yukleniyor) return <Yukleniyor />;
  if (s.hata && !s.veri) return <Hata tekrar={s.yenile}>Ödemeler yüklenemedi.</Hata>;
  const odemeler = s.veri?.odemeler ?? [];
  if (odemeler.length === 0) return <div className="cc-govde"><SonucBildirimi /><Bos baslik="Ödeme kaydı yok">Paket satın alındığında ödeme durumu burada görünür.</Bos></div>;
  return (
    <div className="cc-govde">
      <SonucBildirimi />
      {cocuk?.odemeYapabilir && odemeler.some(dekontYuklenebilir) && (
        <section aria-label="Havale yapılacak hesap"><h2 className="cc-gun">Havale yapılacak hesap</h2><HavaleBilgisi banka={s.veri?.banka ?? null} /></section>
      )}
      <ul className={`cc-liste${tam ? " cc-tam" : ""}`} aria-label="Ödemeler">
        {odemeler.map((o) => {
          const g = odemeGorunumu(o.durum);
          return (
            <li key={o.id}>
              <span className="cc-saat">{gunYaz(o.olusmaAt)}</span>
              <span className="cc-ders"><strong>{odemeBasligi(o)}</strong><span className="soluk">{paraYaz(o.tutarKurus)}</span></span>
              <Etiket ton={g.ton}>{g.metin}</Etiket>
              {o.araNot && <p className="cc-ode"><strong>Not:</strong> {o.araNot}</p>}
              {cocuk && <OdemeEylemleri cocuk={cocuk} o={o} tam={tam} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OdevGovdesi({ tam }: { tam: boolean }) {
  const { cocuk } = useCocuk();
  return cocuk && <OdevListesi key={cocuk.id} cocukId={cocuk.id} tam={tam} />;
}

/** Ekranın gövdesi: çocuk seçimi + yükleme/boş durum + seçilen rapor. Web ve mobil kendi çerçevesini çizer. */
export function CocukGovdesi({ ekran, tam }: { ekran: CocukEkrani; tam?: boolean }) {
  const durum = CocukDurumu();
  return (
    <>
      <CocukSecimi {...(tam ? { tam } : {})} />
      {durum ?? (ekran === "program" ? <ProgramGovdesi tam={!!tam} /> : ekran === "katilim" ? <KatilimGovdesi tam={!!tam} /> : ekran === "odevler" ? <OdevGovdesi tam={!!tam} /> : <OdemeGovdesi tam={!!tam} />)}
    </>
  );
}
