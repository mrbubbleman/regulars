import { expect, test } from "vitest";
import { RepoError } from "@/lib/errors";
import { FLAVOUR_BY_ID, FLAVOURS } from "@/lib/flavours";

test("every flavour can be looked up by id", () => {
  for (const flavour of FLAVOURS) expect(FLAVOUR_BY_ID[flavour.id]).toBe(flavour);
});

test("RepoError keeps its code and cause", () => {
  const cause = new TypeError("fetch failed");
  const error = new RepoError("offline", "You are offline. Your coffee is still here, so try again soon.", { cause });
  expect(error).toBeInstanceOf(Error);
  expect(error).toMatchObject({ name: "RepoError", code: "offline", cause });
});
