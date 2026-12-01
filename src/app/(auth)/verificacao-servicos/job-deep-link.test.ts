import { describe, expect, it } from "vitest";

import { jobIdFromSearch } from "./job-deep-link";

describe("jobIdFromSearch", () => {
  it("lê o id do serviço", () => {
    expect(jobIdFromSearch("?job=4f9c1a2b-0000-1111")).toBe("4f9c1a2b-0000-1111");
  });
  it("sem o parâmetro ou com valor estranho: null", () => {
    expect(jobIdFromSearch("")).toBeNull();
    expect(jobIdFromSearch("?job=")).toBeNull();
    expect(jobIdFromSearch("?job=<script>")).toBeNull();
    expect(jobIdFromSearch(`?job=${"a".repeat(65)}`)).toBeNull();
  });
});
