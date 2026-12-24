import { useState } from "react";
import { Link } from "react-router";
import { Bildirim, Dugme, Doluluk, DersDurumu, Girdi } from "../../ui";
import { izinVarMi, useOturum } from "../../app/oturum";
import { useSorgu } from "../../shared/sorgu";
import { gunYaz, kisaTarihYaz, saatYaz } from "../../shared/tarih";
import { durumBul, KATILIM_DURUMLARI, RANDEVU_DURUMLARI } from "../../shared/durumSozlugu";
import { Etiket } from "../../ui";
import type { IslemOzeti } from "../../app/hassasIslem";
import { dersApi, type OturumGorunumu, type PersonelRandevuGorunumu } from "./api";
import { duzenlenebilirMi } from "../dersplan/duzenle";
import { useDersler, type DersIslemi } from "./hooks";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const BOS_METNI = "Henüz ders yok. İlk dersi planlayın.";
export const SINIF_METNI = { yas_13_alti: "13 yaş altı", yas_13_17: "13-17 yaş", yas_18_ustu: "18 yaş ve üstü" } as const;
export const turMetni = (t: string) => (t === "grup" ? "Grup" : "Bireysel");
export const zaman = (o: Pick<OturumGorunumu, "baslangicAt" | "bitisAt">) => `${gunYaz(o.baslangicAt)}, ${saatYaz(o.baslangicAt)}-${saatYaz(o.bitisAt)}`;
export const minEksik = (o: OturumGorunumu) => (o.durum === "yayinda" && o.randevuSayisi < o.min ? `Min ${o.min}, ${o.randevuSayisi} kayıt` : null);

export function islemOzeti(i: DersIslemi): IslemOzeti {
  return {
    baslik: "Dersi iptal et", onayMetni: "Dersi iptal et",
    satirlar: [
      `${i.oturum.kursAd}, ${zaman(i.oturum)}`,
      i.etkilenen > 0 ? `${i.etkilenen} öğrenci etkilenir. Hakları korunur, ${i.telafi} telafi tanımlanır.` : "Randevusu olan öğrenci yok.",
      "Kişi bilgisi yazmayın.",
    ],
  };
}

export function SonucBildirimi() {
  const o = useDersler();
  const s = o.akis.sonuc ?? o.sonuc;
  if (!s) return null;
  return <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={() => { o.sonucuKapat(); o.akis.setSonuc(null); }}>{s.mesaj}</Bildirim>;
}

/**
 * Gösterim durumu: API oturum durumu + doluluk verir, ekran sözlük koduna çevirir (faz1/03 bölüm 0). Devam ediyor için cihaz saati kullanılır
 * (liste sunucu saati taşımaz); yalnız başlangıç-bitiş aralığındaki yayında derste görünür.
 */
export function gosterimDurumu(o: OturumGorunumu, simdi: number = Date.now()): string {
  if (o.durum !== "yayinda") return o.durum;
  if (simdi >= Date.parse(o.baslangicAt) && simdi < Date.parse(o.bitisAt)) return "devam_ediyor";
  if (o.randevuSayisi >= o.max) return "kontenjan_doldu";
  if (o.randevuSayisi === 0) return "rezervasyona_acik";
  return o.randevuSayisi < o.min ? "min_eksik" : "kesinlesti";
}

export function Durum({ o }: { o: OturumGorunumu }) {
  // Tek hücre: durum ve "Planlama değişti" rozeti alt alta durur, ızgarada ayrı sütuna taşıp başlıkla çakışmaz.
  return <span className="durum-sarma"><DersDurumu durum={gosterimDurumu(o)} planDegisti={!!o.planDegistiAt && o.durum !== "iptal"} /></span>;
}

function RandevuDurumu({ r }: { r: PersonelRandevuGorunumu }) {
  const d = r.katilim ? durumBul(KATILIM_DURUMLARI, r.katilim) : durumBul(RANDEVU_DURUMLARI, r.durum);
  return <Etiket ton={d.ton} simge={d.simge}>{d.metin}</Etiket>;
}

/** Öğrenci listesi: ad + yaş sınıfı + durum. Doğum tarihi, telefon, veli yok (personel görünümü). */
export function Randevulari({ sinir }: { sinir?: number }) {
  const o = useDersler();
  const [onayda, setOnayda] = useState<string | null>(null);
  const l = o.randevular.veri;
  if (o.randevular.yukleniyor) return <p className="soluk">Yükleniyor…</p>;
  if (!l) return o.randevular.hata ? <p role="alert">{o.randevular.hata}</p> : null;
  const aktif = l.filter((r) => r.durum !== "iptal");
  if (aktif.length === 0) return <p className="soluk">Randevusu olan öğrenci yok.</p>;
  const gorunen = sinir ? aktif.slice(0, sinir) : aktif;
  return (
    <>
      <ul className="dr-ogrenciler">
        {gorunen.map((r) => (
          <li key={r.id}>
            <span><Link to="/dersler" state={{ ogrenci: { id: r.ogrenciId, adSoyad: r.ogrenciAd } }} className="satir-dugme" title="Bütün randevuları">{r.ogrenciAd}</Link> <span className="soluk">{SINIF_METNI[r.yasSinifi]}</span></span>
            <RandevuDurumu r={r} />
            {onayda !== r.id && o.randevuYazabilir && r.durum === "onaylandi" && r.iptalEdilebilir && (
              <Dugme tur="metin" disabled={!o.cevrimici || o.randevuIptalMesgul} aria-label={`İptal et: ${r.ogrenciAd}`} onClick={() => setOnayda(r.id)}>İptal et</Dugme>
            )}
            {onayda === r.id && (
              <div className="dr-iptal-onay" role="group" aria-label={`${r.ogrenciAd} randevusunun iptali`}>
                <p>Randevu iptal edilsin mi? 1 ders hakkı geri verilir; öğrenci ve öğretmen bildirim alır.</p>
                <Dugme disabled={!o.cevrimici || o.randevuIptalMesgul} onClick={() => { setOnayda(null); void o.randevuIptal(r.id); }}>Randevuyu iptal et</Dugme>
                <Dugme tur="metin" onClick={() => setOnayda(null)}>Vazgeç</Dugme>
              </div>
            )}
          </li>
        ))}
      </ul>
      {sinir && aktif.length > sinir && <p className="soluk">{aktif.length} öğrencinin tümü masaüstünde görünür.</p>}
    </>
  );
}

/** Dolu derste yer açılınca haber isteyen öğrenciler; kimse yoksa bölüm çıkmaz (kararlar/18). Yer kendiliğinden verilmez. */
export function Bekleyenler({ dersId }: { dersId: string }) {
  const gorur = izinVarMi(useOturum(), "randevu.goruntule");
  const l = useSorgu(gorur ? `ders-oturumlari/${dersId}/bekleyenler` : null, (s) => dersApi.bekleyenler(dersId, s)).veri;
  if (!l || l.length === 0) return null;
  return (
    <section aria-label="Yer bekleyenler">
      <h3>Yer bekleyenler</h3>
      <ul className="dr-ogrenciler">{l.map((b) => <li key={b.ogrenciId}><strong>{b.ad}</strong><span className="soluk">{b.bildirildiAt ? "Haber verildi" : kisaTarihYaz(b.eklenmeAt)}</span></li>)}</ul>
    </section>
  );
}

/** Öğrenci ekleme: arama + seçim + "Randevuyu oluştur". Hak sunucuda seçilir (L-15), ekran hak göstermez. */
export function OgrenciEkleme({ tam }: { tam?: boolean }) {
  const o = useDersler();
  const aday = o.adaylar.veri ?? [];
  return (
    <div className="dr-ekle">
      <Girdi data-ilk-odak="" etiket="Öğrenci ara" type="search" autoComplete="off" placeholder="Öğrencinin adı" value={o.ara} onChange={(e) => o.araYaz(e.target.value)} />
      {o.ara.trim().length >= 2 && o.adaylar.veri && aday.length === 0 && <p className="soluk">&lsquo;{o.ara.trim()}&rsquo; ile eşleşen öğrenci yok.</p>}
      <ul className="dr-adaylar">
        {aday.slice(0, 8).map((a) => (
          <li key={a.id}>
            <button type="button" className="dr-aday" aria-pressed={a.id === o.ogrenciId} onClick={() => o.ogrenciSec(a.id)}>
              <strong>{a.adSoyad}</strong> <span className="soluk">{SINIF_METNI[a.yasSinifi]}</span>
            </button>
          </li>
        ))}
      </ul>
      <SonucBildirimi />
      <Dugme tam={!!tam} disabled={!o.cevrimici || !o.ogrenciId || o.randevuMesgul} mesgul={o.randevuMesgul} mesgulMetni="Oluşturuluyor…" onClick={() => void o.randevuOlustur()}>Randevuyu oluştur</Dugme>
      <p className="soluk">Bu işlem denetim kaydına yazılır.</p>
      <Dugme tur="metin" tam={!!tam} onClick={o.ekleKapat}>Vazgeç</Dugme>
    </div>
  );
}

/** Eylemler duruma ve yetkiye göre: yetkisiz çizilmez. */
export function Eylemler({ o, tam }: { o: OturumGorunumu; tam?: boolean }) {
  const d = useDersler();
  const t = !!tam;
  if (!d.duzenlenebilir) return null;
  const yazilabilir = o.durum === "taslak" || o.durum === "yayinda";
  return (
    <div className="dr-eylemler">
      {o.durum === "taslak" && <Dugme tam={t} disabled={!d.cevrimici || d.durumMesgul} onClick={() => void d.durumDegistir("yayinla")}>Yayınla</Dugme>}
      {o.durum === "yayinda" && d.randevuYazabilir && <Dugme tam={t} disabled={!d.cevrimici} onClick={d.ekleAc}>Öğrenci ekle</Dugme>}
      {o.durum === "yayinda" && o.randevuSayisi === 0 && <Dugme tur="ikincil" tam={t} disabled={!d.cevrimici || d.durumMesgul} onClick={() => void d.durumDegistir("yayindanAl")}>Yayından al</Dugme>}
      {duzenlenebilirMi(o) && <Dugme tur="ikincil" tam={t} disabled={!d.cevrimici} onClick={d.duzenleAc}>Düzenle</Dugme>}
      {(o.durum === "iptal" || !!o.planDegistiAt) && <Dugme tur="ikincil" tam={t} onClick={() => d.etkilenenAc(o.id)}>Etkilenenler</Dugme>}
      {yazilabilir && <Dugme tur="metin" tam={t} disabled={!d.cevrimici} onClick={() => void d.iptalBaslat()}>Dersi iptal et</Dugme>}
    </div>
  );
}

export function AyrintiSatirlari({ o }: { o: OturumGorunumu }) {
  return (
    <dl className="ayrinti">
      <dt>Zaman</dt><dd>{zaman(o)}</dd>
      <dt>Öğretmen</dt><dd>{o.ogretmenAd}</dd>
      <dt>Tür</dt><dd>{turMetni(o.tur)} · {o.sureDk} dk</dd>
      <dt>Doluluk</dt><dd><Doluluk dolu={o.randevuSayisi} max={o.max} min={o.min} /></dd>
      <dt>Durum</dt><dd><Durum o={o} /></dd>
    </dl>
  );
}
