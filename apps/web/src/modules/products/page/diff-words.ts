/** Which words of two texts the other lacks, for showing two values of one field side by side. */

export interface Part {
  text: string;
  differs: boolean;
}

/** Beyond this many words each, a word-by-word comparison costs too much: all of it is marked. */
const MOST_WORDS = 1500;

/** Each word with the space after it, so that nothing of the text is lost. */
const words = (text: string): string[] => text.match(/\S+\s*|^\s+/g) ?? [];

/** For each word of `a` and of `b`, whether it is in the longest run of words both share. */
function shared(a: string[], b: string[]): [boolean[], boolean[]] {
  const inA = a.map(() => false);
  const inB = b.map(() => false);
  if (a.length > MOST_WORDS || b.length > MOST_WORDS) return [inA, inB];
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i]![j] = a[i]!.trim() === b[j]!.trim() ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i]!.trim() === b[j]!.trim()) {
      inA[i] = true;
      inB[j] = true;
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return [inA, inB];
}

/** Words next to each other that are alike in this become one part; the space after a difference is not marked. */
function parts(list: string[], common: boolean[]): Part[] {
  const runs: Part[] = [];
  list.forEach((word, at) => {
    const differs = !common[at];
    const last = runs.at(-1);
    if (last && last.differs === differs) last.text += word;
    else runs.push({ text: word, differs });
  });
  return runs.flatMap((run) => {
    const space = run.differs ? run.text.match(/\s+$/)?.[0] : undefined;
    return space ? [{ text: run.text.slice(0, -space.length), differs: true }, { text: space, differs: false }] : [run];
  });
}

export function diffWords(a: string, b: string): [Part[], Part[]] {
  const [first, second] = [words(a), words(b)];
  const [inFirst, inSecond] = shared(first, second);
  return [parts(first, inFirst), parts(second, inSecond)];
}
