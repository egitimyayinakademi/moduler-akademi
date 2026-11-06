import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { swKaydet, type SwKapsayici } from "./swKayit";
import { YeniSurumBildirimi } from "./YeniSurumBildirimi";

function sahteIsci(state = "installing") {
  const dinleyiciler: Array<() => void> = [];
  return {
    state,
    postMessage: vi.fn(),
    addEventListener: (_: string, f: () => void) => dinleyiciler.push(f),
    durumDegis(s: string) {
      this.state = s;
      dinleyiciler.forEach((f) => f());
    },
  };
}

function sahteKapsayici(controller: unknown, ek: { waiting?: unknown } = {}) {
  const kayitDinleyici: Record<string, () => void> = {};
  const kapDinleyici: Record<string, () => void> = {};
  const kayit = {
    waiting: ek.waiting ?? null,
    installing: null as unknown,
    addEventListener: (ad: string, f: () => void) => { kayitDinleyici[ad] = f; },
    update: vi.fn(async () => {}),
  };
  const kapsayici = {
    controller,
    register: vi.fn(async () => kayit as unknown as ServiceWorkerRegistration),
    addEventListener: (ad: string, f: () => void) => { kapDinleyici[ad] = f; },
  } satisfies SwKapsayici;
  return { kapsayici, kayit, kayitDinleyici, kapDinleyici };
}

describe("swKaydet", () => {
  it("/sw.js kaydedilir; ilk kurulumda (controller yok) yeni sürüm haberi verilmez", async () => {
    const haber = vi.fn();
    const k = sahteKapsayici(null);
    await swKaydet(haber, k.kapsayici, () => {});
    expect(k.kapsayici.register).toHaveBeenCalledWith("/sw.js");
    const isci = sahteIsci();
    k.kayit.installing = isci;
    k.kayitDinleyici.updatefound!();
    isci.durumDegis("installed");
    expect(haber).not.toHaveBeenCalled();
  });

  it("açık sayfada yeni işçi kurulunca haber verir; uygula iletisi gönderir, controllerchange'te yenilenir", async () => {
    const haber = vi.fn();
    const yenile = vi.fn();
    const k = sahteKapsayici({});
    await swKaydet(haber, k.kapsayici, yenile);
    const isci = sahteIsci();
    k.kayit.installing = isci;
    k.kayitDinleyici.updatefound!();
    isci.durumDegis("installing");
    expect(haber).not.toHaveBeenCalled();
    isci.durumDegis("installed");
    expect(haber).toHaveBeenCalledOnce();

    k.kapDinleyici.controllerchange!();
    expect(yenile).not.toHaveBeenCalled(); // kullanıcı istemedi
    (haber.mock.calls[0]![0] as () => void)();
    expect(isci.postMessage).toHaveBeenCalledWith({ tip: "SURUM_ATLA" });
    k.kapDinleyici.controllerchange!();
    expect(yenile).toHaveBeenCalledOnce();
  });

  it("açılışta bekleyen işçi varsa haber verir", async () => {
    const haber = vi.fn();
    const k = sahteKapsayici({}, { waiting: sahteIsci("installed") });
    await swKaydet(haber, k.kapsayici, () => {});
    expect(haber).toHaveBeenCalledOnce();
  });
});

describe("YeniSurumBildirimi", () => {
  it("etkin değilse (geliştirme) kayıt olmaz, bir şey çizmez", () => {
    const kaydet = vi.fn(async () => {});
    const { container } = render(<YeniSurumBildirimi etkin={false} kaydet={kaydet} />);
    expect(kaydet).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("varsayılan test ortamında (production değil) kayıt olmaz", () => {
    const kaydet = vi.fn(async () => {});
    render(<YeniSurumBildirimi kaydet={kaydet} />);
    expect(kaydet).not.toHaveBeenCalled();
  });

  it("yeni sürümde bildirim çıkar; Yenile uygular, Kapat gizler", async () => {
    const u = userEvent.setup();
    const uygula = vi.fn();
    let haber: (f: () => void) => void = () => {};
    const kaydet = vi.fn(async (h: (f: () => void) => void) => { haber = h; });
    render(<YeniSurumBildirimi etkin kaydet={kaydet} />);
    await act(async () => {});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => haber(uygula));
    expect(screen.getByRole("status")).toHaveTextContent("Yeni sürüm hazır.");
    await u.click(screen.getByRole("button", { name: "Yenile" }));
    expect(uygula).toHaveBeenCalledOnce();
    await u.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("kayıt başarısız olursa uygulama düşmez", async () => {
    render(<YeniSurumBildirimi etkin kaydet={async () => { throw new Error("yok"); }} />);
    await act(async () => {});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
