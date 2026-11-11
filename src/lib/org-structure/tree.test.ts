import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { collectUnitTreeIds, collectDescendantIds, checkParentSelf, checkParentCycle } from "./tree";

//        root
//       /    \
//      a      b
//     / \     |
//    a1 a2    b1
const units = [
  { id: "root", parentId: null },
  { id: "a", parentId: "root" },
  { id: "b", parentId: "root" },
  { id: "a1", parentId: "a" },
  { id: "a2", parentId: "a" },
  { id: "b1", parentId: "b" },
];

describe("collectUnitTreeIds (нэгжийн хүрээ: өөрийн нэгж + удам)", () => {
  it("Q-31: үндэс өөрөө орно, BFS дарааллаар бүх удам", () => {
    expect(collectUnitTreeIds(units, ["a"])).toEqual(["a", "a1", "a2"]);
    expect(collectUnitTreeIds(units, ["root"])).toEqual(["root", "a", "b", "a1", "a2", "b1"]);
  });
  it("Q-31: олон үндэс (үндсэн + хавсран) давхардахгүй нэгдэнэ", () => {
    expect(collectUnitTreeIds(units, ["a", "b", "a1"])).toEqual(["a", "b", "a1", "a2", "b1"]);
  });
  it("дэд нэгжгүй навч зөвхөн өөрийгөө буцаана; үл мэдэгдэх id орно (шүүхгүй)", () => {
    expect(collectUnitTreeIds(units, ["b1"])).toEqual(["b1"]);
    expect(collectUnitTreeIds(units, ["zzz"])).toEqual(["zzz"]);
  });
  it("цикл байсан ч төгсөнө (visited set)", () => {
    const cyc = [{ id: "x", parentId: "y" }, { id: "y", parentId: "x" }];
    expect(collectUnitTreeIds(cyc, ["x"]).sort()).toEqual(["x", "y"]);
  });
  it("хоосон үндэс → хоосон", () => {
    expect(collectUnitTreeIds(units, [])).toEqual([]);
  });
});

describe("collectDescendantIds (үндэс ороогүй)", () => {
  it("зөвхөн удам, BFS дараалал", () => {
    expect(collectDescendantIds(units, "root")).toEqual(["a", "b", "a1", "a2", "b1"]);
    expect(collectDescendantIds(units, "a")).toEqual(["a1", "a2"]);
    expect(collectDescendantIds(units, "b1")).toEqual([]);
  });
});

describe("updateOrgUnit: эцэг нэгж солих шалгалт", () => {
  it("өөрийгөө эцэг болгож болохгүй", () => {
    expect(checkParentSelf("a", "a")).toBe("Нэгж өөрийгөө эцэг нэгж болгож болохгүй.");
    expect(checkParentSelf("a", "root")).toBeNull();
    expect(checkParentSelf("a", null)).toBeNull();
    expect(checkParentSelf("a", undefined)).toBeNull();
  });
  it("удам нэгжийг эцэг болгож болохгүй (цикл)", () => {
    expect(checkParentCycle("a", "a1", units)).toBe("Удам нэгжийг эцэг нэгж болгож болохгүй.");
    expect(checkParentCycle("root", "b1", units)).toBe("Удам нэгжийг эцэг нэгж болгож болохгүй.");
  });
  it("хөрш/эцэг/тусгай салаа руу зөөх зөвшөөрнө", () => {
    expect(checkParentCycle("a1", "b", units)).toBeNull();
    expect(checkParentCycle("a", "root", units)).toBeNull();
    expect(checkParentCycle("a2", "a1", units)).toBeNull();
  });
  knownBug("ORG-003", "Q-19: өөр байгууллагын (өөрийн org-ийн жагсаалтад байхгүй) нэгжийг эцэг болгохыг татгалзана", () => {
    expect(checkParentCycle("a", "other-org-unit", units)).not.toBeNull();
  });
});
