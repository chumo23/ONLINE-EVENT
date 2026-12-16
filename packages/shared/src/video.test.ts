import { describe, expect, it } from "vitest";
import { pickVisibleVideos } from "./video";

const c = (id: string, distance: number, priority = false) => ({ id, distance, priority });

describe("pickVisibleVideos", () => {
  it("keeps everyone when under the limit", () => {
    expect(pickVisibleVideos([c("a", 3), c("b", 9)], 6)).toEqual(new Set(["a", "b"]));
  });

  it("keeps the closest ones when over the limit", () => {
    const picked = pickVisibleVideos([c("far", 12), c("near", 1), c("mid", 5), c("mid2", 6)], 2);
    expect(picked).toEqual(new Set(["near", "mid"]));
  });

  it("always shows the podium speaker, even far away", () => {
    const picked = pickVisibleVideos([c("a", 1), c("b", 2), c("speaker", 30, true)], 2);
    expect(picked).toEqual(new Set(["speaker", "a"]));
  });

  it("does not swap a shown video for a newcomer that is only slightly closer", () => {
    const shown = new Set(["a"]);
    expect(pickVisibleVideos([c("a", 5), c("b", 4)], 1, shown)).toEqual(new Set(["a"]));
    // ...but does once the newcomer is clearly closer.
    expect(pickVisibleVideos([c("a", 5), c("b", 3)], 1, shown)).toEqual(new Set(["b"]));
  });

  it("is deterministic for equal distances and handles max 0", () => {
    expect(pickVisibleVideos([c("b", 2), c("a", 2)], 1)).toEqual(new Set(["a"]));
    expect(pickVisibleVideos([c("a", 1)], 0)).toEqual(new Set());
  });
});
