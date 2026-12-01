import { AutoBreadcrumbs } from "./AutoBreadcrumbs";
import { BreadcrumbTrail, type Breadcrumb } from "./BreadcrumbTrail";

export type { Breadcrumb };

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Explicit trail; when omitted the trail is derived from the URL (NV-05). */
  breadcrumbs?: Breadcrumb[];
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, breadcrumbs, actions }: PageHeaderProps) {
  return (
    <div className="mb-8 flex flex-col gap-1.5">
      {breadcrumbs && breadcrumbs.length > 0 ? <BreadcrumbTrail crumbs={breadcrumbs} /> : <AutoBreadcrumbs />}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">{actions}</div>
        )}
      </div>
    </div>
  );
}
