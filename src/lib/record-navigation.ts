export type RecordNavigationSearch = { create?: boolean; record?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// An explicitly malformed record selector must never turn into an unrestricted
// list request. The empty string is the invalid-selector sentinel.
export function validateRecordNavigation(search: Record<string, unknown>): RecordNavigationSearch {
  if (Object.prototype.hasOwnProperty.call(search, "record")) {
    return { record: typeof search.record === "string" && UUID.test(search.record) ? search.record.toLowerCase() : "" };
  }
  return search.create === true || search.create === "true" ? { create: true } : {};
}
