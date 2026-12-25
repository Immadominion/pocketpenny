/** Reads what was posted, and stops as soon as it is too long, whatever the sender said about its size. */
export async function smallBytes(req: Request, most: number): Promise<Buffer | null> {
  if (Number(req.headers.get("content-length") ?? 0) > most) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let next = await reader?.read(); next && !next.done; next = await reader!.read()) {
    size += next.value.length;
    if (size > most) { await reader!.cancel(); return null; }
    parts.push(next.value);
  }
  return Buffer.concat(parts);
}
export const smallBody = async (req: Request, most: number) => (await smallBytes(req, most))?.toString("utf8") ?? null;
