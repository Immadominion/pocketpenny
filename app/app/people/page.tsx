import type { Metadata } from "next";
import People from "@/components/app/People";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: `People, ${SITE_NAME}` };
export default People;
