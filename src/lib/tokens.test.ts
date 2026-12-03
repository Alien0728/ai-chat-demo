import { describe, expect, it } from "vitest";
import { estimateImageTokens, estimateTextTokens } from "@shared/tokens";

describe("token estimates", () => {
  it("estimates English at about 4 characters per token", () => {
    expect(estimateTextTokens("a".repeat(400))).toBe(100);
  });
  it("counts each CJK character as about one token", () => {
    expect(estimateTextTokens("你好世界")).toBe(4);
  });
  it("scales large images down to 1568px on the long edge", () => {
    expect(estimateImageTokens(1568, 1568)).toBe(Math.ceil((1568 * 1568) / 750));
    expect(estimateImageTokens(3136, 3136)).toBe(estimateImageTokens(1568, 1568));
  });
});
