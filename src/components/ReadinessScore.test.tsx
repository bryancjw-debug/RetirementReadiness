import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ReadinessScore } from "./ReadinessScore";

it("labels a 100% estimate as provisional when balances are missing", () => {
  const html = renderToStaticMarkup(<ReadinessScore percent={100} funded incomplete />);
  expect(html).toContain("100.0%");
  expect(html).toContain('data-status="incomplete"');
  expect(html).toContain("Provisional: missing balances");
  expect(html).not.toContain("Projected spending funded");
});
