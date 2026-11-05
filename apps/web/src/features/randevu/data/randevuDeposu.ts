import { ApiHata } from "../../../shared/hata";
import type { Randevu } from "../model";

/**
 * Randevu verisi arayüzü. API gelince yalnız bu arayüzün gerçek (HTTP) uygulaması yazılır;
 * görünümler ve kancalar değişmez. İş kuralları (iptal süresi, hak defteri) sunucudadır.
 */
export interface RandevuDeposu {
  listele(): Promise<Randevu[]>;
  hakBakiyesi(): Promise<number>;
  /** Süre içi iptal: randevu iptal olur, 1 ders hakkı iade edilir (K1). */
  iptalEtVeHakkiGeriVer(id: string): Promise<{ hakBakiyesi: number }>;
  baskaDerseGec(id: string): Promise<Randevu>;
  paraIadesiIste(id: string): Promise<{ talepNo: string }>;
}

const SAAT = 3_600_000;
const IPTAL_SAATI = 24;

function saatBasi(t: number): number {
  return Math.floor(t / SAAT) * SAAT;
}

function yeni(id: string, dersAdi: string, ogretmen: string, simdi: Date, saatFarki: number, durum: Randevu["durum"]): Randevu {
  const bas = saatBasi(simdi.getTime()) + saatFarki * SAAT;
  return {
    id,
    dersAdi,
    ogretmen,
    baslangic: new Date(bas).toISOString(),
    sureDk: 45,
    durum,
    iptalSonu: new Date(bas - IPTAL_SAATI * SAAT).toISOString(),
  };
}

/** Sahte veri: API hazır olana kadar. `simdi` testte sabitlenir. */
export function sahteRandevuDeposu(simdi: () => Date = () => new Date()): RandevuDeposu {
  const t0 = simdi();
  let hak = 4;
  let sayac = 0;
  let liste: Randevu[] = [
    yeni("r1", "İngilizce Konuşma", "Elif Kaya", t0, 5, "planli"), // iptal süresi geçmiş
    yeni("r2", "Matematik", "Mert Aydın", t0, 50, "planli"),
    yeni("r3", "Fizik", "Selin Demir", t0, 98, "planli"),
    yeni("r4", "İngilizce Konuşma", "Elif Kaya", t0, 146, "planli"),
    yeni("r5", "Matematik", "Mert Aydın", t0, -70, "tamamlandi"),
    yeni("r6", "Fizik", "Selin Demir", t0, -166, "gelmedi"),
    yeni("r7", "İngilizce Konuşma", "Elif Kaya", t0, -240, "iptal"),
  ];

  const bul = (id: string): Randevu => {
    const r = liste.find((x) => x.id === id);
    if (!r) throw new ApiHata("RANDEVU_BULUNAMADI");
    return r;
  };
  const degistir = (id: string, yama: Partial<Randevu>) => {
    liste = liste.map((x) => (x.id === id ? { ...x, ...yama } : x));
    return bul(id);
  };
  const iptalEdilebilirMi = (r: Randevu) => {
    if (r.durum === "iptal") throw new ApiHata("RANDEVU_ZATEN_IPTAL");
    if (simdi().getTime() >= Date.parse(r.iptalSonu)) throw new ApiHata("IPTAL_SURESI_GECTI", { saat: IPTAL_SAATI });
  };

  return {
    async listele() {
      return liste.map((r) => ({ ...r }));
    },
    async hakBakiyesi() {
      return hak;
    },
    async iptalEtVeHakkiGeriVer(id) {
      iptalEdilebilirMi(bul(id));
      degistir(id, { durum: "iptal" });
      hak += 1;
      return { hakBakiyesi: hak };
    },
    async baskaDerseGec(id) {
      const r = bul(id);
      iptalEdilebilirMi(r);
      const bas = Date.parse(r.baslangic) + 48 * SAAT;
      return degistir(id, { baslangic: new Date(bas).toISOString(), iptalSonu: new Date(bas - IPTAL_SAATI * SAAT).toISOString() });
    },
    async paraIadesiIste(id) {
      const r = bul(id);
      if (r.paraIadeTalebiNo) throw new ApiHata("IADE_TALEBI_VAR", { talepNo: r.paraIadeTalebiNo });
      sayac += 1;
      const talepNo = `IT-${1000 + sayac}`;
      degistir(id, { paraIadeTalebiNo: talepNo });
      return { talepNo };
    },
  };
}
