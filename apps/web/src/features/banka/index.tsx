import { useState } from "react";
import { ibanYaz } from "@akademi/shared";
import { Bildirim, Dugme } from "../../ui";
import type { BankaBilgisi } from "./api";

/** Havale yapılacak hesap. Bilgi girilmemişse hiçbir değer uydurulmaz, akademiye yönlendirir. */
export function HavaleBilgisi({ banka, bosMetni = "Hesap bilgisi henüz eklenmemiş. Havale yapmadan önce akademiden isteyin." }: { banka: BankaBilgisi | null; bosMetni?: string }) {
  const [kopya, setKopya] = useState<"bos" | "tamam" | "hata">("bos");
  if (!banka) return <p className="soluk">{bosMetni}</p>;
  async function kopyala(iban: string) {
    try {
      await navigator.clipboard.writeText(iban);
      setKopya("tamam");
    } catch {
      setKopya("hata");
    }
  }
  return (
    <div className="bk-bilgi">
      <dl className="bk-kv">
        <dt>Hesap sahibi</dt><dd>{banka.hesapSahibi}</dd>
        <dt>Banka</dt><dd>{banka.bankaAdi}</dd>
        <dt>IBAN</dt><dd className="bk-iban">{ibanYaz(banka.iban)}</dd>
      </dl>
      <Dugme tur="metin" onClick={() => void kopyala(banka.iban)}>IBAN’ı kopyala</Dugme>
      {kopya === "tamam" && <Bildirim ton="ok">IBAN kopyalandı.</Bildirim>}
      {kopya === "hata" && <Bildirim ton="hata">Kopyalanamadı. IBAN’ı seçip elle kopyalayın.</Bildirim>}
    </div>
  );
}
