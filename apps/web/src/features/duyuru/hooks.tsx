import { createContext, useContext, useState, type ReactNode } from "react";
import { DUYURU_ALICI_YOK } from "@akademi/shared";
import { izinVarMi, useOturum } from "../../app/oturum";
import { hataMetni, hataMetniDan } from "../../shared/hata";
import { useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { kursApi } from "../kurs/api";
import { duyuruApi, type DuyuruGonderIstegi, type DuyuruHedefi } from "./api";

export interface Form { hedef: DuyuruHedefi; kursId: string; baslik: string; metin: string }
export interface FormHatalari { kursId?: string; baslik?: string; metin?: string }
const BOS: Form = { hedef: "herkes", kursId: "", baslik: "", metin: "" };

export function duyuruDenetle(f: Form): FormHatalari {
  return {
    ...(f.hedef === "kurs" && !f.kursId ? { kursId: "Kurs seçin." } : {}),
    ...(f.baslik.trim().length < 3 ? { baslik: "Başlığı en az 3 karakterle yazın." } : {}),
    ...(f.metin.trim().length < 3 ? { metin: "Duyuruyu en az 3 karakterle yazın." } : {}),
  };
}
const govde = (f: Form): DuyuruGonderIstegi => ({ baslik: f.baslik.trim(), metin: f.metin.trim(), hedef: f.hedef, kursId: f.hedef === "kurs" ? f.kursId : null });

/** Görünümlerin üstünde: yazılan duyuru yerleşim değişince kaybolmaz. Gönderim geri alınamaz, bu yüzden önce alıcı sayısı gösterilip onay istenir. */
function useDuyuruCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const gonderebilir = izinVarMi(kullanici, "bildirim.duzenle");
  const liste = useSorgu("duyurular", duyuruApi.liste);
  const [form, setForm] = useState<Form | null>(null);
  const [hatalar, setHatalar] = useState<FormHatalari>({});
  const [onay, setOnay] = useState<number | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const kursGorur = izinVarMi(kullanici, "takvim.goruntule");
  const kurslar = useSorgu(form && kursGorur ? "kurslar" : null, (s) => kursApi.kurslar(s));
  const say = useYazma((g: { hedef: DuyuruHedefi; kursId: string | null }) => duyuruApi.aliciSayisi(g));
  const yaz = useYazma((g: DuyuruGonderIstegi, ek) => duyuruApi.gonder(g, ek.basliklar), { idempotent: true, gecersiz: ["duyurular"] });

  async function devam() {
    if (!form) return;
    const h = duyuruDenetle(form);
    setHatalar(h);
    setHata(null);
    if (Object.keys(h).length > 0) return;
    try {
      const g = govde(form);
      const n = await say.calistir({ hedef: g.hedef, kursId: g.kursId });
      if (n === 0) setHata(hataMetni("DOGRULAMA_HATASI", { kural: DUYURU_ALICI_YOK }));
      else setOnay(n);
    } catch (e) {
      setHata(hataMetniDan(e));
    }
  }
  async function gonder() {
    if (!form) return;
    setHata(null);
    try {
      const d = await yaz.calistir(govde(form));
      setOnay(null);
      setForm(null);
      setSonuc(`Duyuru ${d.aliciSayisi} kişiye gönderildi.`);
    } catch (e) {
      setHata(hataMetniDan(e));
    }
  }

  return {
    cevrimici, gonderebilir, liste, form, hatalar, onay, hata, sonuc,
    kurslar: (kurslar.veri ?? []).filter((k) => k.aktif), kursGorur,
    ac: () => { setSonuc(null); setHata(null); setHatalar({}); yaz.niyetiBitir(); setForm(BOS); },
    kapat: () => { setForm(null); setHata(null); },
    formYaz: (k: Partial<Form>) => { setForm((f) => f && { ...f, ...k }); setHatalar({}); setHata(null); },
    devam, gonder, onayKapat: () => { setOnay(null); setHata(null); }, sonucuKapat: () => setSonuc(null),
    sayiliyor: say.mesgul, gonderiliyor: yaz.mesgul,
  };
}
type Cekirdek = ReturnType<typeof useDuyuruCekirdek>;
const Baglam = createContext<Cekirdek | null>(null);
export function DuyuruSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useDuyuruCekirdek()}>{children}</Baglam.Provider>;
}
export function useDuyuru(): Cekirdek {
  const b = useContext(Baglam);
  if (!b) throw new Error("DuyuruSaglayici yok");
  return b;
}
