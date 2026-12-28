import { describe, expect, it, vi } from "vitest";
import { SharedReads } from "@/lib/share-read";

describe("SharedReads", () => {
  it("asks once for visitors who arrive together, and again once it is old", async () => {
    let time = 0;
    const shared = new SharedReads(1000, () => time);
    const read = vi.fn(async () => ({ jobs: ["a"] }));

    const [one, two] = await Promise.all([
      shared.get("roofing", read),
      shared.get("roofing", read),
    ]);
    expect(read).toHaveBeenCalledTimes(1);

    // Changing one visitor's list leaves the others alone.
    one.jobs.push("b");
    expect(two.jobs).toEqual(["a"]);
    expect((await shared.get("roofing", read)).jobs).toEqual(["a"]);

    time = 1000;
    await shared.get("roofing", read);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("keeps different searches apart", async () => {
    const shared = new SharedReads(1000);
    expect(await shared.get("London", async () => 1)).toBe(1);
    expect(await shared.get("Wales", async () => 2)).toBe(2);
  });

  it("tries again after a failure", async () => {
    const shared = new SharedReads(1000);
    await expect(
      shared.get("roofing", () => Promise.reject(new Error("timed out"))),
    ).rejects.toThrow("timed out");
    expect(await shared.get("roofing", async () => "back")).toBe("back");
  });
});
