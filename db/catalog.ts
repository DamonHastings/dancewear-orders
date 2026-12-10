// The studio's dancewear catalog, transcribed from the paper order form.
// Prices are left at $0 for the studio to fill in; suppliers other than
// InkMonkey are set in admin.

export type SeedItem = {
  name: string;
  style_code?: string;
  supplier?: string;
  printed_name?: boolean;
  colors?: string[];
  youth: string[];
  adult: string[];
};

const TEE_YOUTH = ["XS", "S", "M", "L", "XL"];
const TEE_ADULT = ["XS", "S", "M", "L", "XL", "XXL"];

export const SUPPLIERS = [
  { name: "InkMonkey", submit_method: "email" as const, notes: "Custom printing: studio T-shirt and hoodies (pullover, thin and thick zip-up), with printed names." },
  { name: "Weissman", submit_method: "manual" as const, notes: null },
  { name: "Amazon", submit_method: "manual" as const, notes: null },
];

export const FORM_ITEMS: SeedItem[] = [
  { name: "Studio T-shirt", supplier: "InkMonkey", printed_name: true, youth: TEE_YOUTH, adult: TEE_ADULT },
  { name: "Pullover hoodie", supplier: "InkMonkey", printed_name: true, youth: TEE_YOUTH, adult: TEE_ADULT },
  { name: "Zip-up hoodie (thin)", supplier: "InkMonkey", printed_name: true, youth: TEE_YOUTH, adult: TEE_ADULT },
  { name: "Zip-up hoodie (thick)", supplier: "InkMonkey", printed_name: true, youth: TEE_YOUTH, adult: TEE_ADULT },
  { name: "Varsity jacket", youth: ["5/6", "7/8", "9/11", "12/13"], adult: ["S", "M", "L", "XL", "XXL"] },
  { name: "Warm-up jacket", youth: ["6", "8", "10", "12"], adult: ["S", "M", "L", "XL", "XXL"] },
  { name: "Baseball jersey", style_code: "AH9224", youth: ["SC", "IC", "MC", "LC", "XLC", "XXLC"], adult: ["SA", "MA", "LA", "XLA", "XXLA"] },
  {
    name: "Cropped acro top",
    style_code: "MT12825",
    colors: ["Black", "Pink", "Purple", "Navy", "Turquoise"],
    youth: ["SC", "IC", "MC", "LC", "XLC"],
    adult: ["XSA", "SA", "MA", "LA", "XLA"],
  },
  { name: "Bike shorts", style_code: "MT12504", youth: ["XSC", "SC", "IC", "MC", "LC", "XLC"], adult: ["XSA", "SA", "MA", "LA", "XLA", "XXLA"] },
  { name: "Flowy shorts", style_code: "17508", youth: ["SC", "IC", "MC", "LC", "XLC"], adult: ["XSA", "SA", "MA", "LA", "XLA"] },
  { name: "Leggings", style_code: "17105", youth: ["IC", "MC", "LC", "XLC"], adult: ["XSA", "SA", "MA", "LA", "XLA"] },
  { name: "Track pants", style_code: "18613", youth: ["IC", "MC", "LC"], adult: ["XSA", "SA", "MA", "LA", "XLA"] },
  { name: "Sweatpants (regular)", youth: ["SC", "MC", "LC", "XLC"], adult: ["XSA", "SA", "MA", "LA", "XLA", "XXLA"] },
  { name: "Sweatpants (wide-leg)", youth: ["SC", "MC", "LC", "XLC"], adult: ["XSA", "SA", "MA", "LA", "XLA", "XXLA"] },
  { name: "Pajama pants", youth: [], adult: ["XSA", "SA", "MA", "LA", "XLA", "XXLA", "XXXLA"] },
];
