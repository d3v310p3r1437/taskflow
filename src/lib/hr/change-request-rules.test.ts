import { describe, it, expect } from "vitest";
import { staleFields, isOwnRequest, canCancel, unacknowledgedStale } from "./change-request-rules";

describe("өөрчлөлтийн хүсэлт (Q-46)", () => {
  it("HR-016: зөвхөн хүсэлтэд хамаарах талбарын өөрчлөлт stale болно", () => {
    const old = { phone2: "99", permanentAddress: "А" };
    expect(staleFields(old, { phone2: "99", permanentAddress: "А" })).toEqual([]);
    expect(staleFields(old, { phone2: "88", permanentAddress: "А" })).toEqual(["phone2"]);
  });
  it("HR-016: null ба хоосон мөр ижил", () => {
    expect(staleFields({ a: null }, { a: "" })).toEqual([]);
    expect(staleFields({ a: undefined }, { a: "  " })).toEqual([]);
  });
  it("Q-46(3): анх байгаагүй 1:1 бичлэг хооронд үүссэн бол stale", () => {
    expect(staleFields({}, { served: "true", militaryIdNo: null })).toEqual(["served"]);
  });
  it("Q-46(3): харсан утгаар баталгаажуулна — дахин өөрчлөгдсөн бол хүчингүй", () => {
    expect(unacknowledgedStale(["phone2"], { phone2: "88" }, { phone2: "88" })).toEqual([]);
    expect(unacknowledgedStale(["phone2"], { phone2: "77" }, { phone2: "88" })).toEqual(["phone2"]);
    expect(unacknowledgedStale(["phone2"], { phone2: "88" }, {})).toEqual(["phone2"]);
  });
  it("Q-46(2): өөрийн гаргасан эсвэл өөрийнх нь бүртгэлийн хүсэлтийг шийдэхгүй", () => {
    expect(isOwnRequest({ requestedBy: "u1" }, "u1", "u1")).toBe(true);
    expect(isOwnRequest({ requestedBy: "u2" }, "u1", "u1")).toBe(true);
    expect(isOwnRequest({ requestedBy: "u2" }, "u2", "u1")).toBe(false);
  });
  it("Q-46(1): зөвхөн гаргагч, зөвхөн pending үед цуцална", () => {
    expect(canCancel({ requestedBy: "u1", status: "pending" }, "u1")).toBe(true);
    expect(canCancel({ requestedBy: "u1", status: "approved" }, "u1")).toBe(false);
    expect(canCancel({ requestedBy: "u2", status: "pending" }, "u1")).toBe(false);
  });
});
