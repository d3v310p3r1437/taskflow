import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startStreamSessionWatch } from "./watch";

describe("startStreamSessionWatch (CHAT-007)", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("session хүчинтэй үед stream үргэлжилнэ, хүчингүй болмогц нэг удаа хаана", async () => {
    let valid = true;
    const check = vi.fn(async () => valid);
    const onInvalid = vi.fn();
    startStreamSessionWatch(check, onInvalid, 1000);

    await vi.advanceTimersByTimeAsync(2000);
    expect(check).toHaveBeenCalledTimes(2);
    expect(onInvalid).not.toHaveBeenCalled();

    valid = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(onInvalid).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(check).toHaveBeenCalledTimes(3); // stopped after closing
    expect(onInvalid).toHaveBeenCalledTimes(1);
  });

  it("шалгалт алдаа шидвэл stream-ийг хаахгүй, дараагийн tick-д дахин шалгана", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const check = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(false);
    const onInvalid = vi.fn();
    startStreamSessionWatch(check, onInvalid, 1000);

    await vi.advanceTimersByTimeAsync(1000);
    expect(onInvalid).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onInvalid).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("stop() дуудсаны дараа шалгахгүй", async () => {
    const check = vi.fn(async () => true);
    const stop = startStreamSessionWatch(check, vi.fn(), 1000);
    stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(check).not.toHaveBeenCalled();
  });
});
