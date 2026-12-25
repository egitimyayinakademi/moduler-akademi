import { createCipheriv, createECDH, createHmac, createPrivateKey, createPublicKey, randomBytes, sign, type KeyObject } from "node:crypto";

/**
 * Tarayıcı bildirimi (Web Push), kütüphanesiz: gövde şifrelemesi RFC 8291 (aes128gcm, RFC 8188), sunucu kimliği VAPID RFC 8292 (ES256).
 * Aradaki bildirim sunucusu (Google, Apple, Mozilla) metni okuyamaz; yalnız cihaz açar.
 */
const b64 = (b: Buffer): string => b.toString("base64url");
const hmac = (anahtar: Buffer, veri: Buffer): Buffer => createHmac("sha256", anahtar).update(veri).digest();
const metin = (s: string): Buffer => Buffer.from(s, "ascii");

const KAYIT_BOYU = 4096;
/** Tek kayda sığan en uzun açık metin (kayıt boyu - 16 bayt etiket - 1 bayt sınır). Bildirim sunucularının ortak sınırı 4096 bayt gövdedir. */
export const EN_COK_GOVDE = 3000;

export interface PushAnahtarlari { acikAnahtar: string; gizli: string }

/** RFC 8291 bölüm 3.4. `sabit` yalnız testte (RFC ek A örneği) verilir. */
export function govdeSifrele(govde: Buffer, a: PushAnahtarlari, sabit?: { tuz: Buffer; ozelAnahtar: Buffer }): Buffer {
  if (govde.length > EN_COK_GOVDE) throw new Error("bildirim gövdesi çok uzun");
  const alici = Buffer.from(a.acikAnahtar, "base64url");
  const ecdh = createECDH("prime256v1");
  if (sabit) ecdh.setPrivateKey(sabit.ozelAnahtar); else ecdh.generateKeys();
  const gonderen = ecdh.getPublicKey();
  const tuz = sabit?.tuz ?? randomBytes(16);

  const prkAnahtar = hmac(Buffer.from(a.gizli, "base64url"), ecdh.computeSecret(alici));
  const ikm = hmac(prkAnahtar, Buffer.concat([metin("WebPush: info\0"), alici, gonderen, Buffer.from([1])]));
  const prk = hmac(tuz, ikm);
  const cek = hmac(prk, metin("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, metin("Content-Encoding: nonce\0\x01")).subarray(0, 12);

  const sifre = createCipheriv("aes-128-gcm", cek, nonce);
  const govdeSifreli = Buffer.concat([sifre.update(Buffer.concat([govde, Buffer.from([2])])), sifre.final(), sifre.getAuthTag()]);
  const baslik = Buffer.alloc(21);
  tuz.copy(baslik, 0);
  baslik.writeUInt32BE(KAYIT_BOYU, 16);
  baslik.writeUInt8(gonderen.length, 20);
  return Buffer.concat([baslik, gonderen, govdeSifreli]);
}

export interface VapidKimligi { acik: string; ozel: KeyObject; iletisim: string }

const TUTMUYOR = "VAPID açık ve gizli anahtarı birbirini tutmuyor";

/** Anahtarları doğrular. Hata iletisinde anahtar yer almaz. */
export function vapidKimligi(acik: string, gizli: string, iletisim: string): VapidKimligi {
  const a = Buffer.from(acik, "base64url");
  const d = Buffer.from(gizli, "base64url");
  if (a.length !== 65 || a[0] !== 4 || d.length !== 32) throw new Error("VAPID anahtarları geçersiz");
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(iletisim)) throw new Error("VAPID_ILETISIM mailto: ya da https: olmalı");
  const jwk = { kty: "EC", crv: "P-256", x: b64(a.subarray(1, 33)), y: b64(a.subarray(33)), d: b64(d) };
  let ozel: KeyObject;
  // Node'un yeni sürümleri tutmayan çifti burada kendi hatasıyla reddeder; ileti tek olsun.
  try { ozel = createPrivateKey({ key: jwk, format: "jwk" }); } catch { throw new Error(TUTMUYOR); }
  const turetilen = createPublicKey(ozel).export({ format: "jwk" });
  const e = createECDH("prime256v1");
  e.setPrivateKey(d);
  if (turetilen.x !== jwk.x || !e.getPublicKey().equals(a)) throw new Error(TUTMUYOR);
  return { acik, ozel, iletisim };
}

export function vapidBasligi(v: VapidKimligi, adres: string, simdiSn = Math.floor(Date.now() / 1000)): string {
  const parca = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const imzasiz = `${parca({ typ: "JWT", alg: "ES256" })}.${parca({ aud: new URL(adres).origin, exp: simdiSn + 12 * 3600, sub: v.iletisim })}`;
  return `vapid t=${imzasiz}.${b64(sign("sha256", Buffer.from(imzasiz), { key: v.ozel, dsaEncoding: "ieee-p1363" }))}, k=${v.acik}`;
}

/** tamam: sunucu kabul etti; oldu: tarayıcı aboneliği kaldırmış (bir daha denenmez); tekrar: geçici hata. */
export type PushSonucu = "tamam" | "oldu" | "tekrar";

export async function pushGonder(v: VapidKimligi, a: PushAnahtarlari & { adres: string }, govde: object, getir: typeof fetch = fetch): Promise<PushSonucu> {
  const y = await getir(a.adres, {
    method: "POST",
    headers: { authorization: vapidBasligi(v, a.adres), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "7200", urgency: "normal" },
    body: new Uint8Array(govdeSifrele(Buffer.from(JSON.stringify(govde)), a)),
    // Yönlendirme izlenmez: izinli sunucu listesi ilk adresle sınırlı kalmasın.
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  await y.body?.cancel();
  if (y.status >= 200 && y.status < 300) return "tamam";
  return y.status === 404 || y.status === 410 ? "oldu" : "tekrar";
}
