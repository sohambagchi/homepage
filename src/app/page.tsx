import { connection } from "next/server";

import DashboardShell from "@/components/dashboard-shell";
import { getDashboardData } from "@/lib/dashboard";

function parseArtworkSelectionIndex(value: string | string[] | undefined) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  if (!rawValue) {
    return 0;
  }

  const parsedValue = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : 0;
}

function parseForceRefresh(value: string | string[] | undefined) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  return rawValue === "1";
}

export default async function Home(props: PageProps<"/">) {
  await connection();
  const searchParams = await props.searchParams;
  const data = await getDashboardData({
    artworkSelectionIndex: parseArtworkSelectionIndex(searchParams.art),
    forceFresh: parseForceRefresh(searchParams.refresh),
  });

  return <DashboardShell data={data} />;
}
