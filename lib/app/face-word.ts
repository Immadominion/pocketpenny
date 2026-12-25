/** What unlocking is called on the thing in front of them. */
export function faceWord() {
  if (typeof navigator === "undefined") return "Face ID";
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return "Face ID";
  if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? "Face ID" : "Touch ID";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "your fingerprint";
}
