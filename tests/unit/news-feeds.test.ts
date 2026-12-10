// Feed parsing for the free news lanes. Network is stubbed; the XML mirrors
// the shapes Google News RSS and Bing News RSS returned on 2026-12-10.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/net", () => ({
  safeFetch: vi.fn(),
  apiFetch: vi.fn(),
}));
import { safeFetch } from "@/lib/server/net";
import { bingNews, googleNews } from "@/lib/server/providers/news";

const ok = (body: string) => ({ status: 200, url: "x", contentType: "application/rss+xml", body, truncated: false });
afterEach(() => vi.mocked(safeFetch).mockReset());

describe("news feeds", () => {
  it("Google News RSS: keeps the dated headline and publisher, marks the redirect link as not openable", async () => {
    vi.mocked(safeFetch).mockResolvedValue(ok(`<rss><channel><item><title>Car fire outside parliament - Example Times</title><link>https://news.google.com/rss/articles/abc?oc=5</link><pubDate>Thu, 10 Dec 2026 06:04:26 GMT</pubDate><source url="https://www.example-times.com">Example Times</source></item><item><title>bad</title><link>https://evil.example/x</link></item></channel></rss>`));
    const r = await googleNews("car fire parliament", "en", "KR");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ title: "Car fire outside parliament", source: "Example Times", domain: "example-times.com", publishedAt: "2026-12-10T06:04:26.000Z", openable: false, via: "google-news" });
    expect(String(vi.mocked(safeFetch).mock.calls[0][0])).toContain("when%3A2d");
  });
  it("Bing News RSS: unwraps the article URL and never keeps Bing's thumbnail", async () => {
    vi.mocked(safeFetch).mockResolvedValue(ok(`<rss><channel><item><title>Fire breaks out &amp; spreads</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fnews.example.kr%2farticle%3fid%3d7&amp;mkt=en-in</link><description>A car burst into flames.</description><pubDate>Wed, 09 Dec 2026 19:46:00 GMT</pubDate><News:Source>Example News</News:Source><News:Image>http://www.bing.com/th?id=X</News:Image></item></channel></rss>`));
    const r = await bingNews("car fire", "en", "KR");
    expect(r[0]).toMatchObject({ title: "Fire breaks out & spreads", url: "https://news.example.kr/article?id=7", source: "Example News", openable: true, via: "bing-news" });
    expect(JSON.stringify(r)).not.toContain("bing.com/th");
  });
  it("reports a rate limit as an unavailable provider, not as zero results", async () => {
    vi.mocked(safeFetch).mockResolvedValue({ ...ok(""), status: 429 });
    await expect(bingNews("x", "en", null)).rejects.toMatchObject({ state: "unavailable" });
  });
});
