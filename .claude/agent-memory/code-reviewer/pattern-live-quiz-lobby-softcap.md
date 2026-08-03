---
name: pattern-live-quiz-lobby-softcap
description: Live-quiz lobby participant soft-cap + kick/leave — host auto-joins & counts toward cap; kick non-persistent (refresh re-joins)
metadata:
  type: project
---

Live тест lobby-д оролцогчийн soft-cap + хасах/гарах нэмэгдсэн (quiz-live.ts joinLiveSession/leaveLiveSession/removeParticipant, getLobbyInfo).

**Non-obvious design facts (do NOT re-flag as bugs — but flag if unintended):**

- **Host auto-joins as a participant.** page.tsx дуудагдах бүрд `joinLiveSession` (idempotent) ажиллана — host ч мөн liveParticipants мөр авна. Host лимит шалгалтыг bypass хийдэг (else salaa) ХАРИН `count(*)` нь host мөрийг тоолно → host нэг слот "иддэг". limit=N бол бодит тоглогч = N-1. Lobby display `count/limit` ч host-ыг оруулна (тогтвортой боловч гэнэтийн).
- **Kick non-persistent.** removeParticipant зөвхөн мөр устгана, ban list алга. Хасагдсан хүн /quiz руу redirect хийгдэнэ (you_were_removed SSE) ч хуудсаа refresh хийвэл page.tsx дахин auto-join хийнэ (лимит дүүрээгүй бол дахин орно). Host давтаж хасахаас өөр аргагүй.

**Secure/correct — do NOT re-flag:**
- Bypass логик зөв: existing-row болон host л bypass; ГАРСАН хүн мөргүй болсон тул лимит ДАХИН шалгагдана (гарч→өөр орж→буцах замаар тойрч болохгүй).
- Advisory-lock хэв маяг feed pin-тэй ижил: `pg_advisory_xact_lock(hashtext(sessionId))` tx дотор, count→insert, onConflictDoNothing backstop. Зөвхөн лимиттэй session-д түгжинэ. Лимит ХАТУУ хэрэгждэг (дүүрвэл "Оролцогчийн тоо дүүрсэн" алдаа) — comment "soft cap" гэсэн нь нэр төдий.
- **TOCTOU CLOSED (2026-08 review):** leave/removeParticipant одоо status-ыг тусад нь уншаад ЗӨВХӨН DELETE дотор `EXISTS(SELECT 1 FROM liveSessions WHERE id=sessionId AND status='lobby')` дэд query-тэй устгана → statement-түвшинд атомик, start болсон бол устгал no-op. (Өмнөх review-д "outside-tx gap" гэж тэмдэглэсэн нь ЗАССАН.)
- **getLobbyInfo org filter ЗАССАН (2026-08 review):** хоёр query хоёулаа `eq(organizationId, orgId)`-той (liveSessions + liveSessionQuestions). Өмнөх "no org filter" gap RESOLVED. Promise.all + innerJoin → N+1-гүй.
- Cross-tenant: leave/remove/join бүгд liveSessions-ыг `eq(organizationId, orgId)`-аар ачаална. removeParticipant delete нь sessionId-аар scoped (org-verified) тул targetUserId дээр тусад нь org шалгах шаардлагагүй.
- removeParticipant эрх: session эзэмшигч ЭСВЭЛ quiz:manage (try/catch requirePermission); host-ыг хасахгүй; audit бичнэ (void, actorName-тай).
- SSE эвент нэрс таарна: server emit `participant_joined/participant_left/you_were_removed`, LiveQuizClient бүгдийг handle хийнэ. you_were_removed нь emitToUser — lobby-д ES аль хэдийн subscribe хийсэн тул хүрнэ; handler `es.close()+router.push("/quiz")` (close нь auto-reconnect зогсооно).
- Live actions revalidatePath дуудахгүй нь ЗӨВ — төлөв SSE-ээр урсдаг, RSC cache биш (createLiveSession л manage list revalidate хийнэ).

**Open minor gaps (low severity):**
- Host slot off-by-one (дээр тайлбарласан) — лимит одоо хатуу тул илүү мэдрэгдэнэ (limit=N → N-1 тоглогч).
- Kick non-persistent (дээр тайлбарласан) — ban list алга.
- you_were_removed handler watchdog interval-ыг шууд clear хийхгүй; unmount дээр цэвэрлэгдэнэ (router.push богино зайтай, нөлөө маш бага).
- leaveLiveSession-д host-ыг гарахаас сервер талд хориглодоггүй (UI зөвхөн non-host-д харуулна); host гарвал createdBy хэвээр, эхлүүлж болно — хор багатай.
- participant_limit багана db:push хийгдээгүй бол БҮХ live flow эвдэрнэ (join/create/getLobbyInfo select хийнэ) — ажил дуусаагүйн шинж, алдаа биш.
