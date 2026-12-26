// Builds art/gemini-prompts.md: one Google Gemini image prompt for every figure
// that has no public-domain picture, most connected first.
//   node art/prompts.js graph.json [earlier-graph.json]
// graph.json is what /api/graph returns. The optional second file only serves to
// mention the number a figure had in the first list.
// This is a tool for the site's owner. Nothing here is served or deployed.
import { readFileSync, writeFileSync } from 'node:fs';
import BRIEFS from './briefs.js';

const imageless = (path) => {
  const g = JSON.parse(readFileSync(path, 'utf8'));
  const ties = new Map(g.nodes.map((n) => [n.id, new Set()]));
  for (const e of g.edges) { ties.get(e.s)?.add(e.t); ties.get(e.t)?.add(e.s); }
  return g.nodes.filter((n) => !n.image)
    .sort((a, b) => ties.get(b.id).size - ties.get(a.id).size || a.title.localeCompare(b.title));
};
const nodes = imageless(process.argv[2]);
const earlier = new Map(process.argv[3] ? imageless(process.argv[3]).map((n, i) => [n.id, String(i + 1).padStart(3, '0')]) : []);

const missing = nodes.filter((n) => !BRIEFS[n.id]).map((n) => n.id);
if (missing.length) throw new Error(`no brief for: ${missing.join(', ')}`);
const spare = Object.keys(BRIEFS).filter((id) => !nodes.some((n) => n.id === id));
if (spare.length) console.warn(`has a picture now, brief unused: ${spare.join(', ')}`);

// One sentence of period detail, only where it applies: a wave needs no palace.
const WORLDS = {
  palace: 'The setting is Mycenaean Greece, around 1250 BC: painted plaster walls, wooden columns that taper downwards, fringed wool and flounced dresses, bronze and gold.',
  crete: 'The setting is Minoan Crete, around 1400 BC: red columns that taper downwards, bright frescoes, light-wells, patterned kilts and flounced skirts.',
  troy: 'The setting is Bronze Age Troy and the hills around it, around 1250 BC: sloping stone walls, mud-brick towers, horses, patterned Anatolian wool.',
  camp: 'The setting is a Bronze Age war, around 1250 BC: boar’s-tusk helmets, bronze plate, tall ox-hide shields, black wooden ships.',
  sanctuary: 'The setting is a small open-air Greek sanctuary of the Bronze Age: a stone altar, old trees, simple wool and linen.',
  island: 'The setting is a Greek island in the Bronze Age: bare rock, thyme and olive, low stone houses, plain wool and linen.',
  wild: 'The setting is wild Greek country in the Bronze Age, with nothing built in sight unless mentioned; clothes are plain wool, linen and hide.',
  thrace: 'The setting is the mountainous north in the Bronze Age: dark forest, felt and fur cloaks, bronze pins, wooden halls.',
  colchis: 'The setting is a Bronze Age palace on the far shore of the Black Sea: carved timber, copper, gold, heavy patterned cloth.',
  levant: 'The setting is the eastern Mediterranean in the Bronze Age: fringed and brightly dyed robes, cedar, mud brick and pale stone.',
  egypt: 'The setting is ancient Egypt: pleated white linen, broad beaded collar, reeds and palms.',
  italy: 'The setting is Italy before its cities: marsh, oak woods, thatched huts, plain wool.',
  sea: 'Apart from what is described above there is only sea, rock and weather, and clothing of plain, undyed cloth.',
  bare: 'There are no people, animals or buildings anywhere in the picture.',
  sky: 'Apart from what is described above there is only sky, light and air, and clothing of plain, undyed cloth.',
  room: 'The room is ancient, bare and simple: plaster, stone, wool and linen, nothing decorative.',
};
const FINISH = {
  portrait: 'It must look like a real photograph of a living being: natural skin with pores and flaws, real hair, woven cloth, fine film grain, and no glow or magic effects. Keep the face in the upper half and near the middle of the frame, so the picture still reads when it is cropped to a small circle.',
  group: 'It must look like a real photograph of living people: natural skin, real hair, woven cloth, fine film grain, each face different. Keep the faces close together in the upper half of the frame, so the picture still reads when it is cropped to a small circle.',
  creature: 'It must look like a real wildlife photograph: believable anatomy and weight, real hide and hair, fine film grain. Keep the head near the middle of the frame, so the picture still reads when it is cropped to a small circle.',
  scene: 'It must look like a real photograph: natural materials and light, believable scale, fine film grain, and no glow or magic effects. Keep the main subject near the middle of the frame, so the picture still reads when it is cropped to a small circle.',
};
const CLOSING = 'Fill the whole square with the picture itself, without lettering, borders or anything modern.';

const prompt = ([kind, world, who, moment, light, frame]) => [
  `Create a square (1:1) photorealistic photograph of ${who}.`,
  `${moment} ${light} ${frame}.`,
  `${WORLDS[world]} ${FINISH[kind]} ${CLOSING}`,
].join('\n\n');

let md = `# Gemini prompts for figures without a picture

${nodes.length} figures, most connected first. Generated by \`art/prompts.js\` from \`art/briefs.js\`; edit those rather than this file.

**How to use.** In Gemini, start a new chat for each figure, choose image creation and paste the prompt. If the result is close, ask for one change in the same chat ("older", "colder light", "less jewellery") instead of starting again. Save it under the file name given: names are the figures' own ids, so they stay right if this list changes.

**What is from Wikipedia and what is not.** The first sentence of each prompt says who the figure is according to their Wikipedia article (linked). The moment is built on their own story where the article tells one; for figures with little more than a family tree it is invented. Faces, ages, clothes, light and setting are always invented.

> These pictures would be AI-generated. The site says that nothing on it is, and it has no way to add them yet. Using them means labelling each one and changing that promise.
`;
for (const n of nodes) {
  const was = earlier.get(n.id);
  md += `\n## ${n.title}\n\nSave as \`${n.id}.png\` · [Wikipedia](${n.url})${was ? ` · was ${was} in the first list` : ''}\n\n\`\`\`text\n${prompt(BRIEFS[n.id])}\n\`\`\`\n`;
}
writeFileSync(new URL('./gemini-prompts.md', import.meta.url), md);
const words = nodes.map((n) => prompt(BRIEFS[n.id]).split(/\s+/).length).sort((a, b) => a - b);
console.log(`${nodes.length} prompts, ${words[0]}–${words.at(-1)} words`);
