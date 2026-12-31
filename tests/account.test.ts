import { describe, expect, it } from "vitest";
import { linkProblem, safePath, wantedPath } from "../src/components/account/return-to";
import { parseSentEmail, secondsToWait } from "../src/components/account/sent-email";
import { suggestUsername, tidyUsername, usernameProblem } from "../src/components/account/username";
import { USERNAME } from "../src/lib/types";

const SITE = "https://regulars.example";

describe("where to go after signing in", () => {
  it("keeps a path and its query", () => {
    expect(safePath("/cafe/osm%3AN1?from=map", SITE)).toBe("/cafe/osm%3AN1?from=map");
  });

  it.each([
    null,
    "",
    "map",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "https://evil.example",
    "javascript:alert(1)",
  ])("sends %j to the feed", (value) => {
    expect(safePath(value, SITE)).toBe("/");
  });

  it("uses the page someone was on, without what Supabase put in the fragment", () => {
    expect(wantedPath(`${SITE}/join/abc?x=1#error_code=otp_expired`)).toBe("/join/abc?x=1");
  });

  it("uses returnTo on the sign-in page itself", () => {
    expect(wantedPath(`${SITE}/sign-in?returnTo=%2Fmap%3Fshow%3Dbeen`)).toBe("/map?show=been");
    expect(wantedPath(`${SITE}/sign-in`)).toBe("/");
    expect(wantedPath(`${SITE}/sign-in?returnTo=//evil.example`)).toBe("/");
  });

  it("never goes round in a circle", () => {
    expect(wantedPath(`${SITE}/sign-in?returnTo=/sign-in?returnTo=/map`)).toBe("/");
  });
});

describe("a link that did not work", () => {
  it("tells an expired link from another failure", () => {
    expect(linkProblem("#error=access_denied&error_code=otp_expired&error_description=x")).toMatch(/expired/);
    expect(linkProblem("#error=server_error&error_code=unexpected_failure")).toMatch(/did not sign you in/);
  });

  it("says nothing about other fragments", () => {
    expect(linkProblem("")).toBeNull();
    expect(linkProblem("#followers")).toBeNull();
  });
});

describe("usernames", () => {
  it("tidies what is typed", () => {
    expect(tidyUsername(" @Jess_H ")).toBe("jess_h");
  });

  it.each([
    ["ab", /short by 1/],
    ["a".repeat(23), /long by 3/],
    ["jess harding", /Use only/],
    ["zoë", /Use only/],
    ["", /Choose/],
  ])("says what is wrong with %j", (username, words) => {
    expect(usernameProblem(username)).toMatch(words);
  });

  it("agrees with the rule in the contract", () => {
    for (const username of ["abc", "a_1", "a".repeat(20), "ab", "a".repeat(21), "A bc", "é__"]) {
      expect(usernameProblem(username) === null).toBe(USERNAME.test(username));
    }
  });

  it.each([
    ["Jess Harding", "jess_harding"],
    ["Łukasz Żak", "lukasz_zak"],
    ["Siân O’Brien", "sian_obrien"],
    ["Bartholomew Featherstonehaugh", "bartholomew_feathers"],
    ["Li", ""],
    ["村上春樹", ""],
  ])("suggests one for %s", (name, username) => {
    expect(suggestUsername(name)).toBe(username);
    if (username) expect(usernameProblem(username)).toBeNull();
  });
});

describe("the email that was sent", () => {
  const now = 1_800_000_000_000;

  it("counts down the minute before another can go", () => {
    expect(secondsToWait(now, now)).toBe(60);
    expect(secondsToWait(now, now + 59_001)).toBe(1);
    expect(secondsToWait(now, now + 60_000)).toBe(0);
    // The clock was put back.
    expect(secondsToWait(now, now - 3_600_000)).toBe(60);
  });

  it("is remembered for an hour", () => {
    const json = JSON.stringify({ email: "jess@example.com", sentAt: now });
    expect(parseSentEmail(json, now + 1000)).toEqual({ email: "jess@example.com", sentAt: now });
    expect(parseSentEmail(json, now + 3_600_000)).toBeNull();
    expect(parseSentEmail(json, now - 1000)).toBeNull();
  });

  it.each([null, "", "{", "null", "[]", '{"email":1,"sentAt":2}', '{"email":"a@b.c"}'])("ignores %j", (json) => {
    expect(parseSentEmail(json, now)).toBeNull();
  });
});
