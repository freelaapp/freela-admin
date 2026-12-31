import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PrestartCheckStatus } from "./prestart-check-status";
import type { VacancyPrestartCheck } from "@/modules/admin/infrastructure/admin-api";

describe("PrestartCheckStatus: por que não foi perguntado", () => {
  it.each([
    ["APP_OPENED", "abriu o app no dia"],
    ["RECENT_CONFIRMATION", "confirmou o aceite há pouco"],
  ])("%s", (skipReason, text) => {
    render(<PrestartCheckStatus check={{ status: "SKIPPED", skipReason } as VacancyPrestartCheck} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
