import SideBar from "@/app/components/SideBar";
import Header from "@/app/components/Header";

/**
 * Page chrome shared by the directory and list detail pages: the sidebar on
 * medium screens and up, and the header (title, breadcrumbs, sign in/out)
 * above the page content on every screen size.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full flex flex-col gap-5 md:grid md:grid-cols-4 lg:grid-cols-6">
      <div className="hidden md:block md:col-span-1">
        <SideBar />
      </div>
      <div className="h-full min-w-0 flex flex-col gap-5 md:col-span-3 lg:col-span-5">
        <Header />
        {children}
      </div>
    </div>
  );
}
