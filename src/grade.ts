export const materials: Record<string, string> = {
  "16141146473641974519": "Premium Data Spike",
  "16140950653137167206": "Prototype Data Spike",
  "16141084828252024206": "Premium Virulent Extract",
  "16141079452576151848": "Premium Unknown Microorganism",
  "16141126953777521833": "Premium Duranium Plating",
  "16141018983986417781": "Premium Tempersteel",
  "16141157704941100396": "Premium Lustrous Artifact Fragment",
  "16140962041559341421": "Prototype Tempersteel",
  "16141090124346312698": "Prototype Lustrous Bondar Crystal",
  "16141151657337947421": "Premium Lustrous Bondar Crystal",
  "16141163341713552615": "Prototype Duranium Plating",
  "16140999342291072308": "Prototype Lustrous Artifact Fragment",
  "16140991038341227434": "Premium Hurrikaine Crystal",
  "16140910154897836424": "Prototype Virulent Extract",
  "16140941307139648413": "Premium Fibrolite",
  "16141073868196587060": "Premium Woven Syntex",
  "16140925226614356268": "Artifact Data Spike",
  "16141053670726765001": "Prototype Fibrolite",
  "16141093294836709681": "Prototype Hurrikaine Crystal",
  "16140938050794723414": "Prototype Unknown Microorganism",
  "16140986432133745316": "Prototype Woven Syntex",
  "16141130157858879317": "Artifact Tempersteel",
  "16141110283186706322": "Artifact Hurrikaine Crystal",
  "16141139112256296660": "Artifact Woven Syntex",
  "16141049267649332123": "Artifact Unknown Microorganism",
  "16140980764750577142": "Artifact Virulent Extract",
  "16141128376589610863": "Artifact Lustrous Bondar Crystal",
  "16141040522441446650": "Artifact Duranium Plating",
  "16141160027408947445": "Artifact Lustrous Artifact Fragment",
  "16140933565018797701": "Artifact Fibrolite",
  "16141032316481982816": "Premium Dallorian Scraps",
  "16140958372812294679": "Premium Intravenous Injector",
  "16141060197787849537": "Artifact Intravenous Injector",
  "16140930026408260876": "Prototype Intravenous Injector",
  "16141002950702334704": "Prototype Dallorian Scraps",
  "16140977889157079572": "Artifact Dallorian",
};
const types: Record<string, string> = {
  "Power Crystals": "Lustrous Bondar Crystal",
  "Artifact Fragments": "Lustrous Artifact Fragment",
  Gemstones: "Hurrikaine Crystal",
  "Scavenged Metals": "Duranium Plating",
  "Scavenged Compounds": "Tempersteel",
  "Biochemical Samples": "Unknown Microorganism",
  "Biochemical Compounds": "Virulent Extract",
  "Researched Compounds": "Dallorian",
  "Underworld Fabrics": "Woven Syntex",
  "Underworld Metals": "Fibrolite",
  "Sliced Tech Parts": "Data Spike",
  "Medical Equipment": "Intravenous Injector",
  "Medical Supplies": "Intravenous Injector",
};
export function gradeDrops(text: string, tier: number) {
  const kind = types[text.split("Grade 11 ")[1]?.trim()];
  // Speculative midpoint scenario, not measured drop rates.
  const amount = [
    [7, 2, 0.5],
    [8.5, 5, 1],
    [8, 11, 2],
    [8, 14, 3],
  ][tier - 2];
  if (!kind || !amount || !text.includes("Yield:")) return [];
  return Object.entries(materials)
    .filter(([, name]) => name.includes(kind))
    .map(([id, name]) => ({
      id,
      name,
      quantity:
        amount[
          ["Premium", "Prototype", "Artifact"].indexOf(name.split(" ")[0])
        ],
    }));
}
