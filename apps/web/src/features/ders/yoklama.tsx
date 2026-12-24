import { useState } from "react";
import type { YoklamaDurumu } from "@akademi/shared";
import { izinVarMi, useOturum } from "../../app/oturum";
import { hataMetni } from "../../shared/hata";
import { gecersizKil, useYazma } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { Bildirim, Dugme, MetinAlani } from "../../ui";
import { durumBul, KATILIM_DURUMLARI } from "../../shared/durumSozlugu";
import { dersApi, type OturumGorunumu, type PersonelRandevuGorunumu } from "./api";
import { useDersler } from "./hooks";

const SECENEKLER: readonly YoklamaDurumu[] = ["katildi", "gec_katildi", "katilmadi"];
const GEC_GIRIS = "Öğretmen süresinde girmedi.";
const yoklamali = (r: PersonelRandevuGorunumu) => ["onay_bekliyor", "onaylandi", "tamamlandi", "katilmadi"].includes(r.durum);

/**
 * Yönetimin yoklaması (G-21): süresi geçmiş yoklamayı girer ya da girilmiş yoklamayı düzeltir. Hak değişmez; gerekçe ve kimin girdiği denetime yazılır.
 * Ders başlamadan çizilmez. Kural ve yetki sunucudadır.
 */
export function YonetimYoklamasi({ o, tam }: { o: OturumGorunumu; tam?: boolean }) {
  const d = useDersler();
  const kullanici = useOturum();
  const [acik, setAcik] = useState(false);
  const [secim, setSecim] = useState<Record<string, YoklamaDurumu>>({});
  const [gerekce, setGerekce] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  const yaz = useYazma((g: { yoklama: { randevuId: string; durum: YoklamaDurumu }[]; gerekce: string }, ek) => dersApi.yoklamaDuzelt(o.id, g.yoklama, g.gerekce, ek.basliklar), { idempotent: true, gecersiz: ["ders-oturumlari", "is-listesi"] });

  const kayitlar = (d.randevular.veri ?? []).filter(yoklamali);
  const girilmis = o.durum === "tamamlandi";
  if (!izinVarMi(kullanici, "yoklama.duzenle") || (o.durum !== "yayinda" && !girilmis) || Date.parse(o.baslangicAt) > Date.now() || kayitlar.length === 0) return null;

  const deger = (r: PersonelRandevuGorunumu): YoklamaDurumu | undefined => secim[r.id] ?? (r.katilim as YoklamaDurumu | null | undefined) ?? undefined;
  const degisen = kayitlar.filter((r) => secim[r.id] !== undefined && secim[r.id] !== r.katilim);
  const ac = () => { setSecim({}); setGerekce(girilmis ? "" : GEC_GIRIS); setHata(null); d.sonucuKapat(); setAcik(true); };

  async function kaydet() {
    const eksik = kayitlar.filter((r) => deger(r) === undefined).length;
    if (eksik > 0) { setHata(hataMetni("KATILIM_EKSIK", { eksikSayisi: eksik })); return; }
    if (gerekce.trim().length < 3) { setHata("Nedenini kısaca yazın."); return; }
    setHata(null);
    try {
      await yaz.calistir({ yoklama: (girilmis ? degisen : kayitlar).map((r) => ({ randevuId: r.id, durum: deger(r)! })), gerekce: gerekce.trim() });
      gecersizKil("ders-oturumlari"); gecersizKil("is-listesi");
      setAcik(false);
      d.bildir({ tamam: true, mesaj: girilmis ? "Yoklama düzeltildi." : "Yoklama girildi, ders tamamlandı." });
    } catch (e) { setHata(yazmaHataMetni(e)); }
  }

  if (!acik) {
    return girilmis
      ? <Dugme tur="metin" tam={!!tam} disabled={!d.cevrimici} onClick={ac}>Yoklamayı düzelt</Dugme>
      : <Dugme tam={!!tam} disabled={!d.cevrimici} onClick={ac}>Yoklama gir</Dugme>;
  }
  return (
    <section className="dr-yoklama" aria-label="Yoklama">
      <h3>{girilmis ? "Yoklamayı düzelt" : "Yoklama gir"}</h3>
      <ul>
        {kayitlar.map((r) => (
          <li key={r.id}>
            <strong>{r.ogrenciAd}</strong>
            <div className="og-grup og-grup-tam" role="radiogroup" aria-label={`${r.ogrenciAd} yoklaması`}>
              {SECENEKLER.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={deger(r) === s} className="og-radyo" onClick={() => { setSecim((x) => ({ ...x, [r.id]: s })); setHata(null); }}>{durumBul(KATILIM_DURUMLARI, s).metin}</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <MetinAlani etiket={girilmis ? "Neden düzeltiyorsunuz?" : "Neden siz giriyorsunuz?"} rows={2} maxLength={500} value={gerekce} onChange={(e) => setGerekce(e.target.value)} />
      <p className="soluk">Ders hakları değişmez. Kaydı kimin girdiği denetim kaydına yazılır.</p>
      {hata && <Bildirim ton="hata">{hata}</Bildirim>}
      <Dugme tam={!!tam} disabled={!d.cevrimici || yaz.mesgul || (girilmis && degisen.length === 0)} mesgul={yaz.mesgul} mesgulMetni="Kaydediliyor…" onClick={() => void kaydet()}>{girilmis ? "Düzeltmeyi kaydet" : "Yoklamayı kaydet"}</Dugme>
      <Dugme tur="metin" tam={!!tam} onClick={() => setAcik(false)}>Vazgeç</Dugme>
    </section>
  );
}
