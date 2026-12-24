import { iadeEdilebilirDers } from "@akademi/shared";
import { useRef } from "react";
import type { OgrenciIadeTalebiGorunumu, OgrenciOdemeGorunumu, OgrenciPaketGorunumu } from "./api";
import { Bildirim, Bos, Dugme, Etiket, Hata, MetinAlani, Yukleniyor } from "../../ui";
import { kisaTarihYaz } from "../../shared/tarih";
import { HavaleBilgisi } from "../banka";
import { usePaketlerim } from "./hooks";
import { DEKONT_UZANTI_METNI, IADE_METNI, ODEME_ROZETI, dekontYuklenebilir, paketBasligi, paketKapsami, paketRozeti, paraYaz } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";

export function SonucBildirimi() {
  const k = usePaketlerim();
  if (!k.sonuc) return null;
  return <Bildirim ton={k.sonuc.tamam ? "ok" : "hata"} kapat={k.sonucuKapat}>{k.sonuc.mesaj}</Bildirim>;
}

/** Gizli dosya girdisi + düğme; mobilde kamera/galeri seçeneğini tarayıcı sunar. */
export function DekontDugmesi({ odeme, tam }: { odeme: OgrenciOdemeGorunumu; tam?: boolean }) {
  const k = usePaketlerim();
  const girdi = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={girdi} type="file" accept="application/pdf,image/jpeg,image/png" hidden aria-label="Dekont dosyası"
        onChange={(e) => { const d = e.target.files?.[0]; e.target.value = ""; if (d) void k.dekontYukle(odeme.odemeId, d); }} />
      <Dugme tam={tam ?? false} disabled={!k.cevrimici} mesgul={k.yukleniyor} mesgulMetni="Yükleniyor…" onClick={() => girdi.current?.click()}>
        {odeme.dekont ? "Dekontu değiştir" : "Dekont yükle"}
      </Dugme>
    </>
  );
}

/** iyzico ödeme sayfasına götürür. Kart bilgisi bu uygulamaya hiç girilmez. */
export function KartDugmesi({ odeme, tam }: { odeme: OgrenciOdemeGorunumu; tam?: boolean }) {
  const k = usePaketlerim();
  if (!odeme.kartlaOdenebilir) return null;
  return (
    <Dugme tur="ikincil" tam={tam ?? false} disabled={!k.cevrimici} mesgul={k.kartMesgul} mesgulMetni="Ödeme sayfası açılıyor…" onClick={() => void k.kartlaOde(odeme.odemeId)}>
      Kartla öde
    </Dugme>
  );
}

/** Üstteki tek "ne yapmalıyım" satırı. */
export function YapilacakSatiri({ tam }: { tam?: boolean }) {
  const k = usePaketlerim();
  const y = k.yap;
  if (!y) return null;
  return (
    <div className="pk-yapilacak" role="status">
      <div>
        {y.tur === "dekont"
          ? <><strong>Ödemeniz bekleniyor</strong><p>{y.odeme.kartlaOdenebilir ? <>{paraYaz(y.odeme.netKurus)} tutarını kartla ödeyebilir ya da havale yapıp </> : <>{paraYaz(y.odeme.netKurus)} tutarındaki havaleyi yapın, </>}açıklamaya <span className="pk-kod">{y.odeme.eslestirmeKodu}</span> yazın ve dekontu yükleyin.</p><HavaleBilgisi banka={k.banka} /></>
          : <><strong>Ödemeniz kontrol ediliyor</strong><p>Dekontunuz alındı. Onaylanınca ders hakkınız açılır.</p></>}
      </div>
      {y.tur === "dekont" && <div className="pk-eylemler"><KartDugmesi odeme={y.odeme} tam={tam ?? false} /><DekontDugmesi odeme={y.odeme} tam={tam ?? false} /></div>}
    </div>
  );
}

function BitisMetni(p: OgrenciPaketGorunumu) {
  return p.durum === "aktif" ? `${kisaTarihYaz(p.bitisAt)} tarihine kadar` : `Bitiş ${kisaTarihYaz(p.bitisAt)}`;
}

export function PaketSatiri({ p, iadeAcik }: { p: OgrenciPaketGorunumu; iadeAcik: boolean }) {
  const k = usePaketlerim();
  const r = paketRozeti(p.durum);
  return (
    <li className="pk-satir">
      <div className="pk-metin">
        <strong>{paketBasligi(p)}</strong>
        <span className="soluk">{paketKapsami(p)}</span>
        <span className="soluk">{BitisMetni(p)}</span>
        {p.acikIadeTalebiId && <span className="soluk">İade talebiniz açık.</span>}
      </div>
      <div className="pk-sag">
        <span className="pk-kalan">{p.bakiye} / {p.dersSayisi} ders</span>
        <Etiket ton={r.ton}>{r.metin}</Etiket>
        {iadeAcik && p.iadeEdilebilir && !p.acikIadeTalebiId && <Dugme tur="metin" disabled={!k.cevrimici} onClick={() => k.iadeAc(p.id)}>İade iste</Dugme>}
      </div>
    </li>
  );
}

export function PaketListesi({ iadeAcik = true }: { iadeAcik?: boolean }) {
  const { paketler } = usePaketlerim();
  if (paketler.yukleniyor && !paketler.veri) return <Yukleniyor />;
  if (!paketler.veri && paketler.hata) return <Hata tekrar={paketler.yenile}>{paketler.hata}</Hata>;
  if (!paketler.veri?.length) return <Bos baslik="Henüz paketiniz yok.">Paket aldığınızda burada görünür.</Bos>;
  return <ul className="pk-liste" aria-label="Paketlerim">{paketler.veri.map((p) => <PaketSatiri key={p.id} p={p} iadeAcik={iadeAcik} />)}</ul>;
}

export function OdemeSatiri({ o, tam }: { o: OgrenciOdemeGorunumu; tam?: boolean }) {
  const k = usePaketlerim();
  const r = ODEME_ROZETI[o.durum];
  // Üstteki "ne yapmalıyım" satırı hesap bilgisini zaten bu ödeme için gösteriyorsa yinelenmez.
  const ustteVar = k.yap?.tur === "dekont" && k.yap.odeme.odemeId === o.odemeId;
  return (
    <li className="pk-odeme">
      <div className="pk-satir">
        <div className="pk-metin"><strong>{o.dersSayisi} derslik paket</strong><span className="soluk">{kisaTarihYaz(o.olusmaAt)}</span></div>
        <div className="pk-sag"><span className="pk-kalan">{paraYaz(o.netKurus)}</span><Etiket ton={r.ton}>{r.metin}</Etiket></div>
      </div>
      {(o.retNedeni || o.araNot) && <p className="pk-not"><strong>Not:</strong> {o.retNedeni ?? o.araNot}</p>}
      {dekontYuklenebilir(o) && (
        <div className="pk-ayrinti">
          <dl className="pk-kv"><dt>Açıklamaya yazın</dt><dd className="pk-kod">{o.eslestirmeKodu}</dd></dl>
          {!ustteVar && <HavaleBilgisi banka={k.banka} />}
          <div className="pk-dekont"><KartDugmesi odeme={o} tam={tam ?? false} /><DekontDugmesi odeme={o} tam={tam ?? false} /><span className="soluk">{o.dekont ? "Dekont yüklendi. " : ""}{DEKONT_UZANTI_METNI}</span></div>
        </div>
      )}
    </li>
  );
}

export function OdemeListesi({ tam }: { tam?: boolean }) {
  const { odemeler } = usePaketlerim();
  if (odemeler.yukleniyor && !odemeler.veri) return <Yukleniyor />;
  if (!odemeler.veri && odemeler.hata) return <Hata tekrar={odemeler.yenile}>{odemeler.hata}</Hata>;
  if (!odemeler.veri?.length) return <Bos baslik="Henüz ödemeniz yok." />;
  return <ul className="pk-liste" aria-label="Ödemelerim">{odemeler.veri.map((o) => <OdemeSatiri key={o.odemeId} o={o} {...(tam ? { tam } : {})} />)}</ul>;
}

export function IadeTalepleri() {
  const k = usePaketlerim();
  const acik: OgrenciIadeTalebiGorunumu[] = (k.iadeler.veri ?? []);
  if (!acik.length) return null;
  return (
    <section aria-label="İade taleplerim" className="pk-bolum">
      <h2>İade taleplerim</h2>
      <ul className="pk-liste">
        {acik.map((i) => (
          <li key={i.id} className="pk-satir">
            <div className="pk-metin"><strong>{i.istenenDers} ders · {paraYaz(i.hesapKurus)}</strong><span className="soluk">{IADE_METNI[i.durum] ?? i.durum}{i.retNedeni ? ` ${i.retNedeni}` : ""}</span></div>
            {i.durum === "bekliyor" && <Dugme tur="metin" disabled={!k.cevrimici} mesgul={k.iade.iptalMesgul} mesgulMetni="İptal ediliyor…" onClick={() => void k.iadeIptalEt(i.id)}>Vazgeç</Dugme>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** İade talebi formu: önizleme sunucudan (net ödenen ÷ ders sayısı × kullanılmayan); ekran tutar hesaplamaz. */
export function IadeFormu({ tam }: { tam?: boolean }) {
  const k = usePaketlerim();
  const { paket, onizleme, ders, gerekce } = k.iade;
  if (!paket) return null;
  const o = onizleme.veri;
  const kalan = o ? iadeEdilebilirDers(o) : paket.bakiye;
  const secenekler = [...new Set([1, Math.ceil(kalan / 2), kalan].filter((n) => n >= 1 && n <= kalan))];
  return (
    <form className="pk-iade" noValidate onSubmit={(e) => { e.preventDefault(); void k.iadeGonder(); }}>
      <h2>{paketBasligi(paket)}</h2>
      <p className="soluk">{paket.bakiye} ders kaldı · {BitisMetni(paket)}</p>
      <div role="group" aria-label="Kaç ders için?" className="pk-secim">
        {secenekler.map((n) => (
          <button key={n} type="button" aria-pressed={(ders ?? kalan) === n} onClick={() => k.dersSec(n === kalan ? null : n)}>{n === kalan ? `${n} (tamamı)` : n}</button>
        ))}
      </div>
      {onizleme.yukleniyor && !o && <Yukleniyor />}
      {onizleme.hata && !o && <Hata tekrar={onizleme.yenile}>{onizleme.hata}</Hata>}
      {o && (
        <dl className="pk-kv pk-ozet">
          <dt>Ödediğiniz net tutar</dt><dd>{paraYaz(o.odenenNetKurus)}</dd>
          <dt>Ders başı</dt><dd>{paraYaz(Math.round(o.odenenNetKurus / o.paketDersSayisi))}</dd>
          <dt>İade tutarı</dt><dd><strong>{paraYaz(o.iadeKurus)}</strong></dd>
        </dl>
      )}
      <MetinAlani etiket="Nedeni (isteğe bağlı)" value={gerekce} maxLength={500} onChange={(e) => k.gerekceYaz(e.target.value)} />
      <Bildirim ton="bilgi">Talep açıkken derslerinizi kullanmaya devam edebilirsiniz; tutar onay anındaki kalan derse göre yeniden hesaplanır. Yönetim iki kişiyle onaylar.</Bildirim>
      <div className="pk-eylemler">
        <Dugme type="submit" tam={tam ?? false} disabled={!k.cevrimici || !o} mesgul={k.iade.gonderiliyor} mesgulMetni="Gönderiliyor…">Talebi gönder</Dugme>
        <Dugme tur="ikincil" tam={tam ?? false} onClick={k.iadeKapat}>Vazgeç</Dugme>
      </div>
    </form>
  );
}
