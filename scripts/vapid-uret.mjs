// Tarayıcı bildirimi (web push) için sunucu anahtarı üretir ve ortam dosyasına yazar. Gizli anahtar ekrana YAZILMAZ.
//   node scripts/vapid-uret.mjs <ortam-dosyasi> <iletisim>     örn. node scripts/vapid-uret.mjs deploy/docker/.env.production mailto:bilgi@ornek.com
// Anahtar zaten varsa dokunmaz: değişirse bütün cihazların yeniden izin vermesi gerekir.
import { createECDH } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const [dosya, iletisim] = process.argv.slice(2);
if (!dosya || !existsSync(dosya) || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(iletisim ?? '')) {
  console.error('Kullanim: node scripts/vapid-uret.mjs <var olan ortam dosyasi> <mailto:adres | https://adres>');
  process.exit(1);
}
const eski = readFileSync(dosya, 'utf8');
if (/^VAPID_(ACIK|GIZLI|ILETISIM)=./m.test(eski)) { console.log('VAPID anahtari zaten var, degistirilmedi.'); process.exit(0); }
const e = createECDH('prime256v1');
e.generateKeys();
const gizli = Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32); // basta sifir bayt dusebilir
appendFileSync(dosya, `${eski.endsWith('\n') || eski === '' ? '' : '\n'}VAPID_ACIK=${e.getPublicKey('base64url')}\nVAPID_GIZLI=${gizli.toString('base64url')}\nVAPID_ILETISIM=${iletisim}\n`);
console.log(`VAPID anahtari ${dosya} dosyasina yazildi.`);
