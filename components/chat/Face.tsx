import Image from "next/image";

export type ChatApp = "telegram" | "imessage";

const APP_NAMES: Record<ChatApp, string> = { telegram: "Telegram", imessage: "iMessage" };

const TINTS = [["#CFE4F3", "#1F4E6B"], ["#F3E6CC", "#6B4F1F"], ["#DCF1EA", "#0A7458"], ["#F6DCD8", "#7A332A"], ["#E3DDF3", "#46367A"]];
/** The same person is always the same colour. */
const tintOf = (name: string) => TINTS[[...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % TINTS.length];

/** A round photo with the mark of the chat app this person uses. Real people give us no photo, so they get their first letter. */
export function Face({
  src,
  name = "",
  size,
  app,
  ring = "ring-white",
  priority = false,
}: {
  src: string;
  /** only shown when there is no photo */
  name?: string;
  size: number;
  app?: ChatApp;
  /** ring colour that cuts the badge out of the photo, matched to the surface */
  ring?: string;
  priority?: boolean;
}) {
  const badge = Math.max(18, Math.round(size * 0.36));
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      {src ? (
        <Image src={src} alt="" width={size * 2} height={size * 2} priority={priority} className="h-full w-full rounded-full object-cover" />
      ) : (
        <span
          aria-hidden
          className="grid h-full w-full place-items-center rounded-full font-bold leading-none"
          style={{ background: tintOf(name)[0], color: tintOf(name)[1], fontSize: Math.round(size * 0.42) }}
        >
          {[...name][0]}
        </span>
      )}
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
