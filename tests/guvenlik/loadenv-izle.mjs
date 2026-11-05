// --import ile yuklenir: server.ts'in .env.local okuma girisimini ve kod gondericisi durumunu gorunur yapar.
const asil = process.loadEnvFile.bind(process);
process.loadEnvFile = (...a) => {
  console.log('QA_LOADENV_CAGRILDI');
  return asil(...a);
};
