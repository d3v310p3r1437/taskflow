import { SettingsNav } from "./_components/SettingsNav";

/** PC-05: shared settings frame — sub-menu (left on desktop, scrollable row on mobile) + page. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside className="lg:sticky lg:top-4 lg:w-56 lg:shrink-0 empty:hidden">
        <SettingsNav />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
