export const FLAVOURS = [
  { id: "chocolate", label: "Chocolate", colour: "#5B3226" },
  { id: "nutty", label: "Nutty", colour: "#B5804A" },
  { id: "caramel", label: "Caramel", colour: "#E0993A" },
  { id: "creamy", label: "Creamy", colour: "#F3E1BE" },
  { id: "berry", label: "Berry", colour: "#8E2A5B" },
  { id: "citrus", label: "Citrus", colour: "#F4C81E" },
  { id: "stone-fruit", label: "Stone fruit", colour: "#F08A4B" },
  { id: "floral", label: "Floral", colour: "#D9A0D6" },
  { id: "tea-like", label: "Tea-like", colour: "#8FA65A" },
  { id: "spicy", label: "Spicy", colour: "#B8432F" },
  { id: "earthy", label: "Earthy", colour: "#56603F" },
  { id: "smoky", label: "Smoky", colour: "#4A4A55" },
] as const;
export type FlavourId = (typeof FLAVOURS)[number]["id"];
export const FLAVOUR_BY_ID = Object.fromEntries(FLAVOURS.map((f) => [f.id, f])) as Record<
  FlavourId,
  (typeof FLAVOURS)[number]
>;
