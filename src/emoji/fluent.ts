/**
 * Microsoft Fluent Emoji (3D) images, from LobeHub's npm package on the jsDelivr CDN.
 * Files are named by lowercase code points joined with "-", e.g. 1f604.webp, 00a9-fe0f.webp.
 */
const BASE = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/";

function codepoints(emoji: string): string[] {
  return [...emoji].map((ch) => ch.codePointAt(0)!.toString(16).padStart(4, "0"));
}

/** Candidate image URLs, most likely first (with and without the FE0F variation selector). */
export function fluentUrls(emoji: string): string[] {
  const cps = codepoints(emoji);
  const withoutFe0f = cps.filter((c) => c !== "fe0f");
  const withFe0f = withoutFe0f.length === 1 ? [...withoutFe0f, "fe0f"] : null;
  const names = [cps.join("-"), withoutFe0f.join("-"), withFe0f?.join("-")].filter(
    (n, i, all): n is string => !!n && all.indexOf(n) === i,
  );
  return names.map((n) => `${BASE}${n}.webp`);
}

/**
 * An <img> showing the Fluent version of an emoji. Tries each candidate URL and
 * falls back to the plain emoji text if none loads.
 */
export function fluentImg(emoji: string, className = "fluent-emoji"): HTMLElement {
  const urls = fluentUrls(emoji);
  const img = document.createElement("img");
  img.className = className;
  img.alt = emoji;
  img.draggable = false;
  let i = 0;
  img.src = urls[i];
  img.onerror = () => {
    i++;
    if (i < urls.length) img.src = urls[i];
    else img.replaceWith(document.createTextNode(emoji));
  };
  return img;
}
