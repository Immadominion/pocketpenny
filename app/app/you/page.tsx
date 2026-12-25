import type { Metadata } from "next";
import You from "@/components/app/You";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: `You, ${SITE_NAME}` };
export default You;
