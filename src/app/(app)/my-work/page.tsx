import { getMyWork } from "@/server/actions/my-work";
import { guard } from "@/lib/rbac";
import { MyTasksList } from "./_components/MyTasksList";
import { MyPlanItemsList } from "./_components/MyPlanItemsList";
import { RecentNotifications } from "./_components/RecentNotifications";

export default async function MyWorkPage() {
  const data = await guard(getMyWork());

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Миний ажил</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Надад оногдсон даалгавар, зорилт болон уншаагүй мэдэгдлийн нэгдсэн харагдац
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left column: tasks + plan items */}
        <div className="space-y-6 lg:col-span-2">
          <MyTasksList tasks={data.tasks} />
          <MyPlanItemsList planItems={data.planItems} />
        </div>

        {/* Right column: notifications */}
        <div className="lg:col-span-1">
          <RecentNotifications notifications={data.unreadNotifications} />
        </div>
      </div>
    </div>
  );
}
