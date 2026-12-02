import { describe, expect, it } from "vitest";
import { whatsappLink } from "./share";

describe("whatsappLink", () => {
  it("encodes the text, line breaks and Hebrew included", () => {
    const url = new URL(whatsappLink("מרק עדשים\nhttps://example.com/x?a=1&b=2"));
    expect(url.origin + url.pathname).toBe("https://wa.me/");
    expect(url.searchParams.get("text")).toBe("מרק עדשים\nhttps://example.com/x?a=1&b=2");
  });
  it("keeps a very long list within what the link can carry", () => {
    const url = new URL(whatsappLink("א".repeat(10_000)));
    expect(url.searchParams.get("text")!.length).toBe(3_500);
  });
});
