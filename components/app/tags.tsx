import type { Tag } from "@/lib/looks";

export const TAG_WORDS: Record<Tag, string> = { food: "Food", rent: "Rent", ride: "Rides", fun: "Fun", work: "Work", gift: "Gifts", bills: "Bills", other: "Other" };
export const Thing = ({ tag, size = 24, className = "" }: { tag: Tag; size?: number; className?: string }) => <img src={`/things/${tag}.webp`} alt="" width={size} height={size} className={className} />;
