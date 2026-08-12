import { sql } from "drizzle-orm";
import { orgUnits, positions, userOrgUnits, users } from "@/db/schema";

/**
 * Системийн канон ажилтан/хэрэглэгч эрэмбэ — НЭГ эх сурвалж.
 *
 * Дараалал:
 *   1) Нэгжийн order_index (NULLS LAST)
 *   2) Менежерийн албан тушаал дээд талд —
 *      user_org_units.is_manager = true ЭСВЭЛ positions.position_type = 'u' (Удирдах)
 *   3) Албан тушаалын sort_order (NULLS LAST)
 *   4) Овог, нэр
 *
 * Callers эдгээр SQL fragment-ууд ажиллахын тулд ижил schema table-уудаас
 * (orgUnits / positions / userOrgUnits / users) join хийсэн байх ёстой.
 * Нэмэлт tiebreaker (ж: employeeChildren.birthDate)-ыг ард нь spread-оор залгана:
 *   .orderBy(...orgPeopleOrderBy(), employeeChildren.birthDate)
 */
export function orgPeopleOrderBy() {
  return [
    sql`${orgUnits.orderIndex} NULLS LAST`,
    sql`CASE WHEN ${userOrgUnits.isManager} = true OR ${positions.positionType} = 'u' THEN 0 ELSE 1 END`,
    sql`${positions.sortOrder} NULLS LAST`,
    users.lastName,
    users.firstName,
  ];
}
