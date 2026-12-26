import { ProgressClient } from "@/components/client-pages";
import { demoTrends } from "@/lib/demo-trends";

export const metadata = { title: "Progress" };

export default function Page() {
  return <ProgressClient example={demoTrends()} />;
}
