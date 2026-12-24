import { useEffect, useRef } from "react";
import { Link } from "react-router";
import type { IslemOzeti } from "../../app/hassasIslem";
import { Bildirim, Dugme, Etiket } from "../../ui";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { hataMetni } from "../../shared/hata";
import type { OgretmenDersGorunumu, OgretmenDersKaydi, YoklamaDurumu } from "./api";
import { aktifMi, useOgretmenGun, type DersIslemi } from "./hooks";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const BOS_BUGUN = "Bugün dersiniz yok.";
export const ADLAR: Record<YoklamaDurumu, { metin: string; simge: string }> = {
  katildi: { metin: "Katıldı", simge: "✓" },
  gec_katildi: { metin: "Geç katıldı", simge: "◔" },
  katilmadi: { metin: "Katılmadı", simge: "✕" },
};
export const zaman = (d: Pick<OgretmenDersGorunumu, "baslangicAt" | "bitisAt">) => `${saatYaz(d.baslangicAt)}-${saatYaz(d.bitisAt)}`;
export const gun = (d: Pick<OgretmenDersGorunumu, "baslangicAt">) => gunYaz(d.baslangicAt);

export function islemOzeti(i: DersIslemi): IslemOzeti {
  return {
    baslik: "Dersi yapamadım", onayMetni: "Yapılamadı olarak bildir",
    satirlar: [
      `${i.ders.kursAd}, ${gun(i.ders)} ${zaman(i.ders)}`,
      "Öğrencilerin hakkı korunur, telafi hemen tanımlanır. Yönetime bildirilir. Bu bildirim geri alınamaz.",
      `${i.etkilenen} öğrenci etkilenir.`,
      "Kişi bilgisi yazmayın.",
    ],
  };
}

/** Ders bitti, yoklama eksik ve öğretmene kapalı: artık yönetim girer. */
export const suresiDoldu = (d: OgretmenDersGorunumu) => d.durum === "yayinda" && d.yoklamaEksik > 0 && !d.eylemler.yoklamaGirilebilir && Date.parse(d.bitisAt) < Date.now();

/** Satır eylemi sunucudan (`eylemler`): tamamlandıysa işaret, yoklama açıksa "Yoklama gir", değilse eylem yok. */
export function EylemEtiketi({ d }: { d: OgretmenDersGorunumu }): string | null {
  if (d.durum === "tamamlandi") return "✓ Tamamlandı";
  if (d.durum === "iptal") return "İptal edildi";
  if (d.eylemler.yoklamaGirilebilir) return "Yoklama gir";
  return suresiDoldu(d) ? "Süre doldu, yönetim girecek" : null;
}

export function SonucBildirimi() {
  const o = useOgretmenGun();
  const s = o.akis.sonuc ?? o.sonuc;
  return s ? <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={o.sonucuKapat}>{s.mesaj}</Bildirim> : null;
}

/** Yoklaması bekleyen dersler: girilene ya da süresi dolana kadar ekranda kalır, kapatma düğmesi yok (kararlar/20). */
export function YoklamaBekleyenler() {
  const o = useOgretmenGun();
  const l = o.yoklamaBekleyen;
  if (l.length === 0) return null;
  return (
    <section className="og-yoklama-bekliyor" aria-label="Yoklaması bekleyen dersler">
      <h2>{l.length === 1 ? "1 dersin yoklaması bekliyor" : `${l.length} dersin yoklaması bekliyor`}</h2>
      <ul>{l.map((d) => <li key={d.id}><Link to={`/bugun/${d.id}`}><span><strong>{d.kursAd}</strong><br />{gun(d)}, {zaman(d)}</span><span>Yoklama gir</span></Link></li>)}</ul>
    </section>
  );
}

/** Sıradaki derste kimler var: öğretmen derse girmeden görür. */
export function SiradakiAdlar() {
  const { siradakiKayitlar } = useOgretmenGun();
  if (siradakiKayitlar.length === 0) return null;
  return <ul className="og-adlar" aria-label="Öğrenciler">{siradakiKayitlar.map((k) => <li key={k.randevuId}>{k.ogrenciAd}</li>)}</ul>;
}

/** Yoklama kapısı: ders başlamadıysa ya da süre dolduysa sunucu saatine göre açıklama (karar için `yoklamaGirilebilir` esastır). */
export function YoklamaKapali({ d, sunucuSaati }: { d: OgretmenDersGorunumu; sunucuSaati: string }) {
  if (d.eylemler.yoklamaGirilebilir || d.durum !== "yayinda") return null;
  const simdi = Date.parse(sunucuSaati);
  return <p className="soluk" role="status">{simdi < Date.parse(d.baslangicAt) ? "Yoklama ders başlayınca açılır." : "Yoklama süresi doldu. Yoklamayı yönetim girecek."}</p>;
}

/** Öğrenci başına 3 durumlu `radiogroup`. Tamamlanmış derste salt okunur. Ad + yaş sınıfı dışında kişi verisi yok. */
export function YoklamaSatiri({ k, d, tam }: { k: OgretmenDersKaydi; d: OgretmenDersGorunumu; tam?: boolean }) {
  const o = useOgretmenGun();
  const secili = o.deger(k);
  const kapali = !d.eylemler.yoklamaGirilebilir;
  const eksik = o.eksikGoster && secili === undefined;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (eksik && o.eksik[0]?.randevuId === k.randevuId) ref.current?.scrollIntoView?.({ block: "center" });
  }, [eksik, o.eksik, k.randevuId]);
  return (
    <li ref={ref} className={eksik ? "og-yoklama-satir og-eksik-satir" : "og-yoklama-satir"}>
      <strong>{k.ogrenciAd}</strong>
      {kapali ? (
        <span>{secili ? <Etiket ton={secili === "katilmadi" ? "sorun" : secili === "katildi" ? "ok" : "uyari"} simge={ADLAR[secili].simge}>{ADLAR[secili].metin}</Etiket> : <span className="soluk">Girilmedi</span>}</span>
      ) : (
        <div className={tam ? "og-grup og-grup-tam" : "og-grup"} role="radiogroup" aria-label={`${k.ogrenciAd} yoklaması`}>
          {(Object.keys(ADLAR) as YoklamaDurumu[]).map((durum) => (
            <button key={durum} type="button" role="radio" aria-checked={secili === durum} className="og-radyo" onClick={() => o.isaretle(k.randevuId, durum)}>
              <span aria-hidden="true">{ADLAR[durum].simge}</span> {ADLAR[durum].metin}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

export function YoklamaListesi({ tam }: { tam?: boolean }) {
  const o = useOgretmenGun();
  const d = o.ders;
  if (!d) return null;
  const aktif = o.kayitlar.filter(aktifMi);
  const tamamlandi = d.durum === "tamamlandi";
  const liste = tamamlandi ? o.kayitlar : aktif;
  if (liste.length === 0) return <p className="soluk">Bu derste kayıtlı öğrenci yok.</p>;
  return (
    <>
      {o.eksikGoster && o.eksik.length > 0 && <Bildirim ton="hata">{hataMetni("KATILIM_EKSIK", { eksikSayisi: o.eksik.length })}</Bildirim>}
      <ul className="og-yoklama">{liste.map((k) => <YoklamaSatiri key={k.randevuId} k={k} d={d} {...(tam ? { tam } : {})} />)}</ul>
    </>
  );
}

/** Tamamlama özeti: sayılar ve "Katılmadı" olanların hakkı geri verilmez uyarısı. */
export function TamamlaOzeti({ tam }: { tam?: boolean }) {
  const o = useOgretmenGun();
  const sayi = (d: YoklamaDurumu) => o.aktif.filter((k) => o.deger(k) === d).length;
  const katilmayan = o.aktif.filter((k) => o.deger(k) === "katilmadi").map((k) => k.ogrenciAd);
  return (
    <div className="onay">
      <h2>Dersi tamamla</h2>
      <p>Katıldı {sayi("katildi")} · Geç katıldı {sayi("gec_katildi")} · Katılmadı {sayi("katilmadi")}</p>
      {katilmayan.length > 0 && <p><strong>{katilmayan.join(" ve ")} için ders hakkı geri verilmez.</strong></p>}
      <p className="soluk">Dersi tamamlayınca değiştiremezsiniz.</p>
      <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
        <Dugme tam={!!tam} disabled={!o.cevrimici || o.tamamlaMesgul} mesgul={o.tamamlaMesgul} mesgulMetni="Kaydediliyor…" onClick={() => void o.tamamlaGonder()}>Dersi tamamla</Dugme>
        <Dugme tur="metin" tam={!!tam} onClick={o.ozetKapat}>Geri dön</Dugme>
      </div>
    </div>
  );
}
