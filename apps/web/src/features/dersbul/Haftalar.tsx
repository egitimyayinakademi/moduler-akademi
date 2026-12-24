import { useState } from "react";
import { hakYetmeyenler, type KullanilabilirHak } from "@akademi/shared";
import { Link } from "react-router";
import { Bildirim, Dugme, Hata, Yukleniyor } from "../../ui";
import { useSorgu } from "../../shared/sorgu";
import { gunYaz, saatYaz } from "../../shared/tarih";
import type { DersBulSatiri } from "../randevu/api";
import { PROGRAM, engel, useDersBul, type TopluSonuc } from "./hooks";

/** Seçili olmayan hafta eklenebilir mi: eklenince bütün seçime hak yetmeli. Değilse neden. */
export function hakEngeli(d: DersBulSatiri, secilenler: readonly DersBulSatiri[], haklar: readonly KullanilabilirHak[]): string | null {
  if (hakYetmeyenler([...secilenler.filter((x) => x.oturumId !== d.oturumId), d], haklar).size === 0) return null;
  if (haklar.length === 0) return "Geçerli hak yok";
  return haklar.some((h) => Date.parse(d.baslangicAt) < Date.parse(h.bitisAt)) ? "Hak yetmiyor" : "Paket bu tarihten önce bitiyor";
}

/** Haftalık dersin tarihleri: her satırda durum, yalnız işaretlenenler alınır. Seçim başlangıçta yalnız dokunulan derstir; hak kendiliğinden harcanmaz. */
export function Haftalar({ d, tam, geri }: { d: DersBulSatiri; tam?: boolean; geri: () => void }) {
  const o = useDersBul();
  const s = useSorgu(`${o.kaynak.gecersiz[0]}/haftalar?ders=${d.oturumId}&cocuk=${o.cocukId ?? ""}`, (sinyal) => o.kaynak.haftalar(d.oturumId, sinyal));
  const [secili, setSecili] = useState<ReadonlySet<string>>(new Set([d.oturumId]));
  const [sonuc, setSonuc] = useState<TopluSonuc | null>(null);
  const dersler = s.veri?.dersler ?? [];
  const haklar = s.veri?.haklar ?? [];
  const dersEngeli = (x: DersBulSatiri): string | null => {
    const e = engel(x, o.doldu);
    return e?.tur === "benim" ? (o.kimin === "kendi" ? "Randevunuz var" : "Randevusu var") : e?.tur === "doldu" ? "Doldu" : e?.tur === "cakisma" ? "Bu saatte başka ders var" : null;
  };
  // Liste tazelenince uygunluğu kalkan hafta seçimden kendiliğinden düşer.
  const secilenler = dersler.filter((x) => secili.has(x.oturumId) && !dersEngeli(x));
  const yetmeyen = hakYetmeyenler(secilenler, haklar);
  const alinacak = secilenler.filter((x) => !yetmeyen.has(x.oturumId));
  const kalan = haklar.reduce((t, h) => t + h.kalan, 0);

  const degistir = (id: string) => setSecili((k) => { const y = new Set(k); if (!y.delete(id)) y.add(id); return y; });
  function tumunuSec() {
    const y: DersBulSatiri[] = [...alinacak];
    for (const x of dersler) if (!y.some((z) => z.oturumId === x.oturumId) && !dersEngeli(x) && !hakEngeli(x, y, haklar)) y.push(x);
    setSecili(new Set(y.map((x) => x.oturumId)));
  }
  async function al() {
    setSonuc(null);
    const y = await o.topluAl(alinacak.map((x) => x.oturumId));
    setSonuc(y);
    setSecili(new Set(y.kesildi ? alinacak.filter((x) => !y.alinan.includes(x.oturumId) && !y.alinamayan.has(x.oturumId)).map((x) => x.oturumId) : []));
  }
  const eklenebilir = dersler.some((x) => !alinacak.includes(x) && !dersEngeli(x) && !hakEngeli(x, alinacak, haklar));

  return (
    <div className="db-ozet">
      <h2>{d.kursAd}</h2>
      <p className="soluk">{d.ogretmenAd} · Her hafta ayrı randevudur, sonra tek tek iptal edilebilir.</p>
      {s.yukleniyor && <Yukleniyor />}
      {!s.veri && s.hata && <Hata tekrar={s.yenile}>{s.hata}</Hata>}
      {s.veri && (
        <>
          <ul className="db-haftalar" aria-label="Haftalar">
            {dersler.map((x) => {
              const isaretli = alinacak.includes(x);
              const neden = dersEngeli(x) ?? (isaretli ? null : hakEngeli(x, alinacak, haklar));
              return (
                <li key={x.oturumId}>
                  <label>
                    <input type="checkbox" checked={isaretli} disabled={!!neden || o.mesgul} onChange={() => degistir(x.oturumId)} />
                    <span>{gunYaz(x.baslangicAt)}, {saatYaz(x.baslangicAt)}</span>
                    <span className="soluk">{sonuc?.alinan.includes(x.oturumId) ? "Alındı" : neden ?? `${x.kalanYer} yer kaldı`}</span>
                  </label>
                  {sonuc?.alinamayan.has(x.oturumId) && <p className="alan-hata">{sonuc.alinamayan.get(x.oturumId)}</p>}
                </li>
              );
            })}
          </ul>
          {eklenebilir && !o.mesgul && <Dugme tur="metin" onClick={tumunuSec}>Uygun olanların tümünü seç</Dugme>}
          {sonuc && (
            <Bildirim ton={sonuc.kesildi || sonuc.alinamayan.size > 0 ? "hata" : "ok"}>
              {sonuc.alinan.length > 0 ? `${sonuc.alinan.length} randevu alındı.` : "Randevu alınamadı."}
              {sonuc.yerTutulan > 0 && ` ${sonuc.yerTutulan} tanesi ödeme onayı bekliyor.`}
              {sonuc.alinamayan.size > 0 && ` ${sonuc.alinamayan.size} hafta alınamadı.`}
              {sonuc.kesildi && ` ${sonuc.kesildi}`}
              {sonuc.alinan.length > 0 && <> <Link to={PROGRAM[o.kimin].yol}>{PROGRAM[o.kimin].metin}</Link></>}
            </Bildirim>
          )}
          <p className="db-hak">{alinacak.length > 0 ? `${alinacak.length} hak kullanılır, ${kalan - alinacak.length} hak kalır.` : `Bu ders için ${kalan} hak var.`}</p>
          <Dugme tam={!!tam} disabled={!o.cevrimici || o.mesgul || alinacak.length === 0} mesgul={o.mesgul} mesgulMetni="Alınıyor…" onClick={() => void al()}>
            {alinacak.length > 0 ? `${alinacak.length} randevuyu onayla` : "Hafta seçin"}
          </Dugme>
        </>
      )}
      <Dugme tur="metin" tam={!!tam} disabled={o.mesgul} onClick={geri}>Tek derse dön</Dugme>
    </div>
  );
}
