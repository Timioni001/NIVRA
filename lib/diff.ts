export interface DiffFile { path: string; added: number; removed: number; lines: { kind: "add" | "del" | "hunk" | "same"; text: string }[] }

/** Reads a unified diff. Lines outside any file, such as commit messages, are left out. */
export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let file: DiffFile | undefined;
  let inHunk = false;
  let from = "";
  const clean = (p: string) => p.replace(/\t.*$/, "").replace(/^[ab]\//, "");
  for (const line of text.split("\n")) {
    if (line.startsWith("diff ")) { file = undefined; inHunk = false; continue; }
    if (!inHunk && line.startsWith("--- ")) { from = clean(line.slice(4)); continue; }
    if (!inHunk && line.startsWith("+++ ")) {
      const to = clean(line.slice(4));
      files.push((file = { path: to === "/dev/null" ? from : to, added: 0, removed: 0, lines: [] }));
      continue;
    }
    if (line.startsWith("@@")) { inHunk = true; file?.lines.push({ kind: "hunk", text: line }); continue; }
    if (!file || !inHunk) continue;
    if (line.startsWith("+")) { file.added++; file.lines.push({ kind: "add", text: line.slice(1) }); }
    else if (line.startsWith("-")) { file.removed++; file.lines.push({ kind: "del", text: line.slice(1) }); }
    else if (line.startsWith(" ")) file.lines.push({ kind: "same", text: line.slice(1) });
    else if (!line.startsWith("\\")) inHunk = false;
  }
  return files;
}
