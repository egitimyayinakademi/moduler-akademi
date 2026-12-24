import { Bildirim, Dugme, Girdi, Secim } from "../../ui";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { turMetni } from "../ders/ortak";
import { yerelAn, type SihirbazCekirdegi } from "./hooks";

type C = SihirbazCekirdegi;

export const KAPANIS_SECENEKLERI = [
  { deger: "0", metin: "Ders başlayana kadar" },
  { deger: "60", metin: "Dersten 1 saat önce" },
  { deger: "1440", metin: "Dersten 24 saat önce" },
];

/** Ders bölümü: kurs ve (kursun branşında yetkin) öğretmen. */
export function DersAlanlari({ c }: { c: C }) {
  return (
    <>
      <Secim
        etiket="Kurs" value={c.f.kursId} onChange={(e) => c.ayarla("kursId", e.target.value)} hata={c.hatalar.kursId}
        secenekler={[{ deger: "", metin: c.kurslar.yukleniyor ? "Yükleniyor…" : "Kurs seçin" }, ...c.kursListesi.map((k) => ({ deger: k.id, metin: k.ad }))]}
      />
      <Secim
        etiket="Öğretmen" value={c.f.ogretmenId} onChange={(e) => c.ayarla("ogretmenId", e.target.value)} hata={c.ogretmenUygunDegil ? "Bu öğretmen kursun branşında yetkin değil." : c.hatalar.ogretmenId}
        disabled={!c.kurs && !c.f.ogretmenId}
        secenekler={[{ deger: "", metin: c.kurs || c.f.ogretmenId ? "Öğretmen seçin" : "Önce kurs seçin" }, ...c.ogretmenListesi.map((o) => ({ deger: o.id, metin: o.adSoyad }))]}
      />
      {c.yetkinYok && <p role="alert" className="alan-hata">Bu kursta yetkin öğretmen yok. Kurslar ve Branşlar&apos;dan atayın{c.ogretmenEklenebilir ? " ya da yeni öğretmen ekleyin" : ""}.</p>}
      {c.ogretmenEklenebilir && <div className="sh-ogretmen-ekle"><Dugme type="button" tur="metin" onClick={c.ogretmenEkleAc}>Yeni öğretmen ekle</Dugme></div>}
    </>
  );
}

/** Zaman bölümü: tarih, saat, süre, tekrar. Yerel tarih/saat seçici ve 16 px alan (mobilde yakınlaşma olmaz). */
export function ZamanAlanlari({ c }: { c: C }) {
  return (
    <>
      <div className="sh-cift">
        <Girdi etiket="Tarih" type="date" value={c.f.gun} onChange={(e) => c.ayarla("gun", e.target.value)} hata={c.hatalar.gun} />
        <Girdi etiket="Saat" type="time" value={c.f.saat} onChange={(e) => c.ayarla("saat", e.target.value)} hata={c.hatalar.saat} />
      </div>
      <Secim
        etiket="Süre" value={c.f.sureDk} onChange={(e) => c.ayarla("sureDk", e.target.value as typeof c.f.sureDk)}
        secenekler={[{ deger: "", metin: c.kurs ? `Kurs varsayılanı (${c.kurs.varsayilanSureDk} dk)` : "Kurs varsayılanı" }, { deger: "45", metin: "45 dk" }, { deger: "60", metin: "60 dk" }, { deger: "90", metin: "90 dk" }]}
      />
      <Girdi
        etiket="Kaç hafta tekrar" type="number" inputMode="numeric" min={1} max={16} value={c.f.hafta} onChange={(e) => c.ayarla("hafta", e.target.value)} hata={c.hatalar.hafta}
        aciklama="1 tek ders; 2-16 haftalık seri, her hafta aynı gün ve saatte."
      />
    </>
  );
}

/** Katılım bölümü: tür, min/max (yalnız grup), katlı ayarlar (kapanış, bağlantı). */
export function KatilimAlanlari({ c }: { c: C }) {
  const tur = c.f.tur || c.kurs?.varsayilanTur || "grup";
  return (
    <>
      <Secim
        etiket="Tür" value={c.f.tur} onChange={(e) => c.ayarla("tur", e.target.value as typeof c.f.tur)}
        secenekler={[{ deger: "", metin: c.kurs ? `Kurs varsayılanı (${turMetni(c.kurs.varsayilanTur)})` : "Kurs varsayılanı" }, { deger: "grup", metin: "Grup" }, { deger: "bireysel", metin: "Bireysel" }]}
      />
      {tur === "grup" && (
        <div className="sh-cift">
          <Girdi etiket="En az (min)" type="number" inputMode="numeric" min={1} value={c.f.min} placeholder={c.kurs ? String(c.kurs.varsayilanMin) : ""} onChange={(e) => c.ayarla("min", e.target.value)} hata={c.hatalar.min} />
          <Girdi etiket="En çok (max)" type="number" inputMode="numeric" min={1} value={c.f.max} placeholder={c.kurs ? String(c.kurs.varsayilanMax) : ""} onChange={(e) => c.ayarla("max", e.target.value)} />
        </div>
      )}
      {/* Bağlantı eksikse ya da derse özel adres girilecekse bölüm açık durur; hata kapalı bölümde kalmaz. */}
      <details className="sh-katli" open={c.baglantiEksik || c.f.linkModu === "derse_ozel"}>
        <summary>Kapanış ve bağlantı</summary>
        <Secim etiket="Rezervasyon kapanışı" value={c.f.kapanisOnceDk} onChange={(e) => c.ayarla("kapanisOnceDk", e.target.value)} secenekler={KAPANIS_SECENEKLERI} />
        <Secim
          etiket="Bağlantı" value={c.f.linkModu} onChange={(e) => c.ayarla("linkModu", e.target.value as typeof c.f.linkModu)}
          secenekler={[{ deger: "ogretmen_sabit", metin: "Öğretmenin odası" }, { deger: "derse_ozel", metin: "Derse özel bağlantı" }]}
        />
        {c.f.linkModu === "derse_ozel" && (
          <Girdi etiket="Zoom veya Meet bağlantısı" type="url" value={c.f.ozelLink} onChange={(e) => c.ayarla("ozelLink", e.target.value)} hata={c.hatalar.ozelLink} aciklama="Yalnız Zoom veya Meet bağlantısı girilebilir." />
        )}
      </details>
    </>
  );
}

const aralik = (b: string, s: string) => `${gunYaz(b)} ${saatYaz(b)}-${saatYaz(s)}`;

/** Kontrol: canlı özet ve çakışma kartı. Yalnız uzun sürerse "Kontrol ediliyor…"; temizse "✓ Çakışma yok". */
export function KontrolKarti({ c }: { c: C }) {
  const o = c.ogretmenListesi.find((x) => x.id === c.f.ogretmenId);
  const k = c.kontrol;
  return (
    <section className="sh-kontrol" aria-label="Kontrol" aria-live="polite">
      <h3>Kontrol</h3>
      {k.durum === "yok" && <p className="soluk">Kurs, öğretmen, tarih ve saati seçince çakışma burada görünür.</p>}
      {k.durum === "bekliyor" && <p className="soluk">Kontrol ediliyor…</p>}
      {k.durum === "hata" && <p className="soluk">Kontrole ulaşılamadı. Kaydederken sunucu yine denetler.</p>}
      {k.durum === "tamam" && c.cakisanlar.length === 0 && <p className="sh-temiz">✓ Çakışma yok</p>}
      {k.durum === "tamam" && c.haftaSayisi === 1 && c.cakisanlar[0] && (
        <div className="sh-cakisma" role="alert">
          <strong>{o?.adSoyad ?? "Öğretmen"} bu saatte başka derste.</strong>
          <span>{c.cakisanlar[0].cakisma!.dersAd}, {aralik(c.cakisanlar[0].cakisma!.baslangicAt, c.cakisanlar[0].cakisma!.bitisAt)}</span>
        </div>
      )}
      {k.durum === "tamam" && c.haftaSayisi > 1 && c.cakisanlar.length > 0 && (
        <div className="sh-cakisma" role="alert">
          <strong>{c.haftaSayisi} dersin {c.cakisanlar.length}&apos;si çakışıyor.</strong>
          <ul>
            {c.cakisanlar.map((t) => <li key={t.sira}>{gunYaz(t.baslangicAt)} {saatYaz(t.baslangicAt)} · {t.cakisma!.dersAd}</li>)}
          </ul>
          <span>Saati değiştirin ya da çakışanları atlayın.</span>
        </div>
      )}
      {c.haftaSayisi > 1 && k.durum === "tamam" && (
        <details className="sh-tarihler">
          <summary>{c.tarihler.length} tarih</summary>
          <ul>{c.tarihler.map((t) => <li key={t.sira} className={t.cakisma ? "sh-atla" : undefined}>{gunYaz(t.baslangicAt)} {saatYaz(t.baslangicAt)}{t.cakisma ? " · çakışıyor" : ""}</li>)}</ul>
        </details>
      )}
      {c.kurs && (
        <dl className="sh-ozet">
          <div><dt>Kurs</dt><dd>{c.kurs.ad}</dd></div>
          {o && <div><dt>Öğretmen</dt><dd>{o.adSoyad}</dd></div>}
          {c.f.gun && c.f.saat && <div><dt>Zaman</dt><dd>{gunYaz(yerelAn(c.f.gun, c.f.saat))} {c.f.saat}{c.haftaSayisi > 1 ? ` · ${c.haftaSayisi} hafta` : ""}</dd></div>}
        </dl>
      )}
    </section>
  );
}

/** Ana düğme metni: çakışan seri tarihleri atlanarak planlanır. */
export function yayinMetni(c: C): string {
  if (c.haftaSayisi > 1 && c.cakisanlar.length > 0) return `Çakışanları atla, ${c.haftaSayisi - c.cakisanlar.length} ders planla`;
  return c.haftaSayisi > 1 ? `${c.haftaSayisi} dersi yayınla` : "Dersi yayınla";
}

export function SunucuHatasi({ c }: { c: C }) {
  return c.sunucuHata ? <Bildirim ton="hata">{c.sunucuHata}</Bildirim> : null;
}
