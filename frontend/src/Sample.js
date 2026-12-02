// A built-in reading so testers can start straight away, even without the backend running.
const sections = [
  ['heading', 'Getting started with Listen Reader'],
  ['paragraph', 'This is a short sample reading. Press play and the app will read it aloud, one sentence at a time. The sentence being read is highlighted, so you can follow along or just listen.'],
  ['heading', 'Moving around'],
  ['paragraph', 'Tap any sentence to jump straight to it. Use the back button to hear the last fifteen seconds again. Open the sections menu to skip to a heading, for example the Methods section of a paper.'],
  ['heading', 'Making it comfortable'],
  ['paragraph', 'You can change the reading speed, the text size and the colour theme in the settings. Focus mode shows one sentence at a time, which can help when the page feels crowded. If you close the app, it remembers where you stopped and offers to continue from there.'],
  ['heading', 'Adding your own readings'],
  ['paragraph', 'Go back to the library and photograph a printed page, or upload a PDF from your course. Scanned pages take a few seconds each to process.'],
];

export function makeSampleDoc(id) {
  return {
    id,
    createdAt: Date.now(),
    title: 'Sample: Getting started',
    source: 'sample',
    pages: 1,
    blocks: sections.map(([type, text], i) => ({
      id: i,
      type,
      text,
      page: 1,
      sentences: type === 'heading' ? [text] : text.match(/[^.!?]+[.!?]+/g).map((s) => s.trim()),
    })),
  };
}