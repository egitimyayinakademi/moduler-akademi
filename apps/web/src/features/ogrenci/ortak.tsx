import { Link } from "react-router";
import { izinVarMi, useOturum } from "../../app/oturum";
import type { OgrenciAyrintisi } from "@akademi/shared";
import { Bildirim, Dugme, Etiket, Girdi, Secim } from "../../ui";
import { useSorgu } from "../../shared/sorgu";
import { ogrenciApi, type OgrenciSatiri } from "./api";
import { useOgrenciler, type OgrenciPaneli } from "./hooks";
import { durumOzeti, ILISKILER, iliskiMetni, IS_KALEMI_METNI, onizleme, SINIF_METNI, type VeliFormu, type FormHatalari } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";

export function DurumRozeti({ kod }: { kod: string }) {
  const d = durumOzeti(kod);
  return <Etiket ton={d.ton}>{d.metin}</Etiket>;
}

/** Ayrıntı: denetime yazılan okuma (karar 30) yalnız bu ekran açılınca; yanıt önbellekte kalır ama diske yazılmaz. */
export function useAyrinti(id: string | undefined) {
  return useSorgu(id ? `ogrenciler/${id}` : null, (s) => ogrenciApi.ayrinti(id!, s));
}

type EklePaneli = Extract<OgrenciPaneli, { tur: "ekle" }>;

/** Kişi alanları: web formunda ve mobil adım 1'de aynı içerik. Yaş sınıfı yalnız önizleme, kural sunucuda. */
export function KisiAlanlari({ panel }: { panel: EklePaneli }) {
  const o = useOgrenciler();
  const f = panel.form;
  const k = onizleme(f.dogumTarihi);
  return (
    <>
      <Girdi data-ilk-odak="" etiket="Ad soyad" autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={f.adSoyad} hata={panel.hatalar.adSoyad} onChange={(e) => o.formYaz("adSoyad", e.target.value)} />
      <Girdi etiket="Doğum tarihi" type="date" autoComplete="off" value={f.dogumTarihi} hata={panel.hatalar.dogumTarihi} aciklama={k ? `Yaş sınıfı: ${SINIF_METNI[k.sinif]}` : undefined} onChange={(e) => o.formYaz("dogumTarihi", e.target.value)} />
      {k && !k.hesap && <p className="soluk">Bu öğrencinin kendi girişi olmaz; işlemlerini yönetim yapar.</p>}
      {k?.hesap && (
        <>
          <Girdi etiket="E-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={f.eposta} hata={panel.hatalar.eposta} onChange={(e) => o.formYaz("eposta", e.target.value)} />
          <Girdi
            etiket={k.telefonZorunlu ? "Telefon" : "Telefon (isteğe bağlı)"}
            type="tel" inputMode="tel" autoComplete="off" enterKeyHint="next" value={f.telefon} hata={panel.hatalar.telefon}
            aciklama={k.telefonZorunlu ? "Giriş kodu bu numaraya gider." : "Kendi numarası yoksa boş bırakın. Giriş kodu birincil veliye gider."}
            onChange={(e) => o.formYaz("telefon", e.target.value)}
          />
        </>
      )}
    </>
  );
}

/** Telefonu tam yazıp arama; bulunursa maskeli ad + teyit, bulunamazsa yeni veli alanları (karar 19, QA İ-6). Numara hiçbir yerde gösterilmez. */
export function VeliAlani({ form, hatalar, tam }: { form: VeliFormu; hatalar: FormHatalari; tam?: boolean }) {
  const o = useOgrenciler();
  const yaz = (k: Partial<VeliFormu>) => o.veliYaz((v) => ({ ...v, ...k }));
  return (
    <fieldset className="og-veli">
      <legend>Veli</legend>
      <div className="og-ara">
        <Girdi etiket="Velinin telefonu" type="tel" inputMode="tel" autoComplete="off" enterKeyHint="search" value={form.arama} hata={hatalar.veliTelefon && !form.bulunamadi ? hatalar.veliTelefon : undefined} aciklama="Numarayı tam yazıp arayın." onChange={(e) => yaz({ arama: e.target.value, bulunan: null, bulunamadi: false, teyit: false })} />
        <Dugme type="button" tur="ikincil" tam={!!tam} disabled={!o.cevrimici || o.araniyor || !form.arama.trim()} mesgul={o.araniyor} mesgulMetni="Aranıyor…" onClick={() => void o.veliAra()}>Ara</Dugme>
      </div>
      {form.bulunan && (
        <div className="og-bulgu" role="status">
          <p><strong>{form.bulunan.maskeliAd}</strong> bu numarayla kayıtlı. Bu kişi mi?</p>
          <label className="og-onay"><input type="checkbox" checked={form.teyit} onChange={(e) => yaz({ teyit: e.target.checked })} /> Evet, bu kişi</label>
        </div>
      )}
      {form.bulunamadi && (
        <>
          <p className="soluk" role="status">Bu numarayla kayıtlı veli yok. Yeni veli olarak ekleyin. Giriş bağlantısını kayıttan sonra öğrencinin sayfasındaki “Davet et” ile oluşturursunuz.</p>
          <Girdi etiket="Velinin adı ve soyadı" autoComplete="off" autoCapitalize="words" value={form.adSoyad} hata={hatalar.veliAd} onChange={(e) => yaz({ adSoyad: e.target.value })} />
          <Girdi etiket="Velinin e-postası (isteğe bağlı)" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={form.eposta} hata={hatalar.veliEposta} onChange={(e) => yaz({ eposta: e.target.value })} />
        </>
      )}
      {(form.bulunan || form.bulunamadi) && (
        <Secim etiket="İlişki" value={form.iliski} secenekler={ILISKILER.map((i) => ({ deger: i.deger, metin: i.metin }))} onChange={(e) => yaz({ iliski: e.target.value })} />
      )}
      {hatalar.veli && <p className="alan-hata" role="alert">{hatalar.veli}</p>}
    </fieldset>
  );
}

/** 18 altı için veli bölümü; 18+ için veli bağlanmaz (kural sunucuda, burada yalnız önizleme). */
export function VeliBolumu({ panel }: { panel: EklePaneli }) {
  const k = onizleme(panel.form.dogumTarihi);
  if (!k) return null;
  if (!k.veliZorunlu) return <p className="soluk">18 yaş ve üstü öğrenciye veli bağlanmaz.</p>;
  return <VeliAlani form={panel.form.veli} hatalar={panel.hatalar} />;
}

export function KvkkAlani({ panel }: { panel: EklePaneli }) {
  const o = useOgrenciler();
  return (
    <div className="og-kvkk">
      <label className="og-onay">
        <input type="checkbox" checked={panel.form.kvkk} onChange={(e) => o.formYaz("kvkk", e.target.checked)} /> KVKK aydınlatması yapıldı, onay alındı.
      </label>
      {panel.hatalar.kvkk && <p className="alan-hata" role="alert">{panel.hatalar.kvkk}</p>}
    </div>
  );
}

/** Girişsiz öğrenciye hesap: 13'e giren ya da içe aktarılan. Kayıt formuyla aynı kurallar; KVKK burada alınır. */
export function HesapAlanlari({ p }: { p: Extract<OgrenciPaneli, { tur: "hesap" }> }) {
  const o = useOgrenciler();
  const yetiskin = p.ogrenci.yasSinifi === "yas_18_ustu";
  return (
    <>
      <p className="soluk">{p.ogrenci.adSoyad} kendi e-postasıyla giriş yapar. Paketleri ve randevuları olduğu gibi kalır.</p>
      <Girdi data-ilk-odak="" etiket="E-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta} onChange={(e) => o.hesapYaz({ eposta: e.target.value })} />
      <Girdi etiket={yetiskin ? "Telefon" : "Telefon (isteğe bağlı)"} type="tel" inputMode="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon}
        aciklama={yetiskin ? undefined : "Kendi numarası yoksa boş bırakın."} onChange={(e) => o.hesapYaz({ telefon: e.target.value })} />
      <div className="og-kvkk">
        <label className="og-onay"><input type="checkbox" checked={p.kvkk} onChange={(e) => o.hesapYaz({ kvkk: e.target.checked })} /> KVKK aydınlatması yapıldı, onay alındı.</label>
        {p.hatalar.kvkk && <p className="alan-hata" role="alert">{p.hatalar.kvkk}</p>}
      </div>
    </>
  );
}

/** Kayıtlı e-postanın değeri gösterilmez; yalnız var mı yok mu (karar 19). */
export function VeliDavetAlanlari({ p }: { p: Extract<OgrenciPaneli, { tur: "veliDavet" }> }) {
  const o = useOgrenciler();
  return (
    <>
      <p className="soluk">{p.veli.adSoyad} e-postasıyla giriş yapar ve çocuğunun programını, katılımını, ödemelerini görür.</p>
      <Girdi data-ilk-odak="" etiket={p.epostaVar ? "Yeni e-posta (isteğe bağlı)" : "E-posta"} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta}
        aciklama={p.epostaVar ? "Kayıtlı e-postası var. Yanlışsa doğrusunu yazın." : undefined} onChange={(e) => o.veliDavetYaz(e.target.value)} />
    </>
  );
}

/** Yinelenen kayıt uyarısı ve genel hata: "Yine de kaydet" yalnız aynı ad + doğum tarihi uyarısında. */
export function KayitHatasi({ panel }: { panel: EklePaneli }) {
  const o = useOgrenciler();
  if (!panel.hata) return null;
  return (
    <div className="og-uyari">
      <Bildirim ton={panel.yinelenen ? "bilgi" : "hata"}>{panel.hata}</Bildirim>
      {panel.yinelenen && <Dugme type="button" tur="ikincil" disabled={!o.cevrimici} mesgul={o.kayitMesgul} mesgulMetni="Kaydediliyor…" onClick={() => void o.ekleGonder(true)}>Yine de kaydet</Dugme>}
    </div>
  );
}

/** Tek seferlik davet bağlantısı: Escape ve perde kapatmaz. Kabuk ve eylem görünümde. */
export function DavetIcerigi({ adSoyad, baglanti, sifre, kopya }: { adSoyad: string; baglanti: string; sifre: boolean; kopya: "bos" | "tamam" | "hata" }) {
  return (
    <>
      <h2>{sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}</h2>
      <p>{adSoyad} bu bağlantıyla {sifre ? "yeni şifre" : "şifresini"} belirler.</p>
      <p className="sonuc pd-uyari">Bu bağlantı bir daha gösterilmez. Kişisel kanaldan iletin.</p>
      <p className="pd-baglanti">{baglanti}</p>
      {kopya === "tamam" && <Bildirim ton="ok">Bağlantı kopyalandı.</Bildirim>}
      {kopya === "hata" && <Bildirim ton="hata">Kopyalanamadı. Bağlantıyı seçip elle kopyalayın.</Bildirim>}
    </>
  );
}

/** Ayrıntıdaki veli satırı: ad + ilişki. Numara yok (karar 19). Hedefi değiştiren eylemler yalnız `ogrenci.tam`. */
export function VeliSatiri({ ogrenci, veli, tam }: { ogrenci: OgrenciSatiri; veli: OgrenciAyrintisi["veliler"][number]; tam?: boolean }) {
  const o = useOgrenciler();
  const t = !!tam;
  return (
    <li className="og-veli-satir">
      <div>
        <strong>{veli.adSoyad}</strong> <span className="soluk">{iliskiMetni(veli.iliski)}</span> {veli.birincil && <Etiket ton="ok">Birincil</Etiket>}{veli.davetBekliyor && <Etiket ton="uyari">Henüz giriş yapmadı</Etiket>}
      </div>
      {o.tam && (
        <div className="og-veli-eylem">
          {!veli.birincil && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "birincil", ogrenci, veli: { veliId: veli.veliId, adSoyad: veli.adSoyad } })}>Birincil yap</Dugme>}
          <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.veliTelAc({ veliId: veli.veliId, adSoyad: veli.adSoyad })}>Numarasını düzelt</Dugme>
          {veli.davetBekliyor && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.veliDavetAc(veli)}>Davet et</Dugme>}
          {o.sifreBaglantisi && !veli.davetBekliyor && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "veliSifre", veli: { veliId: veli.veliId, adSoyad: veli.adSoyad } })}>Şifre yenileme bağlantısı</Dugme>}
          <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "kapat", ogrenci, veli: { veliId: veli.veliId, adSoyad: veli.adSoyad } })}>Bağı kapat</Dugme>
        </div>
      )}
    </li>
  );
}

/** Öğrenci eylemleri: yetkisiz çizilmez; sunucunun vermediği eylem gizli. Doğum tarihi yalnız `ogrenci.tam`. */
export function OgrenciEylemleri({ ogrenci, a, tam }: { ogrenci: OgrenciSatiri; a: OgrenciAyrintisi; tam?: boolean }) {
  const o = useOgrenciler();
  const t = !!tam;
  const finansGorur = izinVarMi(useOturum(), "finans.goruntule");
  const hesapVar = ogrenci.hesapDurumu !== "girissiz";
  const ikinciVeliYeri = a.veliler.length < 2 && ogrenci.yasSinifi !== "yas_18_ustu" && o.baglanti;
  return (
    <>
      {finansGorur && <Link to={`/finans/odemeler?ogrenci=${encodeURIComponent(ogrenci.id)}`} className={`dugme-metin${t ? " dugme-tam" : ""}`}>Ödeme geçmişi</Link>}
      {o.duzenlenebilir && hesapVar && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.iletisimAc(ogrenci)}>İletişimi düzelt</Dugme>}
      {o.duzenlenebilir && !hesapVar && ogrenci.yasSinifi !== "yas_13_alti" && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.hesapAcAc(ogrenci)}>Giriş hesabı aç</Dugme>}
      {o.duzenlenebilir && hesapVar && a.davetBekliyor && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "davet", ogrenci })}>Daveti yenile</Dugme>}
      {o.sifreBaglantisi && ogrenci.hesapDurumu === "aktif" && !a.davetBekliyor && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.akis.baslat({ tur: "sifre", ogrenci })}>Şifre yenileme bağlantısı</Dugme>}
      {o.tam && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.dogumAc(ogrenci)}>Doğum tarihini düzelt</Dugme>}
      {ikinciVeliYeri && <Dugme tur="metin" tam={t} disabled={!o.cevrimici} onClick={() => o.veliEkleAc(ogrenci)}>İkinci veli ekle</Dugme>}
    </>
  );
}

/** İş kalemleri (yönetim): 13'e giren, 18'e giren, kodu gönderilemeyen öğrenciler. Sorgu tabanlı, salt okunur. */
export function IsKalemleriBolumu({ git }: { git: (id: string) => void }) {
  const o = useOgrenciler();
  const k = o.isKalemleri.veri;
  if (!o.duzenlenebilir || !k?.length) return null;
  return (
    <section className="og-isler" aria-label="Yapılacaklar">
      <h2>Yapılacaklar</h2>
      <ul>
        {k.map((x) => (
          <li key={`${x.tur}-${x.ogrenciId}`}>
            <button type="button" className="satir-dugme" onClick={() => git(x.ogrenciId)}>
              <strong>{x.adSoyad}</strong>
              <span className="soluk">{IS_KALEMI_METNI(x)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

