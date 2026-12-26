import { describe, expect, it } from "vitest";
import { pushPreferencesSchema, pushSubscriptionSchema } from "@/lib/validators/push";
import { categoryOf, isPushEndpoint, isQuiet } from "./rules";
import { chatPushDue } from "./send";

const ub = (hm: string) => new Date(`2026-12-25T${hm}:00+08:00`);

describe("push rules", () => {
  it("every kind of notification has the category a person expects", () => {
    const cases = { task_assigned: "tasks", meeting_assignment: "tasks", plan: "tasks", leave_request_hr: "requests", trip_review: "requests", attendance_correction: "requests", delegation: "requests",
      chat_mention: "chat", chat_message: "chat", announcement_updated: "news", letter: "news", policy: "news", "survey.published": "news", safety: "safety", petition: "other", quiz_live: "other", push_test: "other" };
    for (const [type, category] of Object.entries(cases)) expect(categoryOf(type), type).toBe(category);
  });

  it("quiet time follows Ulaanbaatar hours, also across midnight", () => {
    const night = { quietFrom: 22, quietTo: 7 }, noon = { quietFrom: 12, quietTo: 13 };
    expect(["21:59", "22:00", "00:30", "06:59", "07:00"].map((t) => isQuiet(night, ub(t)))).toEqual([false, true, true, true, false]);
    expect(["11:59", "12:30", "13:00"].map((t) => isQuiet(noon, ub(t)))).toEqual([false, true, false]);
    expect(isQuiet({ quietFrom: null, quietTo: null }, ub("23:00"))).toBe(false);
  });

  it("the server only ever calls the known push services", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-sg2p.notify.windows.com/w/?token=x"]) expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com:5432/x", "https://fcm.googleapis.com.evil.mn/x", "https://evilpush.apple.com.mn/x", "https://evilpush.apple.com/x", "https://a@fcm.googleapis.com/x", "https://192.168.0.154:3000/x", "https://localhost/x", "x"]) expect(isPushEndpoint(bad), bad).toBe(false);
  });

  it("input is checked", () => {
    const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://web.push.apple.com/x", expirationTime: null, keys }).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://db:5432/x", keys }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://web.push.apple.com/x", keys: { ...keys, auth: "" } }).success).toBe(false);
    expect(pushPreferencesSchema.safeParse({ muted: ["chat"], quiet: null }).success).toBe(true);
    expect(pushPreferencesSchema.safeParse({ muted: ["nope"], quiet: null }).success).toBe(false);
    expect(pushPreferencesSchema.safeParse({ muted: [], quiet: { from: 7, to: 7 } }).success).toBe(false);
  });

  it("a lively chat rings once a minute per person and conversation", () => {
    expect([chatPushDue("u", "c", 1e6), chatPushDue("u", "c", 1e6 + 59_000), chatPushDue("v", "c", 1e6 + 1), chatPushDue("u", "c", 1e6 + 60_000)]).toEqual([true, false, true, true]);
  });
});
