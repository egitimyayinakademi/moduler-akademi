import { useState, type FormEvent } from "react";
import { ODEV_METIN_EN_COK } from "@akademi/shared";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { Bildirim, Dugme, Girdi, Hata, MetinAlani, Yukleniyor } from "../../ui";
import { odevApi, odevYolu, type OdevGirdisi, type OdevSahibi } from "./api";
import { sonTarihMetni, yapanMetni } from "./model";

interface Form { metin: string; sonTarih: string; hata?: string }

/** Ders ayrıntısında ödev: ders başına tek ödev; öğrenciler "yaptım" işaretledikçe adları görünür. Not ya da puan yok (kararlar/18). */
export function DersOdevi({ sahip, dersId, yazabilir, tam }: { sahip: OdevSahibi; dersId: string; yazabilir: boolean; tam?: boolean }) {
  const yol = odevYolu(sahip, dersId);
  const cevrimici = useCevrimici();
  const s = useSorgu(`ders-odevi?${yol}`, (x) => odevApi.ders(yol, x));
  const [form, setForm] = useState<Form | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const yaz = useYazma((g: OdevGirdisi | null) => odevApi.yaz(yol, g), { gecersiz: ["ders-odevi"] });
  const t = !!tam;

  async function gonder(g: OdevGirdisi | null) {
    setSonuc(null);
    try {
      await yaz.calistir(g);
      setForm(null);
      setSonuc({ tamam: true, mesaj: g ? "Ödev kaydedildi. Öğrenciler Ödevlerim ekranında görür." : "Ödev kaldırıldı." });
    } catch (e) {
      gecersizKil("ders-odevi");
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }
  function kaydet(o: FormEvent) {
    o.preventDefault();
    if (!form) return;
    const metin = form.metin.trim();
    if (!metin) return setForm({ ...form, hata: "Ödevi yazın." });
    void gonder({ metin, sonTarih: form.sonTarih || null });
  }

  if (s.yukleniyor) return <Yukleniyor />;
  if (!s.veri) return <Hata tekrar={s.yenile}>Ödev bilgisi yüklenemedi.</Hata>;
  const { odev, ogrenciler, verilebilir } = s.veri;
  return (
    <section className="dk-bolum" aria-label="Ödev">
      <h3>Ödev</h3>
      {sonuc && <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={() => setSonuc(null)}>{sonuc.mesaj}</Bildirim>}
      {!form && (odev ? (
        <>
          <p className="od-metin">{odev.metin}</p>
          {odev.sonTarih && <p className="soluk">{sonTarihMetni(odev.sonTarih)}</p>}
          {ogrenciler.length > 0 && (
            <details className="od-yapan">
              <summary>{yapanMetni(ogrenciler)}</summary>
              <ul>{ogrenciler.map((x) => <li key={x.ogrenciId}><span>{x.ad}</span><span className="soluk">{x.yapildiAt ? "Yaptı" : "Henüz işaretlemedi"}</span></li>)}</ul>
            </details>
          )}
        </>
      ) : <p className="soluk">Bu derse ödev verilmedi.</p>)}
      {yazabilir && !form && (verilebilir || odev) && (
        <div className="dk-eylem">
          {verilebilir && <Dugme tur="ikincil" tam={t} disabled={!cevrimici} onClick={() => { setSonuc(null); setForm({ metin: odev?.metin ?? "", sonTarih: odev?.sonTarih ?? "" }); }}>{odev ? "Ödevi düzenle" : "Ödev ver"}</Dugme>}
          {odev && <Dugme tur="metin" tam={t} disabled={!cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaldırılıyor…" onClick={() => void gonder(null)}>Ödevi kaldır</Dugme>}
        </div>
      )}
      {form && (
        <form className="dk-form" noValidate onSubmit={kaydet}>
          <MetinAlani etiket="Ne yapılacak" rows={4} maxLength={ODEV_METIN_EN_COK} value={form.metin} hata={form.hata} onChange={(e) => setForm({ metin: e.target.value, sonTarih: form.sonTarih })} />
          <Girdi etiket="Son tarih" type="date" aciklama="Boş bırakılabilir." value={form.sonTarih} onChange={(e) => setForm({ ...form, sonTarih: e.target.value })} />
          <div className="dk-eylem">
            <Dugme type="submit" tam={t} disabled={!cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaydediliyor…">Kaydet</Dugme>
            <Dugme tur="metin" tam={t} disabled={yaz.mesgul} onClick={() => setForm(null)}>Vazgeç</Dugme>
          </div>
        </form>
      )}
    </section>
  );
}
