import { useState, type FormEvent } from "react";
import { dersKaydiBaglantisi, type DersKaydiDurumu } from "@akademi/shared";
import { apiGet, apiPost, apiPut } from "../../shared/api";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { gunYaz } from "../../shared/tarih";
import { Bildirim, Dugme, Girdi, Hata, Yukleniyor } from "../../ui";

/** `sahip`: öğretmenin kendi dersi ya da yönetim. Aynı üç uç, farklı kök (kararlar/17). */
export type KayitSahibi = "ogretmen" | "yonetim";
const KOK: Record<KayitSahibi, string> = { ogretmen: "/ogretmen/dersler", yonetim: "/ders-oturumlari" };

export function kayitDurumuCoz(y: unknown): DersKaydiDurumu {
  const d = y as Partial<DersKaydiDurumu> | null;
  if (!d || typeof d.acik !== "boolean" || typeof d.katilimci !== "number" || typeof d.izinEksik !== "number" || typeof d.kayitVar !== "boolean" || typeof d.eklenebilir !== "boolean" || typeof d.bitisAt !== "string") throw new ApiHata("BILINMEYEN");
  return { acik: d.acik, katilimci: d.katilimci, izinEksik: d.izinEksik, kayitVar: d.kayitVar, eklenebilir: d.eklenebilir, bitisAt: d.bitisAt };
}

/** Kaydedilebilir mi: katılımcıların izni tamam mı. Eksik izinde yalnız sayı yazılır, kim olduğu yazılmaz. */
export function izinMetni(d: DersKaydiDurumu): string {
  if (d.katilimci === 0) return "Bu derste kayıtlı öğrenci yok.";
  if (d.izinEksik > 0) return `Bu dersi kaydetmeyin: ${d.izinEksik} katılımcının kayıt izni yok.`;
  return "Bu ders kaydedilebilir: bütün katılımcılar izin verdi.";
}

/** Ders kaydı bölümü. Video Zoom ya da Google Drive'da kalır, burada yalnız paylaşım bağlantısı tutulur. */
export function DersKaydi({ sahip, dersId, yazabilir, tam }: { sahip: KayitSahibi; dersId: string; yazabilir: boolean; tam?: boolean }) {
  const yol = `${KOK[sahip]}/${encodeURIComponent(dersId)}/kayit`;
  const cevrimici = useCevrimici();
  const s = useSorgu(`ders-kaydi?${yol}`, async (x) => kayitDurumuCoz(await apiGet(yol, x)));
  const [form, setForm] = useState<{ baglanti: string; hata?: string } | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const yaz = useYazma(async (g: { baglanti: string } | null) => { await (g ? apiPut(yol, g) : apiPost(`${yol}/kaldir`, {})); }, { gecersiz: ["ders-kaydi"] });
  const t = !!tam;

  async function gonder(g: { baglanti: string } | null) {
    setSonuc(null);
    try {
      await yaz.calistir(g);
      setForm(null);
      setSonuc({ tamam: true, mesaj: g ? "Kayıt eklendi. Derse katılanlar izleyebilir." : "Kayıt bağlantısı kaldırıldı." });
    } catch (e) {
      gecersizKil("ders-kaydi");
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }
  function kaydet(o: FormEvent) {
    o.preventDefault();
    if (!form) return;
    const b = dersKaydiBaglantisi(form.baglanti);
    if (!b) return setForm({ ...form, hata: "Zoom ya da Google Drive paylaşım bağlantısını yapıştırın (https ile başlar)." });
    void gonder({ baglanti: b });
  }

  if (s.yukleniyor) return <Yukleniyor />;
  if (!s.veri) return <Hata tekrar={s.yenile}>Ders kaydı bilgisi yüklenemedi.</Hata>;
  const d = s.veri;
  // İzin metni girilmemişse özellik kapalıdır; öğretmene gösterilmez, yönetim nereden açılacağını görür.
  if (!d.acik && sahip === "ogretmen") return null;
  return (
    <section className="dk-bolum" aria-label="Ders kaydı">
      <h3>Ders kaydı</h3>
      {!d.acik ? <p className="soluk">Kapalı. Açmak için Ayarlar ekranında ders kaydı izin metnini girin.</p> : (
        <>
          {d.kayitVar ? <p>Kayıt eklendi. {gunYaz(d.bitisAt)} gününe kadar izlenebilir.</p> : <p className={d.izinEksik > 0 ? "dk-dur" : undefined}>{izinMetni(d)}</p>}
          {d.kayitVar && d.izinEksik > 0 && <p className="dk-dur">{d.izinEksik} katılımcının izni yok, kayıt şu an izlenemiyor.</p>}
          {sonuc && <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={() => setSonuc(null)}>{sonuc.mesaj}</Bildirim>}
          {yazabilir && !form && (d.eklenebilir || d.kayitVar) && (
            <div className="dk-eylem">
              {d.eklenebilir && <Dugme tur="ikincil" tam={t} disabled={!cevrimici} onClick={() => { setSonuc(null); setForm({ baglanti: "" }); }}>{d.kayitVar ? "Bağlantıyı değiştir" : "Kayıt bağlantısı ekle"}</Dugme>}
              {d.kayitVar && <Dugme tur="metin" tam={t} disabled={!cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaldırılıyor…" onClick={() => void gonder(null)}>Kaydı kaldır</Dugme>}
            </div>
          )}
          {form && (
            <form className="dk-form" noValidate onSubmit={kaydet}>
              <Girdi etiket="Kayıt bağlantısı" type="url" inputMode="url" autoComplete="off" spellCheck={false} maxLength={600} aciklama="Zoom ya da Google Drive paylaşım bağlantısı. Bağlantıyı “görüntüleyebilir” olarak paylaşın." value={form.baglanti} hata={form.hata} onChange={(e) => setForm({ baglanti: e.target.value })} />
              <div className="dk-eylem">
                <Dugme type="submit" tam={t} disabled={!cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaydediliyor…">Kaydet</Dugme>
                <Dugme tur="metin" tam={t} disabled={yaz.mesgul} onClick={() => setForm(null)}>Vazgeç</Dugme>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
