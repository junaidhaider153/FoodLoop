import { renderOgCard } from "@/lib/og-card";

export const alt =
  "FoodLoop — Don't bin it. Loop it. Concurrency-safe surplus food rescue for Punjab, Pakistan.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return renderOgCard();
}
