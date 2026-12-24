import { useEffect, useState } from "react";
import { useOturum } from "../../app/oturum";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { Bildirim, Dugme } from "../../ui";
import { bildirimApi } from "./api";
import { cihazDurumu, cihaziAc, cihaziKapat, type CihazDurumu } from "./cihaz";

const ACIKLAMA: Record<Exclude<CihazDurumu, "desteksiz">, string> = {
  kapali: "Uygulama kapalıyken de haberiniz olsun: ders değişikliği, iptal ve hatırlatmalar bu cihaza gelir.",
  acik: "Bu cihaza bildirim geliyor. Çıkış yapınca durur.",
  engelli: "Bu site için bildirimler tarayıcıda engellenmiş. Tarayıcının site ayarlarından izin verip sayfayı yenileyin.",
  kurulum_gerek: "iPhone ve iPad'de önce uygulamayı ana ekrana ekleyin: Safari'de Paylaş düğmesine, sonra Ana Ekrana Ekle'ye dokunun. Oradan açınca bildirimleri açabilirsiniz.",
};

/** Bildirimlerin uygulama dışındaki yolları: bu cihaz ve e-posta. Sunucuda kapalı olan kanal hiç çizilmez. Hesap menüsünde ikinci bir ayar yeri yok. */
export function BildirimKanallari({ tam }: { tam?: boolean }) {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const ayar = useSorgu("bildirim-ayarlari", bildirimApi.ayarlar);
  const [cihaz, setCihaz] = useState<CihazDurumu | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const anahtar = ayar.veri?.cihazAnahtari ?? null;
  const cihazYaz = useYazma((ac: boolean) => (ac ? cihaziAc(kullanici.id, anahtar!) : cihaziKapat()), {});
  const tercihYaz = useYazma((eposta: boolean) => bildirimApi.tercih(eposta), {});

  useEffect(() => {
    if (!anahtar) return;
    let canli = true;
    void cihazDurumu(kullanici.id).then((d) => { if (canli) setCihaz(d); }, () => {});
    return () => { canli = false; };
  }, [anahtar, kullanici.id]);

  async function cihazDegistir(ac: boolean) {
    setHata(null);
    try { setCihaz(await cihazYaz.calistir(ac)); } catch (e) { setHata(yazmaHataMetni(e)); }
  }
  async function epostaDegistir(ac: boolean) {
    setHata(null);
    try { await tercihYaz.calistir(ac); gecersizKil("bildirim-ayarlari"); } catch (e) { setHata(yazmaHataMetni(e)); }
  }

  const cihazVar = anahtar !== null && cihaz !== null && cihaz !== "desteksiz";
  if (!cihazVar && !ayar.veri?.epostaKanali) return null;
  return (
    <section className={`bd-kanal${tam ? " bd-kanal-tam" : ""}`} aria-label="Bildirim ayarları">
      {cihazVar && (
        <div>
          <p>{ACIKLAMA[cihaz]}</p>
          {cihaz === "kapali" && <Dugme tam={!!tam} disabled={!cevrimici} mesgul={cihazYaz.mesgul} mesgulMetni="Açılıyor…" onClick={() => void cihazDegistir(true)}>Bu cihazda bildirimleri aç</Dugme>}
          {cihaz === "acik" && <Dugme tur="metin" disabled={!cevrimici} mesgul={cihazYaz.mesgul} mesgulMetni="Kapatılıyor…" onClick={() => void cihazDegistir(false)}>Bu cihazda kapat</Dugme>}
        </div>
      )}
      {ayar.veri?.epostaKanali && (
        <label className="bd-eposta">
          <input type="checkbox" checked={ayar.veri.eposta} disabled={!cevrimici || tercihYaz.mesgul} onChange={(e) => void epostaDegistir(e.target.checked)} />
          <span>Önemli haberler e-postama da gelsin <span className="soluk">(iptal, saat değişikliği, ödeme, biten hak)</span></span>
        </label>
      )}
      {hata && <Bildirim ton="hata">{hata}</Bildirim>}
    </section>
  );
}
