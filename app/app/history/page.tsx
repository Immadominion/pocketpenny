import type { Metadata } from "next";
import History from "@/components/app/History";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: `Activity, ${SITE_NAME}` };
export default History;
