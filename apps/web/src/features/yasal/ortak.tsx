import { useState } from "react";
import { Link } from "react-router";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { kisaTarihYaz } from "../../shared/tarih";
import { AltSayfa, Bildirim, Dugme, Hata, Pencere, Yukleniyor } from "../../ui";
import { yasalApi, type YasalMetin, type YasalMetinDurumu } from "./api";

export const AYDINLATMA_BASLIGI = "Kişisel verilerin korunması";
export const AYDINLATMA_YOLU = "/aydinlatma";

/** Düz metin: HTML yorumlanmaz, satır sonları korunur. Uzun metin kendi alanında kayar ve klavyeyle kaydırılabilir. */
export function MetinGovdesi({ m, kayan, etiket }: { m: YasalMetin; kayan?: boolean; etiket: string }) {
  return (
    <>
      <div className={kayan ? "ys-metin ys-kayan" : "ys-metin"} {...(kayan ? { tabIndex: 0, role: "region", "aria-label": etiket } : {})}>{m.metin}</div>
      <p className="soluk">Güncelleme: {kisaTarihYaz(m.guncellemeAt)}</p>
    </>
  );
}

export const useAydinlatma = () => useSorgu("yasal-aydinlatma", yasalApi.aydinlatma);

/** Metin girilmişse bağlantı; girilmemişse hiçbir şey. */
export function AydinlatmaBaglantisi({ sinif }: { sinif?: string }) {
  const s = useAydinlatma();
  return s.veri?.metin ? <Link className={sinif} to={AYDINLATMA_YOLU}>{AYDINLATMA_BASLIGI}</Link> : null;
}

export function AydinlatmaGovdesi() {
  const s = useAydinlatma();
  if (s.yukleniyor) return <Yukleniyor />;
  if (!s.veri) return <Hata tekrar={s.yenile}>Metin yüklenemedi.</Hata>;
  if (!s.veri.metin) return <p className="soluk">Metin henüz yayımlanmadı. Sorularınız için akademiyle iletişime geçin.</p>;
  return <MetinGovdesi m={s.veri.metin} etiket={AYDINLATMA_BASLIGI} />;
}

/**
 * Öğrenci ve veliye, okumadığı güncel metin varken ekranın üstünde bir satır. Bilgilendirmedir, rıza değildir: hiçbir ekranı kapatmaz (kararlar/17).
 * Yüklenemezse sessiz kalır, bir sonraki açılışta yeniden bakılır.
 */
export function AydinlatmaBildirimi({ tam }: { tam: boolean }) {
  const durum = useSorgu("yasal-durumum", yasalApi.durumum);
  const [acik, setAcik] = useState(false);
  if (!durum.veri?.aydinlatmaBekliyor) return null;
  return (
    <div className="ys-bildirim" role="status">
      <p>Kişisel verilerinizi nasıl işlediğimizi anlatan metni okuyun.</p>
      <Dugme tur="ikincil" onClick={() => setAcik(true)}>Metni oku</Dugme>
      {acik && <OkumaKatmani tam={tam} kapat={() => setAcik(false)} />}
    </div>
  );
}

function OkumaKatmani({ tam, kapat }: { tam: boolean; kapat: () => void }) {
  const s = useAydinlatma();
  const cevrimici = useCevrimici();
  const [hata, setHata] = useState<string | null>(null);
  const yaz = useYazma((surum: number) => yasalApi.okudum(surum), { gecersiz: ["yasal-durumum"] });
  const m = s.veri?.metin;
  async function okudum() {
    if (!m) return;
    setHata(null);
    try {
      await yaz.calistir(m.surum);
      kapat();
    } catch (e) {
      gecersizKil("yasal-aydinlatma");
      setHata(hataMetniDan(e));
    }
  }
  const Kabuk = tam ? AltSayfa : Pencere;
  return (
    <Kabuk etiket={AYDINLATMA_BASLIGI} kapat={yaz.mesgul ? undefined : kapat} sinif="ys-katman">
      <div className="onay">
        <h2>{AYDINLATMA_BASLIGI}</h2>
        {s.yukleniyor && <Yukleniyor />}
        {!s.veri && s.hata && <Hata tekrar={s.yenile}>Metin yüklenemedi.</Hata>}
        {m && <MetinGovdesi m={m} kayan etiket="Metin" />}
        {hata && <Bildirim ton="hata">{hata}</Bildirim>}
        <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
          <Dugme tam={tam} disabled={!m || !cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaydediliyor…" onClick={() => void okudum()}>Okudum</Dugme>
          <Dugme tur="metin" tam={tam} disabled={yaz.mesgul} onClick={kapat}>Sonra oku</Dugme>
        </div>
      </div>
    </Kabuk>
  );
}

type Kisi = NonNullable<YasalMetinDurumu["kayitIzni"]>["kisiler"][number];

/** Ders kaydı izni (Profilim): izin metni okunarak verilir, tek dokunuşla geri alınır. Metin girilmemişse bölüm yoktur. */
export function KayitIzinleri({ tam }: { tam: boolean }) {
  const cevrimici = useCevrimici();
  const durum = useSorgu("yasal-durumum", yasalApi.durumum);
  const [kisi, setKisi] = useState<Kisi | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const yaz = useYazma((g: { ogrenciId: string; izin: boolean; surum: number }) => yasalApi.kayitIzni(g), { gecersiz: ["yasal-durumum"] });
  const k = durum.veri?.kayitIzni;
  if (!k || k.kisiler.length === 0) return null;
  async function gonder(kim: Kisi, izin: boolean) {
    setSonuc(null);
    try {
      await yaz.calistir({ ogrenciId: kim.ogrenciId, izin, surum: k!.metin.surum });
      setSonuc({ tamam: true, mesaj: izin ? "İzin kaydedildi." : "İzin geri alındı. Katıldığı derslerin kayıtları artık izlenemez." });
    } catch (e) {
      gecersizKil("yasal-durumum");
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
    setKisi(null);
  }
  const Kabuk = tam ? AltSayfa : Pencere;
  return (
    <section aria-label="Ders kaydı izni">
      <h2 className="pf-alt">Ders kaydı izni</h2>
      <p className="soluk">Bir ders ancak bütün katılımcılar izin verdiyse kaydedilir. İzin vermemek derse katılmayı etkilemez.</p>
      {sonuc && <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={() => setSonuc(null)}>{sonuc.mesaj}</Bildirim>}
      <ul className="pf-liste">
        {k.kisiler.map((x) => (
          <li key={x.ogrenciId} className="ys-izin">
            <span><strong>{x.kendisi ? "Benim iznim" : x.ad}</strong> <span className="soluk">{x.izin ? "İzin verildi" : "İzin verilmedi"}</span></span>
            {x.izin
              ? <Dugme tur="metin" disabled={!cevrimici || yaz.mesgul} aria-label={`İzni geri al: ${x.kendisi ? "benim" : x.ad}`} onClick={() => void gonder(x, false)}>İzni geri al</Dugme>
              : <Dugme tur="ikincil" disabled={!cevrimici || yaz.mesgul} aria-label={`Metni oku ve izin ver: ${x.kendisi ? "benim" : x.ad}`} onClick={() => { setSonuc(null); setKisi(x); }}>Oku ve izin ver</Dugme>}
          </li>
        ))}
      </ul>
      {kisi && (
        <Kabuk etiket="Ders kaydı izni" kapat={yaz.mesgul ? undefined : () => setKisi(null)} sinif="ys-katman">
          <div className="onay">
            <h2>Ders kaydı izni{kisi.kendisi ? "" : `: ${kisi.ad}`}</h2>
            <MetinGovdesi m={k.metin} kayan etiket="İzin metni" />
            <div className={tam ? "onay-eylem-mobil" : "onay-eylem-web"}>
              <Dugme tam={tam} disabled={!cevrimici} mesgul={yaz.mesgul} mesgulMetni="Kaydediliyor…" onClick={() => void gonder(kisi, true)}>İzin veriyorum</Dugme>
              <Dugme tur="metin" tam={tam} disabled={yaz.mesgul} onClick={() => setKisi(null)}>Vazgeç</Dugme>
            </div>
          </div>
        </Kabuk>
      )}
    </section>
  );
}
