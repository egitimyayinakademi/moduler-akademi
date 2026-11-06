// 11_web_pwa.test.mjs tarafindan ayri surecte calistirilir (cwd: apps/web). Gercek bilesenler + jsdom. Sonuc stdout'a JSON.
import { createRequire } from "node:module";
import { join } from "node:path";

const WEB = process.cwd();
const gerek = createRequire(join(WEB, "package.json"));
const { JSDOM } = gerek("jsdom");
const dom = new JSDOM("<!doctype html><html><body><button id='acan'>ac</button><div id='kok'></div></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
const g = globalThis as unknown as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
for (const a of ["HTMLElement", "HTMLInputElement", "Event", "KeyboardEvent", "MouseEvent", "Node", "Element", "getComputedStyle"]) g[a] = (dom.window as unknown as Record<string, unknown>)[a];
g.IS_REACT_ACT_ENVIRONMENT = true;

const React = gerek("react");
const { createRoot } = gerek("react-dom/client");
const { act } = React;
const { GuvenlikOnayi } = await import(`file:///${WEB.replaceAll("\\", "/")}/src/ui/GuvenlikOnayi.tsx`);
const { Pencere } = await import(`file:///${WEB.replaceAll("\\", "/")}/src/ui/Katman.tsx`);

const PAROLA = "qa-fikstur-gizli-1";
const doc = dom.window.document;
const kok = doc.getElementById("kok");
const sonuc: Record<string, unknown> = {};
let reddet: ((e: Error) => void) | undefined;
let gelen = "";
const onayla = (p: string) => { gelen = p; return new Promise<void>((_c, r) => { reddet = r; }); };
let kapandi = 0;

const yerlesim = createRoot(kok);
(doc.getElementById("acan") as HTMLElement).focus();
await act(async () => {
  yerlesim.render(React.createElement(Pencere, { etiket: "Güvenlik onayı", kapat: () => { kapandi += 1; } }, React.createElement(GuvenlikOnayi, { onayla, vazgec: () => {} })));
});

const girdi = () => doc.querySelector("input[type=password]") as HTMLInputElement;
sonuc.ilkOdakSifrede = doc.activeElement === girdi();

// Yazma
const yaz = (d: string) => {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
  setter.call(girdi(), d);
  girdi().dispatchEvent(new dom.window.Event("input", { bubbles: true }));
};
await act(async () => { yaz(PAROLA); });
sonuc.yazilirkenOznitelikte = girdi().getAttribute("value") === PAROLA;
sonuc.yazilirkenOuterHtmlde = doc.body.outerHTML.includes(PAROLA);
sonuc.inputAdi = girdi().getAttribute("name");
sonuc.autocomplete = girdi().getAttribute("autocomplete");

// Odak tuzagi: 6 Tab ve 6 Shift+Tab kabin icinde kalir
const kabin = doc.querySelector("[role=dialog]") as HTMLElement;
let disari = 0;
for (const shiftKey of [false, true]) {
  for (let i = 0; i < 6; i++) {
    await act(async () => { doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true })); });
    if (!kabin.contains(doc.activeElement)) disari += 1;
  }
}
sonuc.odakTuzagiKacak = disari;

// Gonderim: alan hemen bosalir, istek bitene kadar DOM'da parola yok
const form = doc.querySelector("form") as HTMLFormElement;
await act(async () => { form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });
sonuc.gonderilenDogru = gelen === PAROLA;
sonuc.gonderimdeDegerBos = girdi().value === "";
sonuc.gonderimdeDomda = doc.body.outerHTML.includes(PAROLA);
await act(async () => { doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
sonuc.escapeKapatti = kapandi;

// Sunucu reddi: parola geri gelmez, alan bos, hata metni parolayi icermez
await act(async () => { reddet?.(new Error("ret")); await Promise.resolve(); });
sonuc.rettenSonraDomda = doc.body.outerHTML.includes(PAROLA);
sonuc.rettenSonraDeger = girdi().value;
await act(async () => { yerlesim.unmount(); });
sonuc.kapaninciDomda = doc.body.outerHTML.includes(PAROLA);

process.stdout.write(`${JSON.stringify(sonuc)}\n`);
process.exit(0);
