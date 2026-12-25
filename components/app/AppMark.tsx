import { appOf, type AppId } from "@/lib/handles";

export const AppMark = ({ app, size = 28, className = "" }: { app: AppId; size?: number; className?: string }) => (
  <img src={`/apps/${app}.svg`} alt={appOf(app)!.label} width={size} height={size} className={className} draggable={false} />
);
