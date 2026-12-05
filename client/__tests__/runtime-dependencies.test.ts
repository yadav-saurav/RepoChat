import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";

import { cn } from "../lib/utils";

describe("runtime dependency behavior", () => {
  it("keeps query cache updates available", () => {
    const client = new QueryClient();
    const key = ["repositories"];
    const repositories = [{ id: "repo-1", name: "sample" }];

    client.setQueryData(key, repositories);
    expect(client.getQueryData(key)).toEqual(repositories);
    client.clear();
  });

  it("composes utility classes", () => {
    expect(cn("flex", "items-center")).toBe("flex items-center");
  });
});
