export function gradeColorClass(grade: string | null): string {
  switch (grade) {
    case "A": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300";
    case "B": return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300";
    case "C": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300";
    case "D": return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300";
    case "F": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300";
    default:  return "bg-muted text-muted-foreground";
  }
}
