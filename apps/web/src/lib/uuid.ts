const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const nilUuid = "00000000-0000-0000-0000-000000000000";

export function parseUuid(value: unknown) {
  return typeof value === "string" &&
    uuidPattern.test(value) &&
    value !== nilUuid
    ? value.toLowerCase()
    : null;
}
