import { expect, test, type Frame, type Page } from "@playwright/test";

const HOUSE = "https://jaskinia.jozzpoly.workers.dev/";

interface Bridge {
  readonly panel: Record<string, Record<string, unknown>>;
  readonly options: {
    readonly opis: Record<string, { readonly nazwa: string }>;
    readonly sygnaly: () => Record<string, number> | null;
    readonly odNowa: () => void;
  };
}
type HouseWindow = Window & { __bridge?: Bridge };

// Jaskinia's own file is replaced by the smallest thing that keeps what the laboratory hands over.
const JK = "window.jk = { podepnij: (read, options) => { window.__bridge = { panel: read(), options }; return Promise.resolve(null); } };";

async function inJaskinia(page: Page): Promise<Frame> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(`${HOUSE}**`, (route) => route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: JK }));
  await page.route("**/house.html", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block;overflow:hidden}</style><iframe src=\"/\"></iframe>",
  }));
  await page.goto("/house.html");
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  if (frame === undefined) throw new Error("the laboratory did not open in the frame");
  await frame.waitForFunction(() => (window as HouseWindow).__bridge !== undefined);
  return frame;
}

async function slide(frame: Frame, group: string, key: string, value: unknown): Promise<void> {
  await frame.evaluate(([into, name, next]) => {
    const values = (window as HouseWindow).__bridge?.panel[into as string];
    if (values === undefined) throw new Error(`no group ${String(into)}`);
    values[name as string] = next;
  }, [group, key, value]);
}

async function speed(frame: Frame): Promise<number> {
  return frame.evaluate(() => (window as HouseWindow).__bridge?.options.sygnaly()?.["prędkość m/s"] ?? -1);
}

test("opened on its own the laboratory asks Jaskinia for nothing", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().startsWith(HOUSE)) asked.push(request.url()); });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator(".r2-studio")).toHaveAttribute("data-runtime", "build");
  expect(asked).toEqual([]);
  expect(await page.evaluate(() => window.jk)).toBeUndefined();
});

test("Jaskinia's sliders move the running world and outlive Restart, STOP and New", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const frame = await inJaskinia(page);
  const studio = frame.locator(".r2-studio");
  const names = await frame.evaluate(() => Object.values((window as HouseWindow).__bridge?.options.opis ?? {}).map((entry) => entry.nazwa));
  expect(names).toEqual(expect.arrayContaining(["Grawitacja", "Moc napędów", "Siła ręki", "Barwa klocków"]));
  expect(new Set(names).size).toBe(names.length);

  await frame.getByRole("button", { name: "RUN", exact: true }).click();
  await expect(studio).toHaveAttribute("data-runtime", "running");
  await page.waitForTimeout(300);
  expect(await speed(frame)).toBe(0);
  await slide(frame, "world", "gravity", 2);
  await expect.poll(() => speed(frame)).toBeGreaterThan(0.2);
  await expect.poll(() => speed(frame)).toBe(0); // it lies on the drawn ground

  for (const again of ["Restart", "STOP"]) {
    await frame.getByRole("button", { name: again, exact: true }).click();
    if (again === "STOP") {
      await frame.getByRole("button", { name: "New", exact: true }).click();
      await frame.getByRole("button", { name: "Seed", exact: true }).click();
      await frame.getByRole("button", { name: "RUN", exact: true }).click();
    }
    await expect(studio).toHaveAttribute("data-runtime", "running");
    await expect.poll(() => speed(frame)).toBeGreaterThan(0.2);
  }
  expect(pageErrors).toEqual([]);
});

test("a panel laid over the picture hides no button and a click still lands", async ({ page }) => {
  const frame = await inJaskinia(page);
  const studio = frame.locator(".r2-studio");
  const canvas = frame.locator("canvas[data-r2-world]");
  const cover = (prawo: number): Promise<void> => page.evaluate((px) => {
    document.querySelector("iframe")?.contentWindow?.postMessage({ jaskinia: 1, type: "zakryte", prawo: px, lewo: 0, gora: 0, dol: 0 }, "*");
  }, prawo);

  await cover(560);
  await expect.poll(async () => (await studio.boundingBox())?.width).toBe(1440 - 560);
  expect((await canvas.boundingBox())?.width).toBe(1440);
  // Only the window around it may say so.
  await frame.evaluate(() => new Promise<void>((heard) => {
    window.addEventListener("message", () => setTimeout(heard, 0), { once: true });
    window.postMessage({ jaskinia: 1, type: "zakryte", prawo: 700 }, "*");
  }));
  expect((await studio.boundingBox())?.width).toBe(1440 - 560);

  // The seam between the last two starter cells, seen from the middle of what is left of the picture.
  await canvas.press("b");
  await page.mouse.click(470, 435);
  await expect(studio).toHaveAttribute("data-bearings", "1");
  await frame.getByRole("button", { name: "RUN", exact: true }).click();
  await expect(studio).toHaveAttribute("data-runtime", "running");
  const boxes = await frame.locator(".r2-island:visible").evaluateAll((islands) => islands.map((island) => island.getBoundingClientRect().toJSON() as DOMRect));
  for (const [index, box] of boxes.entries()) {
    expect(box.right).toBeLessThanOrEqual(1440 - 560);
    for (const other of boxes.slice(index + 1)) {
      expect(box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom).toBe(false);
    }
  }
  await cover(0);
  await expect.poll(async () => (await studio.boundingBox())?.width).toBe(1440);
});
