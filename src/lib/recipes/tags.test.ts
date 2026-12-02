import { describe, expect, it } from "vitest";
import { addTags, cleanTag, MAX_TAG_LENGTH, MAX_TAGS } from "./tags";

describe("tags", () => {
  it("cleans what was typed", () => {
    expect(cleanTag("  #לשבת  ")).toBe("לשבת");
    expect(cleanTag("ילדים   אוהבים")).toBe("ילדים אוהבים");
    expect(cleanTag("x".repeat(100))).toHaveLength(MAX_TAG_LENGTH);
  });
  it("adds several at once, without repeats or empties", () => {
    expect(addTags(["לשבת"], "מהיר, לשבת, , חג")).toEqual(["לשבת", "מהיר", "חג"]);
    expect(addTags([], "Easy, easy")).toEqual(["Easy"]);
  });
  it("stops at the limit", () => {
    const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);
    expect(addTags(full, "עוד")).toEqual(full);
  });
});
