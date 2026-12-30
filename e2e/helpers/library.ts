import { readdirSync, readFileSync } from 'node:fs';

/** The built chunk that holds Mediabunny, for a route to meet. */
export function libraryChunk() {
  const chunks = 'out/_next/static/chunks';
  // The chunk is named by its content, so it is found by a message only the library has.
  const found = readdirSync(chunks).filter((file) =>
    readFileSync(`${chunks}/${file}`, 'utf8').includes('Output has been canceled'),
  );
  if (found.length !== 1) throw new Error(`Mediabunny is in ${found.length} chunks`);
  return `**/${found[0]}`;
}
