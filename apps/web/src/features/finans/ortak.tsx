import type { SatisGorunumu } from "./api";
import { Bildirim, Dugme, Etiket } from "../../ui";
import { useFinans } from "./hooks";
import { durumGorunumu, gecenSure, INCELEME_METNI, onayEngeli, onaySonucuMetni, paketOzetiMetni, paraYaz, yontemMetni } from "./model";
import type { IncelemeDurumu } from "./api";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const BOS_METNI = "Onay bekleyen ödeme yok. Yeni satış ve dekont geldikçe burada görünür.";

export function DurumEtiketi({ s }: { s: SatisGorunumu }) {
  const d = durumGorunumu(s.odeme?.durum ?? "");
  const metin = s.odeme?.durum === "bekleniyor" && s.odeme.yontem === "elden" ? "Makbuz kayıtlı" : d.metin;
  return <Etiket ton={d.ton} simge={d.simge}>{metin}</Etiket>;
}

/** Kuyruk satırının alt yazısı: paket, yöntem, süre. */
export function SatirAlt({ s, simdi }: { s: SatisGorunumu; simdi: number }) {
  return <>{s.dersSayisi} ders · {s.odeme ? yontemMetni(s.odeme.yontem) : ""} · {gecenSure(s.olusmaAt, simdi)}</>;
}

export function Hatalar() {
  const k = useFinans();
  return (
    <>
      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.yazmaHatasi && <Bildirim ton="hata">{k.yazmaHatasi}</Bildirim>}
      {k.sonuc && <Bildirim ton={k.sonuc.tamam ? "ok" : "hata"} kapat={k.sonucuKapat}>{k.sonuc.mesaj}</Bildirim>}
      {k.hassas.sonuc && !k.hassas.sonuc.tamam && <Bildirim ton="hata">{k.hassas.sonuc.mesaj}</Bildirim>}
      {k.hassas.sonuc?.tamam && <Bildirim ton="ok" kapat={() => k.hassas.setSonuc(null)}>{k.hassas.sonuc.mesaj}</Bildirim>}
    </>
  );
}

/** Seçili ödemenin ayrıntısı: tutarlar, kod, not, dekont ve onayda olacaklar. Web sağ sütun, mobil kart gövdesi. */
export function Ayrinti({ s }: { s: SatisGorunumu }) {
  const k = useFinans();
  const o = s.odeme!;
  return (
    <div className="f-ayrinti">
      <div className="f-baslik">
        <div>
          <h2>{k.adDe(s)}</h2>
          <p className="soluk">{paketOzetiMetni(s)}</p>
        </div>
        <DurumEtiketi s={s} />
      </div>
      <dl className="f-kv">
        <dt>Liste fiyatı</dt><dd>{paraYaz(s.listeKurus)}</dd>
        <dt>İndirim</dt><dd>{s.indirimKurus > 0 ? `−${paraYaz(s.indirimKurus)}` : "—"}</dd>
        <dt>Ödenmesi gereken</dt><dd><strong>{paraYaz(o.tutarKurus)}</strong></dd>
        <dt>Yöntem</dt><dd>{yontemMetni(o.yontem)}</dd>
        <dt>Açıklama kodu</dt><dd className="f-kod">{o.eslestirmeKodu}</dd>
        {o.referans && (<><dt>{o.yontem === "elden" ? "Makbuz" : "Referans"}</dt><dd>{o.referans}</dd></>)}
        {o.notMetni && (<><dt>Not</dt><dd>{o.notMetni}</dd></>)}
        {o.araNot && (<><dt>Öğrenciye not</dt><dd>{o.araNot}</dd></>)}
      </dl>
      <Dekont s={s} />
      <p className="f-bilgi">Onayda: {onaySonucuMetni(s)}</p>
    </div>
  );
}

function Dekont({ s }: { s: SatisGorunumu }) {
  const k = useFinans();
  const d = s.odeme?.dekont;
  if (s.odeme?.yontem === "elden") return <p className="soluk">Elden ödemede dekont istenmez; makbuz notunu kontrol edin.</p>;
  if (!d) return <p className="f-uyari" role="status">Dekont henüz yüklenmedi. Yüklenene kadar onaylanamaz.</p>;
  return (
    <div className="f-dekont">
      <span>dekont.{d.tur} · {Math.max(1, Math.round(d.bayt / 1024))} KB</span>
      <Dugme tur="ikincil" disabled={!k.cevrimici} mesgul={k.dekontMesgul} mesgulMetni="İndiriliyor…" onClick={() => void k.dekontAc(s)}>Dekontu indir</Dugme>
      {k.dekontHatasi && <p className="alan-hata" role="alert">{k.dekontHatasi}</p>}
      <p className="soluk">Dekonttaki tutarı ve açıklama kodunu kontrol edin. Her görüntüleme denetime yazılır.</p>
    </div>
  );
}

/** Onay, ara sonuç ve ret. Dört göz veya eksik dekont varsa onay kapalıdır ve nedeni yazılır. */
export function Eylemler({ s, tam }: { s: SatisGorunumu; tam?: boolean }) {
  const k = useFinans();
  const o = s.odeme!;
  const engel = onayEngeli(s, k.kullaniciId, k.ikinciKisi);
  const ad = k.adDe(s);
  const incele = (durum: IncelemeDurumu) => k.hassas.baslat({ tur: "incele", odemeId: o.id, ad, tutarKurus: o.tutarKurus, durum });
  const kapali = !k.cevrimici;
  return (
    <div className="f-eylem">
      {engel && <p className="f-uyari" role="status">{engel}</p>}
      <div className={tam ? "f-dugmeler f-dugmeler-tam" : "f-dugmeler"}>
        <Dugme tam={!!tam} disabled={kapali || !!engel} mesgul={k.mesgul} mesgulMetni="Onaylanıyor…" onClick={() => void k.onayla(s)}>Onayla</Dugme>
        {(["eksik_bilgi", "tutar_uyusmazligi"] as const).map((d) => (
          <Dugme key={d} tur="ikincil" tam={!!tam} disabled={kapali} onClick={() => incele(d)}>{INCELEME_METNI[d].dugme}</Dugme>
        ))}
        <Dugme tur="metin" tam={!!tam} disabled={kapali} onClick={() => k.hassas.baslat({ tur: "reddet", odemeId: o.id, ad, tutarKurus: o.tutarKurus })}>Reddet…</Dugme>
      </div>
      <p className="soluk">Ret ve “eksik bilgi” gerekçe ister; öğrenci notu görür. Reddedilirse hak yazılmaz.</p>
    </div>
  );
}
