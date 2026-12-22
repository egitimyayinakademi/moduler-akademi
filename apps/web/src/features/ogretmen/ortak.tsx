import { Bildirim, Dugme, Etiket, Girdi, IsaretListesi, Secim, Segment } from "../../ui";
import type { Ogretmen } from "./api";
import { useOgretmenler, type OgretmenPaneli } from "./hooks";
import { durumOzeti } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const KENDI_KAYDI = "Kendi kaydınızı buradan değiştiremezsiniz. Bunu başka bir yetkili yapabilir.";

export function DurumRozeti({ ogretmen }: { ogretmen: Ogretmen }) {
  const d = durumOzeti(ogretmen);
  return <Etiket ton={d.ton}>{d.metin}</Etiket>;
}

type EklePaneli = Extract<OgretmenPaneli, { tur: "ekle" }>;

/** Kişi alanları: web formunda ve mobil adım 1'de aynı içerik, klavye ipuçları iki yerleşimde de geçerli. */
export function KisiAlanlari({ panel, tam }: { panel: EklePaneli; tam?: boolean }) {
  const o = useOgretmenler();
  const f = panel.form;
  return (
    <>
      {o.personelSecilebilir && (
        <Segment etiket="Kim eklenecek" tam={!!tam} deger={f.kaynak} secenekler={[{ deger: "yeni", metin: "Yeni kişi" }, { deger: "mevcut", metin: "Var olan personel" }]} degistir={(d) => o.formYaz("kaynak", d)} />
      )}
      {f.kaynak === "yeni" ? (
        <>
          <Girdi data-ilk-odak="" etiket="Ad soyad" autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={f.adSoyad} hata={panel.hatalar.adSoyad} onChange={(e) => o.formYaz("adSoyad", e.target.value)} />
          <Girdi etiket="E-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={f.eposta} hata={panel.hatalar.eposta} onChange={(e) => o.formYaz("eposta", e.target.value)} />
          <Girdi etiket="Telefon" type="tel" inputMode="tel" autoComplete="off" enterKeyHint="next" value={f.telefon} hata={panel.hatalar.telefon} onChange={(e) => o.formYaz("telefon", e.target.value)} />
        </>
      ) : (
        <>
          <Secim
            etiket="Personel"
            value={f.kullaniciId}
            hata={panel.hatalar.kullaniciId}
            aciklama={o.personelYukleniyor ? "Liste yükleniyor…" : "Hesabı ve şifresi değişmez, öğretmen rolü eklenir."}
            secenekler={[{ deger: "", metin: "Seçin" }, ...o.secilebilirPersonel.map((p) => ({ deger: p.id, metin: p.adSoyad }))]}
            onChange={(e) => o.formYaz("kullaniciId", e.target.value)}
          />
        </>
      )}
    </>
  );
}

export function BransSecimi({ secili, hata }: { secili: readonly string[]; hata?: string | undefined }) {
  const o = useOgretmenler();
  return (
    <IsaretListesi
      etiket="Branşlar"
      bosMetni="Henüz aktif branş yok. Önce Kurslar ve Branşlar ekranından ekleyin."
      secenekler={o.aktifBranslar.map((b) => ({ id: b.id, metin: b.ad }))}
      secili={secili}
      degistir={o.bransSec}
      hata={hata}
    />
  );
}

export function OdaAlani({ deger, hata, degistir }: { deger: string; hata?: string | undefined; degistir: (d: string) => void }) {
  return (
    <Girdi etiket="Sabit ders odası (isteğe bağlı)" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} aciklama="Zoom veya Google Meet bağlantısı." value={deger} hata={hata} onChange={(e) => degistir(e.target.value)} />
  );
}

/** Personel kalıbı: tek seferlik bağlantı metni; Escape ve perde kapatmaz. Kabuk ve eylem görünümde. */
export function DavetIcerigi({ adSoyad, baglanti, sifre }: { adSoyad: string; baglanti: string; sifre: boolean }) {
  const o = useOgretmenler();
  return (
    <>
      <h2>{sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}</h2>
      <p>{adSoyad} bu bağlantıyla {sifre ? "yeni şifre" : "şifresini"} belirler.</p>
      <p className="sonuc pd-uyari">Bu bağlantı bir daha gösterilmez. Kişisel kanaldan iletin.</p>
      <p className="pd-baglanti">{baglanti}</p>
      {o.davet.kopya === "tamam" && <Bildirim ton="ok">Bağlantı kopyalandı.</Bildirim>}
      {o.davet.kopya === "hata" && <Bildirim ton="hata">Kopyalanamadı. Bağlantıyı seçip elle kopyalayın.</Bildirim>}
    </>
  );
}

/** Yazma eylemleri: yetkisiz ve kendi kaydında çizilmez. Yerleşim sınıfını ve düğme genişliğini görünüm verir. */
export function HesapEylemleri({ ogretmen, tam }: { ogretmen: Ogretmen; tam?: boolean }) {
  const o = useOgretmenler();
  if (!o.duzenlenebilir) return null;
  if (o.kendiMi(ogretmen)) return <p className="soluk">{KENDI_KAYDI}</p>;
  const pasif = ogretmen.durum === "pasif";
  const t = !!tam;
  if (pasif) return <p className="soluk">Bu öğretmen pasif. Bilgileri değiştirilemez.</p>;
  return (
    <>
      <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.branslarAc(ogretmen)}>Branşları değiştir</Dugme>
      <Dugme tur="metin" tam={t} disabled={!o.cevrimici} mesgul={o.okunuyor} mesgulMetni="Açılıyor…" onClick={() => void o.bilgiAc(ogretmen)}>Bilgileri düzenle</Dugme>
      <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.iletisimAc(ogretmen)}>İletişimi düzelt</Dugme>
      {ogretmen.hesapDurumu === "davet_bekliyor" && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "davet", ogretmen })}>Daveti yenile</Dugme>}
      {o.sifreBaglantisi && ogretmen.hesapDurumu === "aktif" && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "sifre", ogretmen })}>Şifre yenileme bağlantısı</Dugme>}
      <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "pasif", ogretmen })}>Pasifleştir</Dugme>
    </>
  );
}

/** İletişim listede yok (karar 30): görmek için düğmeye basılır, okuma denetime yazılır. Değer yalnız bellekte. */
export function IletisimBolumu({ ogretmen }: { ogretmen: Ogretmen }) {
  const o = useOgretmenler();
  const gorunen = o.iletisim?.id === ogretmen.id ? o.iletisim : null;
  if (!gorunen) {
    return (
      <div className="o-iletisim">
        <Dugme tur="ikincil" disabled={!o.cevrimici} mesgul={o.okunuyor} mesgulMetni="Açılıyor…" onClick={() => void o.iletisimGoster(ogretmen)}>İletişim bilgilerini göster</Dugme>
        <p className="soluk">Görüntüleme denetim kaydına yazılır.</p>
        {o.okuHatasi && <Bildirim ton="hata">{o.okuHatasi}</Bildirim>}
      </div>
    );
  }
  return (
    <dl className="ayrinti">
      <dt>E-posta</dt>
      <dd className="o-kirilir">{gorunen.eposta ?? "Kayıtlı değil"}</dd>
      <dt>Telefon</dt>
      <dd>{gorunen.telefon ? <a href={`tel:${gorunen.telefon}`}>{gorunen.telefon}</a> : "Kayıtlı değil"}</dd>
    </dl>
  );
}
