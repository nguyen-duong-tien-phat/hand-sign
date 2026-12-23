import type { Metadata } from "next";
import Collector from "@/components/Collector";

export const metadata: Metadata = { title: "Hand Sign: ghi dữ liệu" };

export default function CollectPage() {
  return <Collector />;
}
