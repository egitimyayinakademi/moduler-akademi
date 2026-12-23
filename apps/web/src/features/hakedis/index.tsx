import { useState, type FormEvent } from "react";
import { bugunTR, SAAT_UCRETI_EN_COK_KURUS, type DersTuru } from "@akademi/shared";
import { HassasAkis, useHassasIslem, type IslemOzeti } from "../../app/hassasIslem";
import { izinVarMi, useOturum } from "../../app/oturum";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { AltSayfa, Bildirim, Bos, Dugme, Girdi, Hata, Pencere, Segment, Yukleniyor } from "../../ui";
import { kurusCoz, kurusMetni, paraYaz } from "../paket/model";
import { hakedisApi, type HakedisSatiri, type OgretmenUcretiEkle } from "./api";

const tarihBicimi = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const tarihYaz = (g: string) => tarihBicimi.format(new Date(`${g}T00:00:00Z`));
export function sureYaz(dk: number): string {
  const s = Math.floor(dk / 60);
  return dk % 60 === 0 ? `${s} saat` : s === 0 ? `${dk} dk` : `${s} saat ${dk % 60} dk`;
}
const TUR: Record<DersTuru, string> = { bireysel: "Bireysel", grup: "Grup" };
const ucretMetni = (o: HakedisSatiri) => (["bireysel", "grup"] as const).map((t) => `${TUR[t]} ${o.ucret[t] ? `${paraYaz(o.ucret[t].saatKurus)}/saat` : "ücreti girilmedi"}`).join(" · ");

type Islem = OgretmenUcretiEkle & { ad: string };
export function ucretOzeti(i: Islem): IslemOzeti {
  const gecmis = i.gecerliBas < bugunTR();
  return {
    baslik: "Saat ücretini kaydet", onayMetni: "Ücreti kaydet",
    satirlar: [`${i.ad} · ${TUR[i.tur]} ders · saati ${paraYaz(i.saatKurus)}`, gecmis ? `${tarihYaz(i.gecerliBas)} gününden bu yana yapılan dersler de bu ücretle yeniden hesaplanır.` : `${tarihYaz(i.gecerliBas)} ve sonrasındaki dersler bu ücretle hesaplanır. Önceki dersler değişmez.`],
  };
}

interface Form { o: HakedisSatiri; tur: DersTuru; ucret: string; bas: string; hatalar: { ucret?: string; bas?: string } }
const formAc = (o: HakedisSatiri, tur: DersTuru): Form => ({ o, tur, ucret: o.ucret[tur] ? kurusMetni(o.ucret[tur].saatKurus) : "", bas: bugunTR(), hatalar: {} });

function UcretFormu({ form, yaz, gonder, kapat, tam }: { form: Form; yaz: (f: Form) => void; gonder: () => void; kapat: () => void; tam: boolean }) {
  const Kabuk = tam ? AltSayfa : Pencere;
  return (
    <Kabuk etiket="Saat ücreti" kapat={kapat}>
      <form className="onay" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); gonder(); }}>
        <h2>{form.o.ad}</h2>
        <Segment<DersTuru> etiket="Ders türü" tam={tam} deger={form.tur} secenekler={[{ deger: "bireysel", metin: "Bireysel" }, { deger: "grup", metin: "Grup" }]} degistir={(t) => yaz({ ...formAc(form.o, t), bas: form.bas })} />
        <Girdi data-ilk-odak="" etiket="Saat ücreti (TL)" inputMode="decimal" autoComplete="off" value={form.ucret} hata={form.hatalar.ucret} aciklama="60 dakikalık ders için. Kısa ve uzun dersler süreye göre hesaplanır." onChange={(e) => yaz({ ...form, ucret: e.target.value, hatalar: {} })} />
        <Girdi etiket="Geçerlilik başlangıcı" type="date" value={form.bas} hata={form.hatalar.bas} onChange={(e) => yaz({ ...form, bas: e.target.value, hatalar: {} })} />
        <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
          <Dugme type="submit" tam={tam}>Devam et</Dugme>
          <Dugme tur="metin" tam={tam} onClick={kapat}>Vazgeç</Dugme>
        </div>
      </form>
    </Kabuk>
  );
}

/** Raporlar > Hakediş (0037, kararlar/18): tamamlanan ders x ders günündeki saat ücreti. Hesap sunucuda; ödeme kaydı tutulmaz, öğretmene gösterilmez. */
export function HakedisGovdesi({ bas, bit, tam }: { bas: string; bit: string; tam: boolean }) {
  const duzenler = izinVarMi(useOturum(), "finans.duzenle");
  const cevrimici = useCevrimici();
  const s = useSorgu(`rapor-hakedis?bas=${bas}&bit=${bit}`, (x) => hakedisApi.rapor(bas, bit, x));
  const [form, setForm] = useState<Form | null>(null);
  const yaz = useYazma((g: OgretmenUcretiEkle, ek) => hakedisApi.ucretYaz(g, ek.basliklar), { idempotent: true });
  const akis = useHassasIslem<Islem>({
    yurut: async ({ ad, ...g }) => {
      await yaz.calistir(g);
      gecersizKil("rapor-hakedis");
      return `${ad} için ${TUR[g.tur].toLocaleLowerCase("tr")} ders ücreti kaydedildi.`;
    },
    hataCevir: (e) => ({ metin: yazmaHataMetni(e) }),
    gerekceIster: () => false,
  });

  function devam() {
    if (!form) return;
    const saatKurus = kurusCoz(form.ucret);
    const hatalar = {
      ...(saatKurus === null || saatKurus > SAAT_UCRETI_EN_COK_KURUS ? { ucret: "Geçerli bir tutar yazın. Örnek: 750 ya da 750,50" } : {}),
      ...(form.bas < "2020-01-01" ? { bas: "Bir tarih seçin." } : {}),
    };
    if (saatKurus === null || Object.keys(hatalar).length > 0) return setForm({ ...form, hatalar });
    yaz.niyetiBitir();
    akis.baslat({ ad: form.o.ad, ogretmenId: form.o.ogretmenId, tur: form.tur, saatKurus, gecerliBas: form.bas });
    setForm(null);
  }

  if (s.yukleniyor) return <Yukleniyor />;
  if (!s.veri) return <Hata tekrar={s.yenile}>{cevrimici ? "Hakediş yüklenemedi." : "Bağlantı yok. Rapor bağlanınca görünür."}</Hata>;
  const { ogretmenler, toplam } = s.veri;
  return (
    <div className="rp-govde">
      {akis.sonuc && <Bildirim ton={akis.sonuc.tamam ? "ok" : "hata"} kapat={() => akis.setSonuc(null)}>{akis.sonuc.mesaj}</Bildirim>}
      <dl className="rp-ozet" aria-label="Hakediş özeti">
        <div className="rp-rakam"><dt className="soluk">Toplam hakediş</dt><dd>{paraYaz(toplam.kurus)}</dd></div>
        <div className="rp-rakam"><dt className="soluk">Tamamlanan ders</dt><dd>{toplam.dersSayisi}</dd></div>
        <div className="rp-rakam"><dt className="soluk">Süre</dt><dd>{sureYaz(toplam.dakika)}</dd></div>
      </dl>
      <p className="soluk">Yalnız tamamlanan dersler sayılır; ders günündeki saat ücreti kullanılır. Yapılan ödemeler burada tutulmaz.</p>
      {toplam.ucretsizDers > 0 && <Bildirim ton="hata">{`${toplam.ucretsizDers} dersin ücreti girilmediği için toplama katılmadı.`}</Bildirim>}
      {ogretmenler.length === 0 ? <Bos baslik="Öğretmen yok">Öğretmen eklenince hakedişi burada görünür.</Bos> : (
        <ul className="rp-liste hk-liste" aria-label="Öğretmen hakedişleri">
          {ogretmenler.map((o) => (
            <li key={o.ogretmenId}>
              <span className="hk-ad"><strong>{o.ad}</strong><span className="soluk">{o.dersSayisi} ders · {sureYaz(o.dakika)}{o.ucretsizDers > 0 ? ` · ${o.ucretsizDers} dersin ücreti yok` : ""}</span><span className="soluk">{ucretMetni(o)}</span></span>
              <span className="hk-sag"><strong>{paraYaz(o.kurus)}</strong>{duzenler && <Dugme tur="metin" className="hk-dugme" disabled={!cevrimici} aria-label={`Ücreti düzenle: ${o.ad}`} onClick={() => { akis.setSonuc(null); setForm(formAc(o, "bireysel")); }}>Ücreti düzenle</Dugme>}</span>
            </li>
          ))}
        </ul>
      )}
      {form && <UcretFormu form={form} yaz={setForm} gonder={devam} kapat={() => setForm(null)} tam={tam} />}
      <HassasAkis akis={akis} kabuk={tam ? "alt-sayfa" : "pencere"} ozetle={ucretOzeti} />
    </div>
  );
}
