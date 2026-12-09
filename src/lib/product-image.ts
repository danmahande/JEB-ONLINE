const LOCAL_PRODUCT_IMAGES: Record<string, string> = {
  "maize-flour-posho": "/products/maize-flour-posho.png",
  "long-grain-rice": "/products/long-grain-rice.png",
  "sugar-beans-rose-coco": "/products/sugar-beans-rose-coco.png",
  sorghum: "/products/sorghum.png",
  "wheat-flour": "/products/wheat-flour.png",
  "finger-millet": "/products/finger-millet.png",
  soybeans: "/products/soybeans.png",
  "portland-cement": "/products/portland-cement.png",
  "g30-iron-sheets": "/products/g30-iron-sheets.png",
  "common-nails": "/products/common-nails.png",
  "claw-hammer-16oz": "/products/claw-hammer-16oz.png",
  "heavy-duty-wheelbarrow": "/products/heavy-duty-wheelbarrow.png",
  "steel-padlock-50mm": "/products/steel-padlock-50mm.png",
  "round-mouth-shovel": "/products/round-mouth-shovel.png",
};

export function resolveProductImage(image: string | null | undefined, slug: string): string {
  const fallback = LOCAL_PRODUCT_IMAGES[slug] ?? "/products/placeholder.png";
  if (!image || image === "/products/placeholder.png") return fallback;
  if (image.startsWith("/products/") && LOCAL_PRODUCT_IMAGES[slug]) return fallback;
  return image;
}
