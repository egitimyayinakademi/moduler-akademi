import { useMemo, useState } from "react";
import type { OturumGorunumu, PlanOnizlemesi, EtkilenenlerListesi } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { gecersizKil, useSorgu } from "../../shared/sorgu";
import { gunAnahtar, gunYaz, saatYaz } from "../../shared/tarih";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { Bildirim, Dugme, Girdi, MetinAlani, Secim } from "../../ui";
import { ogretmenApi } from "../ogretmen/api";
import { yerelAn } from "./hooks";

export const GEREKCE_METNI = "Derse 24 saatten az kaldı; bu değişiklik istisna olarak kaydedilir.";
const zamanMetni = (a: { baslangicAt: string; bitisAt: string }) => `${gunYaz(a.baslangicAt)} ${saatYaz(a.baslangicAt)}-${saatYaz(a.bitisAt)}`;

export const duzenleApi = {
  onizle: (id: string, g: { baslangicAt?: string; ogretmenId?: string }) => apiPost<PlanOnizlemesi>(`/ders-oturumlari/${encodeURIComponent(id)}/degisiklik-onizleme`, g),
  kaydet: (id: string, g: Record<string, unknown>) => apiPut(`/ders-oturumlari/${encodeURIComponent(id)}`, g),
  etkilenenler: (id: string, signal?: AbortSignal) => apiGet<EtkilenenlerListesi>(`/ders-oturumlari/${encodeURIComponent(id)}/etkilenenler`, signal),
};

/** G-07 düzenleme çekirdeği: form → (plan değişimi varsa) önce/sonra + etkilenenler → kaydet. Web ve mobil paylaşır, düzen paylaşmaz. */
export function useDuzenle(o: OturumGorunumu, onBitti: (mesaj: string, telafiSayisi: number) => void) {
  const [f, setF] = useState({ gun: gunAnahtar(o.baslangicAt), saat: saatYaz(o.baslangicAt), ogretmenId: o.ogretmenId, max: String(o.max), gerekce: "" });
  const [adim, setAdim] = useState<"form" | "onay">("form");
  const [onizleme, setOnizleme] = useState<PlanOnizlemesi | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [gerekceHata, setGerekceHata] = useState<string | null>(null);
  const ogretmenler = useSorgu("ogretmenler", (s) => ogretmenApi.listele(s));
  const secenekler = useMemo(
    () => (ogretmenler.veri ?? []).filter((x) => x.id === o.ogretmenId || (x.durum === "aktif" && x.branslar.some((b) => b.id === o.bransId))),
    [ogretmenler.veri, o.ogretmenId, o.bransId],
  );
  const ayarla = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setHata(null); setF((s) => ({ ...s, [k]: v })); };

  const yeniBas = f.gun && f.saat ? yerelAn(f.gun, f.saat) : o.baslangicAt;
  // Form dakika duyarlıdır: saniye ve milisaniye farkı değişiklik sayılmaz.
  const saatDegisti = Math.floor(Date.parse(yeniBas) / 60_000) !== Math.floor(Date.parse(o.baslangicAt) / 60_000);
  const ogretmenDegisti = f.ogretmenId !== o.ogretmenId;
  const maxSayisi = Number(f.max);
  const maxDegisti = Number.isInteger(maxSayisi) && maxSayisi !== o.max;
  const planDegisti = saatDegisti || ogretmenDegisti;

  function govde(telafi?: string[], gerekce?: string) {
    return {
      surum: o.surum,
      ...(saatDegisti ? { baslangicAt: new Date(yeniBas).toISOString() } : {}),
      ...(ogretmenDegisti ? { ogretmenId: f.ogretmenId } : {}),
      ...(maxDegisti ? { max: maxSayisi } : {}),
      ...(gerekce ? { gerekce } : {}),
      ...(telafi && telafi.length > 0 ? { telafiyeAlinacak: telafi } : {}),
    };
  }

  async function ileri() {
    setHata(null);
    if (!saatDegisti && !ogretmenDegisti && !maxDegisti) { setHata("Değişiklik yok."); return; }
    if (!Number.isInteger(maxSayisi) || maxSayisi < o.min) { setHata("Maksimum, minimumdan küçük olamaz."); return; }
    setMesgul(true);
    try {
      if (!planDegisti) { await kaydetVeBitir(undefined, undefined); return; }
      const y = await duzenleApi.onizle(o.id, { ...(saatDegisti ? { baslangicAt: new Date(yeniBas).toISOString() } : {}), ...(ogretmenDegisti ? { ogretmenId: f.ogretmenId } : {}) });
      setOnizleme(y);
      setAdim("onay");
    } catch (e) {
      setHata(yazmaHataMetni(e));
    } finally { setMesgul(false); }
  }

  async function kaydetVeBitir(telafi: string[] | undefined, gerekce: string | undefined) {
    await duzenleApi.kaydet(o.id, govde(telafi, gerekce));
    gecersizKil("ders-oturumlari");
    const n = telafi?.length ?? 0;
    onBitti(n > 0 ? `Ders güncellendi. ${n} öğrenciye telafi tanımlandı.` : "Ders güncellendi.", n);
  }

  async function onayla() {
    if (!onizleme) return;
    setGerekceHata(null);
    const gerekce = f.gerekce.trim();
    if (onizleme.gerekceGerekli && !gerekce) { setGerekceHata("Gerekçe yazın. Kişi bilgisi yazmayın."); return; }
    setMesgul(true);
    setHata(null);
    try {
      await kaydetVeBitir(onizleme.telafiyeAlinacak, onizleme.gerekceGerekli ? gerekce : undefined);
    } catch (e) {
      if (e instanceof ApiHata && e.kod === "PLAN_ONIZLEME_ESKI") {
        // Onaylanan liste güncel değil: yeni liste çekilir, kullanıcı yeniden onaylar.
        try { setOnizleme(await duzenleApi.onizle(o.id, { ...(saatDegisti ? { baslangicAt: new Date(yeniBas).toISOString() } : {}), ...(ogretmenDegisti ? { ogretmenId: f.ogretmenId } : {}) })); } catch { /* aşağıdaki mesaj yeter */ }
      }
      setHata(yazmaHataMetni(e));
    } finally { setMesgul(false); }
  }

  return { f, ayarla, adim, geri: () => { setAdim("form"); setHata(null); }, onizleme, mesgul, hata, gerekceHata, ogretmenler, secenekler, ileri, onayla, planDegisti };
}
export type DuzenleCekirdegi = ReturnType<typeof useDuzenle>;

/** Form alanları: tarih, saat, öğretmen, en çok. Web ve mobilde aynı alanlar, farklı kabuk. */
export function DuzenleAlanlari({ d }: { d: DuzenleCekirdegi }) {
  return (
    <>
      <div className="sh-cift">
        <Girdi etiket="Tarih" type="date" value={d.f.gun} onChange={(e) => d.ayarla("gun", e.target.value)} />
        <Girdi etiket="Saat" type="time" value={d.f.saat} onChange={(e) => d.ayarla("saat", e.target.value)} />
      </div>
      <Secim etiket="Öğretmen" value={d.f.ogretmenId} onChange={(e) => d.ayarla("ogretmenId", e.target.value)} secenekler={d.secenekler.map((x) => ({ deger: x.id, metin: x.adSoyad }))} />
      <Girdi etiket="En çok (max)" type="number" inputMode="numeric" min={1} value={d.f.max} onChange={(e) => d.ayarla("max", e.target.value)} aciklama="Mevcut randevu sayısının altına inemez." />
    </>
  );
}

/** Önce/sonra + etkilenenler (L-14): çakışan öğrenciler telafiye alınır; 24 saatten az kala gerekçe zorunlu. */
export function OnayAlani({ d, o }: { d: DuzenleCekirdegi; o: OturumGorunumu }) {
  const y = d.onizleme;
  if (!y) return null;
  const cakisanlar = y.ogrenciler.filter((x) => x.cakisiyor);
  const saatDegisti = y.once.baslangicAt !== y.sonra.baslangicAt;
  const ogrDegisti = y.once.ogretmenId !== y.sonra.ogretmenId;
  return (
    <>
      <dl className="sh-ozet">
        {saatDegisti && <div><dt>Saat değişti</dt><dd>{zamanMetni(y.once)} → {zamanMetni(y.sonra)}</dd></div>}
        {ogrDegisti && <div><dt>Öğretmen değişti</dt><dd>{y.once.ogretmenAd} → {y.sonra.ogretmenAd}</dd></div>}
      </dl>
      <p>{o.durum === "taslak" || y.etkilenenOgrenciSayisi === 0 ? "Randevusu olan öğrenci yok." : `${y.etkilenenOgrenciSayisi} öğrenci etkilenir. Randevuları korunur, derste kalabilir ya da telafi alabilirler.`}</p>
      {cakisanlar.length > 0 && (
        <div className="sh-cakisma" role="alert">
          <strong>Şu öğrenciler derse gelemeyecek, telafi tanımlanır:</strong>
          <ul>{cakisanlar.map((x) => <li key={x.randevuId}>{x.ogrenciAd}</li>)}</ul>
        </div>
      )}
      {y.gerekceGerekli && (
        <>
          <p>{GEREKCE_METNI}</p>
          <MetinAlani etiket="Gerekçe" value={d.f.gerekce} onChange={(e) => d.ayarla("gerekce", e.target.value)} hata={d.gerekceHata ?? undefined} aciklama="Kişi bilgisi yazmayın." />
        </>
      )}
    </>
  );
}

export function DuzenleHata({ d }: { d: DuzenleCekirdegi }) {
  return d.hata ? <Bildirim ton="hata">{d.hata}</Bildirim> : null;
}

/** Etkilenenler (G-11/G-07 sonrası, salt okunur): ad, aranacak kişi (yetkiliyse numara), durum. "Arandı" işareti için API sonraki dilimde. */
export function EtkilenenListesi({ dersId }: { dersId: string }) {
  const l = useSorgu(`ders-oturumlari/${dersId}/etkilenenler`, (s) => duzenleApi.etkilenenler(dersId, s));
  if (l.yukleniyor) return <p className="soluk">Yükleniyor…</p>;
  if (!l.veri) return l.hata ? <p role="alert">{l.hata}</p> : null;
  const liste = l.veri.ogrenciler;
  if (liste.length === 0) return <p className="soluk">Etkilenen öğrenci yok.</p>;
  return (
    <ul className="dr-ogrenciler">
      {liste.map((x) => (
        <li key={x.randevuId}>
          <span><strong>{x.ogrenciAd}</strong>{x.telefon ? <span className="soluk"> · {x.telefonKaynagi === "veli" ? "Veli" : "Öğrenci"}: {x.telefon}</span> : null}</span>
        </li>
      ))}
    </ul>
  );
}

/** Düzenlenebilir: taslak ya da yayında ve başlamamış (başlayan dersin saati/öğretmeni değişmez, OTURUM_BASLAMIS). */
export const duzenlenebilirMi = (o: OturumGorunumu, simdi = Date.now()) => (o.durum === "taslak" || o.durum === "yayinda") && Date.parse(o.baslangicAt) > simdi;

export function DuzenleDugmeleri({ d, kapat, tam }: { d: DuzenleCekirdegi; kapat: () => void; tam?: boolean }) {
  return d.adim === "form" ? (
    <>
      <Dugme tam={!!tam} disabled={d.mesgul} onClick={() => void d.ileri()}>{d.planDegisti ? "Değişiklikleri gözden geçir" : "Kaydet"}</Dugme>
      <Dugme tur="metin" tam={!!tam} onClick={kapat}>Vazgeç</Dugme>
    </>
  ) : (
    <>
      <Dugme tam={!!tam} disabled={d.mesgul} onClick={() => void d.onayla()}>Değişikliği kaydet</Dugme>
      <Dugme tur="metin" tam={!!tam} onClick={d.geri}>Geri dön</Dugme>
    </>
  );
}
