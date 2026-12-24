const files = import.meta.glob("../assets/*.webp", { eager: true, query: "?inline", import: "default" }) as Record<string, string>;

export const img: Record<string, HTMLImageElement> = {};

export function loadAssets(): Promise<void> {
  return Promise.all(
    Object.entries(files).map(
      ([path, src]) =>
        new Promise<void>((resolve) => {
          const name = path.split("/").pop()!.replace(".webp", "");
          const im = new Image();
          im.onload = () => resolve();
          im.onerror = () => resolve();
          im.src = src;
          img[name] = im;
        }),
    ),
  ).then(() => undefined);
}
