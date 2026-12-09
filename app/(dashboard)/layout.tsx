import { Shell } from "./shell";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return <Shell>{children}</Shell>;
}
