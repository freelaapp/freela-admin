import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDebounced } from "./use-debounced";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const setup = (delayMs?: number) =>
  renderHook(({ value }) => useDebounced(value, delayMs), { initialProps: { value: "a" } });

describe("useDebounced", () => {
  it("começa com o valor inicial e só muda depois de 400 ms parado", () => {
    const { result, rerender } = setup();
    expect(result.current).toBe("a");

    rerender({ value: "ab" });
    act(() => void vi.advanceTimersByTime(300));
    rerender({ value: "abc" });
    act(() => void vi.advanceTimersByTime(399));
    expect(result.current).toBe("a");

    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe("abc");
  });

  it("aceita o tempo que cada tela já usava", () => {
    const { result, rerender } = setup(300);
    rerender({ value: "b" });
    act(() => void vi.advanceTimersByTime(300));
    expect(result.current).toBe("b");
  });
});
