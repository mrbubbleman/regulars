// The places route and its browser side. fetch is MOCKED throughout: nothing here reaches Photon.
// The sample features were copied from a real Photon reply on 30 December 2026.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/places/route";
import { nearbyPlaces, searchPlaces } from "@/lib/places";

const mockFetch = vi.fn<typeof fetch>();
beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

const prufrock = {
  type: "Feature",
  properties: {
    osm_type: "N",
    osm_id: 4185611903,
    osm_key: "amenity",
    osm_value: "cafe",
    housenumber: "23-25",
    name: "Prufrock Coffee",
    street: "Leather Lane",
    city: "London",
    postcode: "EC1N 7TE",
  },
  geometry: { type: "Point", coordinates: [-0.1095201, 51.5199496] },
};
const withProperties = (change: Record<string, unknown>) => ({
  ...prufrock,
  properties: { ...prufrock.properties, ...change },
});
const photonSends = (...features: unknown[]) =>
  mockFetch.mockResolvedValue(Response.json({ type: "FeatureCollection", features }));
const get = (query: string) => GET(new Request(`http://localhost/api/places?${query}`));
const places = async (query: string): Promise<unknown> =>
  ((await (await get(query)).json()) as { places: unknown }).places;

function askedPhoton(): { url: URL; init: RequestInit & { next?: unknown } } {
  const [url, init] = mockFetch.mock.calls[0] ?? [];
  return { url: new URL(String(url)), init: init ?? {} };
}

describe("GET /api/places (Photon mocked)", () => {
  test("searches for places that serve coffee and returns cafes", async () => {
    photonSends(prufrock);
    const response = await get("q=prufrock&lat=51.523456&lng=-0.109876");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await response.json()).toEqual({
      places: [
        {
          placeRef: "osm:N4185611903",
          name: "Prufrock Coffee",
          address: "23-25 Leather Lane, London",
          lat: 51.5199496,
          lng: -0.1095201,
        },
      ],
    });
    const { url } = askedPhoton();
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/api");
    expect(url.searchParams.get("include")).toBe("osm.amenity.cafe,osm.shop.coffee");
  });

  test("rounds the position before it leaves, to about 1 km for a search and 100 m for nearby", async () => {
    photonSends();
    await get("q=x&lat=51.523456&lng=-0.109876");
    expect(askedPhoton().url.search).toContain("lat=51.52&lon=-0.11&");
    mockFetch.mockClear();
    photonSends();
    await get("lat=51.523456&lng=-0.109876");
    const { url } = askedPhoton();
    expect(url.pathname).toBe("/reverse");
    expect(url.search).toContain("lat=51.523&lon=-0.11&radius=2");
  });

  test("sends a generic user agent, a time limit and a cache lifetime", async () => {
    photonSends();
    await get("q=x");
    const { init } = askedPhoton();
    const agent = new Headers(init.headers).get("user-agent");
    expect(agent).toBe("Regulars/0.1 (coffee map app)");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.next).toEqual({ revalidate: 3600 });
  });

  test.each([
    "",
    "q=",
    "q=%20%20",
    `q=${"x".repeat(101)}`,
    "lat=51.5",
    "lng=0.1",
    "q=x&lat=51.5",
    "lat=91&lng=0",
    "lat=0&lng=181",
    "lat=NaN&lng=0",
    "lat=1e1&lng=0",
    "lat=&lng=",
  ])("answers 400 to %j without asking Photon", async (query) => {
    const response = await get(query);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("drops results that make no sense or do not serve coffee", async () => {
    photonSends(
      null,
      "text",
      {},
      { ...prufrock, geometry: null },
      { ...prufrock, geometry: { coordinates: ["0", "51"] } },
      { ...prufrock, geometry: { coordinates: [0, 151] } },
      withProperties({ osm_type: "X" }),
      withProperties({ osm_id: "1" }),
      withProperties({ osm_id: -1 }),
      withProperties({ name: "  " }),
      withProperties({ name: undefined }),
      withProperties({ osm_value: "pub" }),
      prufrock,
    );
    expect(await places("q=x")).toHaveLength(1);
  });

  test("keeps names and addresses within what the database accepts", async () => {
    photonSends(
      withProperties({ name: "n".repeat(200), street: "s".repeat(300) }),
      withProperties({ osm_id: 2, housenumber: undefined, street: undefined, city: undefined }),
    );
    expect(await places("q=x")).toMatchObject([
      { name: "n".repeat(80), address: expect.stringMatching(/^.{200}$/) as unknown },
      { address: null },
    ]);
  });

  test("a cafe mapped twice appears once, always under the same reference", async () => {
    const twin = withProperties({ osm_id: 5185611903 });
    for (const order of [
      [prufrock, twin],
      [twin, prufrock],
    ]) {
      photonSends(...order);
      expect(await places("q=x")).toMatchObject([{ placeRef: "osm:N4185611903" }]);
    }
  });

  test.each<[string, number, () => void]>([
    ["is throttling us", 503, () => mockFetch.mockResolvedValue(new Response("", { status: 429 }))],
    ["fails", 502, () => mockFetch.mockResolvedValue(new Response("", { status: 500 }))],
    ["sends HTML", 502, () => mockFetch.mockResolvedValue(new Response("<html>"))],
    ["sends another shape", 502, () => mockFetch.mockResolvedValue(Response.json({ features: "none" }))],
    ["cannot be reached", 502, () => mockFetch.mockRejectedValue(new TypeError("fetch failed"))],
    ["is too slow", 504, () => mockFetch.mockRejectedValue(new DOMException("Too slow", "TimeoutError"))],
  ])("when Photon %s, answers %i", async (_what, status, arrange) => {
    arrange();
    const response = await get("q=x");
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: expect.any(String) as unknown });
  });

  test("gives up after 5 seconds", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    photonSends();
    await get("q=x");
    expect(limit).toHaveBeenCalledWith(5000);
    limit.mockRestore();
  });
});

describe("places in the browser (our route mocked)", () => {
  const { signal } = new AbortController();
  const cafe = (name: string, lat: number, lng: number) => ({
    placeRef: `osm:N${name.length}`,
    name,
    address: null,
    lat,
    lng,
  });

  test("a blank search asks nobody", async () => {
    expect(await searchPlaces("  ", null, signal)).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("a search sends a rounded position, or none", async () => {
    mockFetch.mockImplementation(async () => Response.json({ places: [] }));
    await searchPlaces(" kiln & co ", { lat: 51.523456, lng: -0.109876 }, signal);
    await searchPlaces("kiln", null, signal);
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/places?q=kiln+%26+co&lat=51.52&lng=-0.11",
      "/api/places?q=kiln",
    ]);
  });

  test("nearby cafes are ordered from the exact position, which stays on the device", async () => {
    const near = cafe("Near", 51.5232, -0.1098);
    const far = cafe("Further", 51.524, -0.112);
    mockFetch.mockResolvedValue(Response.json({ places: [far, near] }));
    expect(await nearbyPlaces({ lat: 51.52321, lng: -0.10981 }, signal)).toEqual([near, far]);
    expect(mockFetch.mock.calls[0]?.[0]).toBe("/api/places?lat=51.523&lng=-0.11");
  });

  test("drops malformed places", async () => {
    const good = cafe("Good", 1, 1);
    mockFetch.mockResolvedValue(Response.json({ places: [null, { ...good, name: "" }, { ...good, lat: "1" }, good] }));
    expect(await searchPlaces("x", null, signal)).toEqual([good]);
  });

  test.each([
    [400, "invalid"],
    [503, "rate-limited"],
    [504, "unavailable"],
    [502, "unavailable"],
  ])("status %i becomes a RepoError with code %s", async (status, code) => {
    mockFetch.mockResolvedValue(Response.json({ error: "x" }, { status }));
    await expect(searchPlaces("x", null, signal)).rejects.toMatchObject({ name: "RepoError", code });
  });

  test("no connection is reported as offline, and a broken body as unavailable", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(searchPlaces("x", null, signal)).rejects.toMatchObject({ code: "offline" });
    mockFetch.mockResolvedValueOnce(new Response("<html>"));
    await expect(searchPlaces("x", null, signal)).rejects.toMatchObject({ code: "unavailable" });
    mockFetch.mockResolvedValueOnce(Response.json({}));
    await expect(searchPlaces("x", null, signal)).rejects.toMatchObject({ code: "unavailable" });
  });

  test("a cancelled search rejects with AbortError, not RepoError", async () => {
    const controller = new AbortController();
    mockFetch.mockImplementation(async (_url, init) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return Response.json({});
    });
    await expect(searchPlaces("x", null, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
