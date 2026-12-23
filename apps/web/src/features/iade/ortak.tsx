import { iadeEdilebilirDers } from "@akademi/shared";
import { Bildirim, Dugme, Etiket, Girdi, Secim } from "../../ui";
import { useIade, useYeniTalep } from "./hooks";
import {
  adetMetni, dersBasi, durumGorunumu, hesapDegistiMi, iptalEdebilir, kararEngeli, kararVerebilir, kayitBasligi, paraYaz, tamamlayabilir, talepEdenMetni, tarihMetni, type Kayit,
} from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export { FinansSekmeleri } from "./sekmeler";
export const BOS_METNI = "Açık iade ya da düzeltme talebi yok. Yeni talep açtığınızda burada görünür.";

export function DurumEtiketi({ k }: { k: Kayit }) {
  const d = durumGorunumu(k);
  return <Etiket ton={d.ton} simge={d.simge}>{d.metin}</Etiket>;
}

export function Hatalar() {
  const k = useIade();
  return (
    <>
      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.hassas.sonuc && <Bildirim ton={k.hassas.sonuc.tamam ? "ok" : "hata"} kapat={() => k.hassas.setSonuc(null)}>{k.hassas.sonuc.mesaj}</Bildirim>}
    </>
  );
}

export function SatirMetni({ k }: { k: Kayit }) {
  const i = useIade();
  return (
    <span className="i-ad">
      <strong>{i.adDe(k.v.ogrenciId)} · {kayitBasligi(k)}</strong>
      <span className="soluk">Talep: {talepEdenMetni(k, i.kullaniciId)} · {tarihMetni(k.v.olusmaAt)}</span>
    </span>
  );
}

/** Yeni talep düğmeleri; her biri yalnız izni olana görünür. */
export function YeniDugmeleri({ tam }: { tam?: boolean }) {
  const k = useIade();
  const iade = k.izinler.includes("iade.talep");
  const duz = k.izinler.includes("hak.duzelt");
  if (!iade && !duz) return null;
  return (
    <div className={tam ? "i-dugmeler i-dugmeler-tam" : "i-dugmeler"}>
      {iade && <Dugme tur="ikincil" tam={!!tam} disabled={!k.cevrimici} onClick={() => k.setMod("yeni-iade")}>Yeni iade talebi</Dugme>}
      {duz && <Dugme tur="metin" tam={!!tam} disabled={!k.cevrimici} onClick={() => k.setMod("yeni-duzeltme")}>Hak düzeltme talebi</Dugme>}
    </div>
  );
}

const ADIMLAR = ["Talep edildi", "İkinci kişi onayı", "Banka işlemi", "Kayıt kapanır"] as const;

function iadeAdimi(d: string): number {
  if (d === "bekliyor") return 1;
  if (d === "onaylandi") return 2;
  if (d === "tamamlandi") return 4;
  return -1;
}

/** Seçili talebin ayrıntısı. İadede tutar talepte dondurulmuş hesaptır; güncel hesap farklıysa uyarı çıkar. */
export function Ayrinti({ k }: { k: Kayit }) {
  const i = useIade();
  const ad = i.adDe(k.v.ogrenciId);
  return (
    <div className="i-ayrinti">
      <div className="i-baslik">
        <div>
          <h2>{k.tur === "iade" ? "İade talebi" : "Hak düzeltme"} · {ad}</h2>
          <p className="soluk">Talep: {talepEdenMetni(k, i.kullaniciId)} · {tarihMetni(k.v.olusmaAt)}</p>
        </div>
        <DurumEtiketi k={k} />
      </div>
      {k.tur === "iade" ? <IadeAyrinti k={k} /> : (
        <dl className="i-kv">
          <dt>Düzeltme</dt><dd><strong>{adetMetni(k.v.adet)} ders</strong></dd>
          <dt>Para etkisi</dt><dd>Yok</dd>
          <dt>Gerekçe</dt><dd>{k.v.gerekce}</dd>
          {k.v.karar?.neden && (<><dt>{k.v.durum === "reddedildi" ? "Ret nedeni" : "Not"}</dt><dd>{k.v.karar.neden}</dd></>)}
        </dl>
      )}
    </div>
  );
}

function IadeAyrinti({ k }: { k: Extract<Kayit, { tur: "iade" }> }) {
  const i = useIade();
  const t = k.v;
  const g = i.guncelHesap;
  const adim = iadeAdimi(t.durum);
  return (
    <>
      <dl className="i-kv">
        {g && (<><dt>Ödenen net tutar</dt><dd>{paraYaz(g.odenenNetKurus)}</dd><dt>Paket · kullanılmayan</dt><dd>{g.paketDersSayisi} ders · {g.kullanilmayanDers} ders</dd><dt>Ders başı</dt><dd>{paraYaz(dersBasi(g))}</dd></>)}
        <dt>İade ({t.istenenDers} ders)</dt><dd><strong>{paraYaz(t.hesapKurus)}</strong></dd>
        {t.gerekce && (<><dt>Gerekçe</dt><dd>{t.gerekce}</dd></>)}
        {t.karar?.neden && (<><dt>{t.durum === "reddedildi" ? "Ret nedeni" : "Not"}</dt><dd>{t.karar.neden}</dd></>)}
        {t.bankaReferansi && (<><dt>Banka referansı</dt><dd className="i-kod">{t.bankaReferansi}</dd></>)}
      </dl>
      <p className="i-bilgi">Liste fiyatı değil ödenen net tutar esas alınır. Telafi ve açılış hakları hesaba girmez. Formül sürüm {t.formulSurumu}.</p>
      {g && g.istisnaHakSayisi > 0 && (
        <p className="i-uyari" role="status">
          {g.istisnaHakSayisi} hak istisna ile geri verilmişti{g.istisnaVerenler?.length ? ` (veren: ${g.istisnaVerenler.join(", ")})` : ""}. Karar verirken bunu göz önüne alın.
        </p>
      )}
      {hesapDegistiMi(t, g) && (
        <p className="i-uyari" role="alert">Kalan hak talepten sonra değişti (şu an {g!.iadeDers} ders · {paraYaz(g!.iadeKurus)}). Bu talep onaylanamaz; iptal edip yeniden açın.</p>
      )}
      {adim > 0 && (
        <ol className="i-adimlar" aria-label="İade adımları">
          {ADIMLAR.map((a, n) => <li key={a} data-durum={n < adim ? "bitti" : n === adim ? "simdi" : "sirada"}>{a}</li>)}
        </ol>
      )}
    </>
  );
}

/** Karar, iptal ve "iade yapıldı". Engel varsa nedeni yazılır; asıl denetim sunucudadır. */
export function Eylemler({ k, tam }: { k: Kayit; tam?: boolean }) {
  const i = useIade();
  const ad = i.adDe(k.v.ogrenciId);
  const engel = kararEngeli(k, i.kullaniciId, i.izinler);
  const karar = kararVerebilir(k, i.kullaniciId, i.izinler);
  const iptal = iptalEdebilir(k, i.kullaniciId, i.izinler);
  const tamamla = tamamlayabilir(k, i.izinler);
  const kapali = !i.cevrimici;
  const sapma = k.tur === "iade" && hesapDegistiMi(k.v, i.guncelHesap);
  if (!karar && !iptal && !tamamla && !engel) return null;
  const sinif = tam ? "i-dugmeler i-dugmeler-tam" : "i-dugmeler";
  return (
    <div className="i-eylem">
      {engel && <p className="i-uyari" role="status">{engel}</p>}
      {tamamla && (
        <div className="i-tamamla">
          <Girdi
            etiket="Banka referansı"
            aciklama="Parayı bankadan gönderdikten sonra işlem referansını yazın. Referans denetim kaydına yazılmaz."
            value={i.bankaRef}
            maxLength={80}
            autoComplete="off"
            hata={i.bankaRefHata}
            onChange={(e) => i.setBankaRef(e.target.value)}
          />
          <Dugme tam={!!tam} disabled={kapali || sapma} onClick={() => i.tamamlaBaslat(k)}>İade yapıldı…</Dugme>
        </div>
      )}
      {(karar || iptal) && (
        <div className={sinif}>
          {karar && <Dugme tam={!!tam} disabled={kapali || sapma} onClick={() => i.hassas.baslat({ tur: "onayla", k, ad })}>Onayla…</Dugme>}
          {karar && <Dugme tur="ikincil" tam={!!tam} disabled={kapali} onClick={() => i.hassas.baslat({ tur: "reddet", k, ad })}>Reddet…</Dugme>}
          {iptal && <Dugme tur="metin" tam={!!tam} disabled={kapali} onClick={() => i.hassas.baslat({ tur: "iptal", k, ad })}>Talebi iptal et</Dugme>}
        </div>
      )}
    </div>
  );
}

/** Yeni iade ya da düzeltme talebi. Tutar sunucunun önizlemesidir; ekranda hesaplanmaz. */
export function YeniTalepFormu({ tur, tam }: { tur: "iade" | "duzeltme"; tam?: boolean }) {
  const f = useYeniTalep(tur);
  const i = useIade();
  const o = f.onizleme;
  return (
    <form className="i-form" noValidate onSubmit={(e) => { e.preventDefault(); f.gonder(); }}>
      <h2>{tur === "iade" ? "Yeni iade talebi" : "Hak düzeltme talebi"}</h2>
      <p className="soluk">
        {tur === "iade"
          ? "Talep açılınca hak düşmez. Başka bir yetkili onaylar, Finans parayı bankadan gönderip referansı girer."
          : "Yalnız ders adedi değişir, para etkisi yok. Talebi açan onaylayamaz; kalan hakkı eksiye düşüren düzeltme onaylanmaz."}
      </p>
      <Secim etiket="Öğrenci" value={f.ogrenciId} onChange={(e) => f.ogrenciSec(e.target.value)} secenekler={[{ deger: "", metin: "Öğrenci seçin" }, ...f.ogrenciler]} />
      {f.ogrenciId && (
        f.paketYukleniyor ? <p className="soluk">Paketler yükleniyor…</p>
          : f.paketler.length === 0 ? <p className="i-uyari" role="status">Bu öğrencinin ödemesi onaylanmış paketi yok.</p>
            : (
              <Secim
                etiket="Paket"
                value={f.paketId}
                onChange={(e) => f.paketSec(e.target.value)}
                secenekler={[{ deger: "", metin: "Paket seçin" }, ...f.paketler.map((p) => ({ deger: p.ogrenciPaketiId, metin: `${p.dersSayisi} ders · ${p.dersTuru === "grup" ? "Grup" : "Bireysel"} · ${paraYaz(p.netKurus)} · ${tarihMetni(p.olusmaAt)}` }))]}
              />
            )
      )}
      {f.paketId && f.tamOnizleme && (
        <p className="soluk">Kullanılmayan ders: {f.tamOnizleme.kullanilmayanDers} (telafi ve açılış hakları hariç){tur === "iade" ? ` · iade edilebilir: ${iadeEdilebilirDers(f.tamOnizleme)} ders` : ""}</p>
      )}
      {tur === "iade" && f.paketId && !f.iadeEngeli && (
        <>
          <Girdi
            etiket="İade edilecek ders"
            aciklama="Boş bırakırsanız iade edilebilir derslerin tamamı."
            inputMode="numeric"
            value={f.istenenHam}
            hata={f.istenenHata}
            onChange={(e) => f.setIstenenHam(e.target.value)}
          />
          {o && (
            <dl className="i-kv i-onizleme" aria-label="İade önizlemesi">
              <dt>Ödenen net tutar</dt><dd>{paraYaz(o.odenenNetKurus)}</dd>
              <dt>Ders başı</dt><dd>{paraYaz(dersBasi(o))}</dd>
              <dt>İade ({o.iadeDers} ders)</dt><dd><strong>{paraYaz(o.iadeKurus)}</strong></dd>
              <dt>İade sonrası akademide kalan</dt><dd>{paraYaz(o.kalanIadeKurus)}</dd>
            </dl>
          )}
          {o && o.istisnaHakSayisi > 0 && <p className="i-uyari" role="status">{o.istisnaHakSayisi} hak istisna ile geri verilmişti; onaylayan bunu görür.</p>}
        </>
      )}
      {tur === "iade" && f.iadeEngeli && <p className="i-uyari" role="status">{f.iadeEngeli}</p>}
      {tur === "duzeltme" && f.paketId && (
        <Girdi
          etiket="Düzeltme (ders)"
          aciklama="Eklemek için +2, düşmek için −1 gibi yazın."
          inputMode="text"
          value={f.adetHam}
          hata={f.adetHata ?? f.adetUyari}
          onChange={(e) => f.setAdetHam(e.target.value)}
        />
      )}
      <div className={tam ? "i-dugmeler i-dugmeler-tam" : "i-dugmeler"}>
        <Dugme type="submit" tam={!!tam} disabled={!i.cevrimici || !f.paketId}>Talebi aç…</Dugme>
        <Dugme tur="metin" tam={!!tam} onClick={f.vazgec}>Vazgeç</Dugme>
      </div>
    </form>
  );
}
