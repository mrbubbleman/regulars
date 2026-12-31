// The sums and the choice of size. Decoding, drawing and the removal of EXIF need a real browser.
import { afterEach, describe, expect, it, vi } from "vitest";
import { RepoError } from "@/lib/errors";
import { attempts, firstWithin, fitWithin, MAX_PHOTO_BYTES, preparePhoto, type Attempt } from "@/lib/photo";

const sized = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });

describe("fitWithin", () => {
  it.each([
    [4032, 3024, 1280, 960],
    [3024, 4032, 960, 1280],
    [800, 600, 800, 600],
    [20000, 3, 1280, 1],
  ])("fits %d by %d into %d by %d", (width, height, fitWidth, fitHeight) => {
    expect(fitWithin(width, height, 1280)).toEqual({ width: fitWidth, height: fitHeight });
  });
});

describe("attempts", () => {
  it("lowers the quality before the size, and never grows a picture", () => {
    const plan = attempts(4032, 3024);
    expect(plan[0]).toEqual({ width: 1280, height: 960, quality: 0.82 });
    expect(plan[1]).toMatchObject({ width: 1280 });
    expect(plan.at(-1)?.width).toBeLessThan(plan[0]?.width ?? 0);
    for (const { width, height } of attempts(300, 200)) expect([width, height]).toEqual([300, 200]);
  });
});

describe("firstWithin", () => {
  const plan = attempts(4032, 3024);

  it("stops at the first one that fits", async () => {
    const encode = vi.fn(({ quality }: Attempt) => Promise.resolve(sized(quality > 0.75 ? 300_000 : 150_000)));
    const blob = await firstWithin(plan, MAX_PHOTO_BYTES, encode);
    expect(blob?.size).toBe(150_000);
    expect(encode).toHaveBeenCalledTimes(2);
  });

  it("gives up when nothing does", async () => {
    expect(await firstWithin(plan, MAX_PHOTO_BYTES, () => Promise.resolve(sized(300_000)))).toBeNull();
  });
});

describe("preparePhoto", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("explains a file that is not a picture", async () => {
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new DOMException("bad", "InvalidStateError")));
    const failure = preparePhoto(new Blob(["not a photo"]));
    await expect(failure).rejects.toBeInstanceOf(RepoError);
    await expect(failure).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("JPEG or PNG") });
  });
});
