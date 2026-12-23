import Image from "next/image";

export type ChatApp = "telegram" | "imessage";

const APP_NAMES: Record<ChatApp, string> = { telegram: "Telegram", imessage: "iMessage" };

/** A round photo with the mark of the chat app this person uses. */
export function Face({
  src,
  size,
  app,
  ring = "ring-white",
  priority = false,
}: {
  src: string;
  size: number;
  app?: ChatApp;
  /** ring colour that cuts the badge out of the photo, matched to the surface */
  ring?: string;
  priority?: boolean;
}) {
  const badge = Math.max(18, Math.round(size * 0.36));
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <Image
        src={src}
        alt=""
        width={size * 2}
        height={size * 2}
        priority={priority}
        className="h-full w-full rounded-full object-cover"
      />
      {app && (
        <Image
          src={`/chat/${app}.svg`}
          alt={APP_NAMES[app]}
          width={badge}
          height={badge}
          className={`absolute -bottom-0.5 -right-0.5 ring-2 ${ring} ${
            app === "telegram" ? "rounded-full" : "rounded-[28%]"
          }`}
        />
      )}
    </span>
  );
}
