import { describe, expect, it } from "vitest";
import { ASSETS, ASSET_CATEGORIES, assetCategory, assetTags, type AssetId } from "./assets";

describe("asset categories", () => {
  const ids = Object.keys(ASSETS) as AssetId[];
  it("puts every model in a known category with at least one tag", () => {
    for (const id of ids) {
      expect(ASSET_CATEGORIES).toContain(assetCategory(id));
      expect(assetTags(id).length).toBeGreaterThan(0);
    }
  });
  it("lists only enterable-style buildings under buildings (no fences)", () => {
    expect(assetCategory("cabin-fence")).toBe("street");
    expect(assetCategory("cabin-game")).toBe("buildings");
  });
});
