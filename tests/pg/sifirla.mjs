// Elle: node tests/pg/sifirla.mjs  -> akademi_test_qa semasini down/up/grants ile sifirdan kurar.
import { semayiSifirla, TEST_DB } from './yardimci.mjs';
await semayiSifirla();
console.log(`${TEST_DB} sifirlandi ve kuruldu.`);
