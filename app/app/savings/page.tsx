import type { Metadata } from "next";
import Savings from "@/components/app/SavingsPage";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: `Savings, ${SITE_NAME}` };
export default Savings;
