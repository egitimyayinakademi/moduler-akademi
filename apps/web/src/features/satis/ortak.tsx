import { Bildirim, Dugme, Girdi, Segment } from "../../ui";
import { useSorgu } from "../../shared/sorgu";
import { HavaleBilgisi } from "../banka";
import { bankaApi } from "../banka/api";
import { paketOzeti, paraYaz } from "../paket/model";
import { ARAMA_EN_AZ, useSatis } from "./hooks";
import { YONTEM_SECENEKLERI } from "./model";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const HAK_NOTU = "Satış hak vermez; ders hakkı ödeme onaylanınca açılır.";

/** Öğrenci arama + seçim. 18 yaş altı notu seçilen satırda görünür. */
export function OgrenciBolumu() {
  const k = useSatis();
  const secili = k.taslak.ogrenciId !== "";
  return (
    <div className="alan">
      <span className="alan-baslik">Öğrenci</span>
      {secili ? (
        <div className="s-secili">
          <strong>{k.taslak.ogrenciAd}</strong>
          <Dugme tur="metin" onClick={() => k.ogrenciSec("", "")}>Değiştir</Dugme>
        </div>
      ) : (
        <>
          <Girdi etiket="Öğrenci ara" autoComplete="off" value={k.ara} hata={k.hatalar.ogrenciId} aciklama={`En az ${ARAMA_EN_AZ} harf yazın.`}
            onChange={(e) => k.setAra(e.target.value)} />
          {k.ogrenciAraniyor && <p className="soluk">Aranıyor…</p>}
          {k.ogrenciHatasi && <Bildirim ton="hata">{k.ogrenciHatasi}</Bildirim>}
          {k.ogrenciler.length > 0 && (
            <ul className="s-sonuc" aria-label="Öğrenci sonuçları">
              {k.ogrenciler.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => k.ogrenciSec(o.id, o.adSoyad)}>
                    <strong>{o.adSoyad}</strong>
                    <span className="soluk">{o.yasSinifi === "yas_18_ustu" ? "18 yaş üstü" : "18 yaş altı: ödemeyi veli yapar"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {k.ara.trim().length >= ARAMA_EN_AZ && !k.ogrenciAraniyor && !k.ogrenciHatasi && k.ogrenciler.length === 0 && <p className="soluk">Bu adla öğrenci bulunamadı.</p>}
        </>
      )}
    </div>
  );
}

export function PaketBolumu() {
  const k = useSatis();
  if (k.paketHatasi) return <Bildirim ton="hata">{k.paketHatasi}</Bildirim>;
  if (!k.paketYukleniyor && k.paketler.length === 0) return <p className="soluk">Satılabilir paket yok. Önce Paketler ve Ücretler ekranından bir paket tanımlayın.</p>;
  return (
    <div className="alan">
      <span className="alan-baslik">Paket</span>
      <ul className="s-sonuc" aria-label="Paketler">
        {k.paketler.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={p.id === k.taslak.paketId} onClick={() => k.alanYaz("paketId", p.id)}>
              <strong>{p.ad} · {paraYaz(p.fiyatKurus)}</strong>
              <span className="soluk">{paketOzeti(p)}</span>
            </button>
          </li>
        ))}
      </ul>
      {k.hatalar.paketId && <p className="alan-hata" role="alert">{k.hatalar.paketId}</p>}
      <p className="soluk">Geçerlilik ödeme onayından başlar.</p>
    </div>
  );
}

export function IndirimBolumu() {
  const k = useSatis();
  return (
    <Girdi etiket="İndirim (₺, isteğe bağlı)" inputMode="decimal" autoComplete="off" placeholder="0" value={k.taslak.indirim} hata={k.hatalar.indirim}
      aciklama="İndirim varsa gerekçe yazılır ve şifreniz istenir. Üst sınırı sistem ayarı belirler."
      onChange={(e) => k.alanYaz("indirim", e.target.value)} />
  );
}

export function OdemeBolumu({ tam }: { tam?: boolean }) {
  const k = useSatis();
  const elden = k.taslak.yontem === "elden";
  return (
    <>
      <div className="alan">
        <span className="alan-baslik">Ödeme yöntemi</span>
        <Segment etiket="Ödeme yöntemi" tam={!!tam} secenekler={YONTEM_SECENEKLERI} deger={k.taslak.yontem} degistir={(d) => k.alanYaz("yontem", d)} />
        <p className="soluk">
          {elden ? "Makbuz numarasını yazın; ödeme onayı yine ikinci kişiden gelir." : "Havalede öğrenciye banka bilgisi ve açıklama kodu gösterilir; dekontu öğrenci ya da siz yükleyebilirsiniz."}
        </p>
      </div>
      <Girdi etiket={elden ? "Makbuz no / not" : "Banka referansı (isteğe bağlı)"} autoComplete="off" maxLength={80} value={k.taslak.referans} hata={k.hatalar.referans}
        onChange={(e) => k.alanYaz("referans", e.target.value)} />
      <Girdi etiket="Ödeyen kişi / not (isteğe bağlı)" autoComplete="off" maxLength={200} value={k.taslak.notMetni} hata={k.hatalar.notMetni}
        aciklama="Kısa tutun; gereksiz kişisel bilgi yazmayın." onChange={(e) => k.alanYaz("notMetni", e.target.value)} />
    </>
  );
}

/** Web: sağdaki sabit özet. Mobil: son adımın üstünde. */
export function OzetBolumu() {
  const k = useSatis();
  const o = k.ozet;
  return (
    <div className="s-ozet" aria-label="Satış özeti">
      <h2>Özet</h2>
      {!o || !k.paket ? <p className="soluk">Öğrenci ve paket seçince özet burada görünür.</p> : (
        <>
          {k.taslak.ogrenciAd && <div className="s-satir"><span>Öğrenci</span><strong>{k.taslak.ogrenciAd}</strong></div>}
          <div className="s-satir"><span>{k.paket.ad}</span><strong>{paraYaz(o.listeKurus)}</strong></div>
          <div className="s-satir"><span>İndirim</span><span>{o.indirimKurus > 0 ? `−${paraYaz(o.indirimKurus)}` : "—"}</span></div>
          <div className="s-satir s-toplam"><span>Ödenecek</span><strong>{paraYaz(o.netKurus)}</strong></div>
        </>
      )}
      <p className="soluk">{HAK_NOTU} Satışı kaydeden kişi aynı ödemeyi onaylayamaz.</p>
    </div>
  );
}

/** Satışı yapan kişi hesabı öğrenciye okuyabilsin ya da kopyalayıp iletebilsin. Okunamazsa satış sonucu etkilenmez, bölüm çizilmez. */
function SatisHavaleBilgisi() {
  const banka = useSorgu("banka", bankaApi.getir);
  if (!banka.veri) return null;
  return <HavaleBilgisi banka={banka.veri.banka} bosMetni="Havale için hesap bilgisi henüz girilmedi. Ayarlar sayfasından eklenir." />;
}

/** Kayıt sonrası: açıklama kodu görünür, "yeni satış" ile temiz sayfa. */
export function KayitSonucu({ tam }: { tam?: boolean }) {
  const k = useSatis();
  const s = k.kayit;
  if (!s?.odeme) return null;
  return (
    <div className="s-sonuc-kutu" role="status">
      <h2>Satış kaydedildi</h2>
      <p>{k.kayitAdi} için {paraYaz(s.netKurus)} tutarında ödeme <strong>onay bekliyor</strong>.</p>
      <p>Açıklama kodu: <strong className="s-kod">{s.odeme.eslestirmeKodu}</strong></p>
      <p className="soluk">{s.odeme.yontem === "havale" ? "Havale açıklamasına bu kodu yazın. Dekont yüklenince Finans onaylar." : "Makbuz kaydedildi; ödeme onayı Finans ya da başka bir yönetici tarafından verilir."}</p>
      {s.odeme.yontem === "havale" && <SatisHavaleBilgisi />}
      <Dugme tam={!!tam} onClick={k.yeniSatis}>Yeni satış</Dugme>
    </div>
  );
}

export function Hatalar() {
  const k = useSatis();
  return (
    <>
      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.yazmaHatasi && <Bildirim ton="hata">{k.yazmaHatasi}</Bildirim>}
    </>
  );
}
