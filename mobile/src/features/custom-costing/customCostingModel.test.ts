import { ApiProtocolError } from "../../core/http/apiClient";
import { parseCustomCostingWorkspace, parseCustomCostingSuggestions, parseCustomCostingInbox, parseCustomCostRupees, customCostRupees } from "./customCostingModel";
import { costingRequest, costingSuggestions, costingWorkspace } from "./__tests__/fixtures";

it("verifies estimate and line identity before displaying private costing", () => {
  const value = costingWorkspace();
  expect(parseCustomCostingWorkspace(value, value.estimateId)).toEqual(value);
  expect(() => parseCustomCostingWorkspace(value, "estimate-b")).toThrow(ApiProtocolError);
  expect(() => parseCustomCostingWorkspace({ ...value, lines: [...value.lines, ...value.lines] }, value.estimateId)).toThrow(ApiProtocolError);
  expect(() => parseCustomCostingWorkspace({ ...value, canReadCosts: false }, value.estimateId)).toThrow(ApiProtocolError);
  expect(() => parseCustomCostingWorkspace({ ...value, readyToSend: true }, value.estimateId)).toThrow(ApiProtocolError);
});
it("validates scoped suggestions and unique requests", () => {
  expect(parseCustomCostingSuggestions(costingSuggestions, "estimate-a").items[0]?.name).toBe("Designer One");
  expect(() => parseCustomCostingSuggestions(costingSuggestions, "estimate-b")).toThrow(ApiProtocolError);
  const page = { items: [costingRequest], pagination: { limit: 20, offset: 0, total: 1, hasMore: false } };
  expect(parseCustomCostingInbox(page).items[0]?.canOpenWorkspace).toBe(false);
  expect(() => parseCustomCostingInbox({ ...page, items: [costingRequest, costingRequest] })).toThrow(ApiProtocolError);
});
it("converts rupee cost inputs into exact paise without silently rounding", () => {
  expect(parseCustomCostRupees("123.45")).toBe(12345);
  expect(parseCustomCostRupees("0.01")).toBe(1);
  expect(parseCustomCostRupees("")).toBeNull();
  expect(customCostRupees(12345)).toBe("123.45");
  for (const value of ["1.001", "1e3", "-2", "Infinity", "90071992547409.92"]) expect(() => parseCustomCostRupees(value)).toThrow();
});
