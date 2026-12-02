export function smallPhotoUrl(url: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}size=sm`;
}
