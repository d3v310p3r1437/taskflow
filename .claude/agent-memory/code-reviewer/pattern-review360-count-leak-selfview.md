---
name: pattern-review360-count-leak-selfview
description: 360 result payload leaks per-group submitted count to subject via ReviewGroupScore.count despite progress[] being emptied
metadata:
  type: project
---

`getReviewResult` (review-report.ts): self-view-д `progress[]` зориуд `[]` (req 5 — subject бүлгээр задаргаа харахгүй), гэвч `competencies[].peer.count` / `.report.count` payload-д ҮЛДЭНЭ.

`count: peerScores.length` = тухайн бүлгийн submitted үнэлэгчийн тоо (үнэлэгч бүр competency бүрт нэг оноо). Тэгэхээр subject devtools/network-ээр peer/report бүлгийн submitted тоог гаргаж авна — progress[] нуухыг тойрч.

**Why concern:** req 5 rationale "цөөн бол хэн өгснийг таах эрсдэл". count нь оноо/нэр биш зөвхөн тоо тул 🔴 биш 🟡. Client (ReviewResultClient) count-г уншдаггүй (avg/hidden л) → count бол dead+leaky.

**How to apply:** ижил төрлийн aggregate тайланд hidden/self-view үед count-ийг серверт 0/omit хийх ёстой. Хэрэв ирээдүйд count-г UI-д хэрэглэвэл !isSelfView эсвэл !hidden нөхцөлөөр. Baseline: [[convention-review360-phase2-anonymity]].
