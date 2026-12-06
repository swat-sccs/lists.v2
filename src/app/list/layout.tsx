import AppShell from "@/app/components/AppShell";

export default function ListLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <AppShell>{children}</AppShell>;
}
