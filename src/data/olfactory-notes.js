const labels = ["Salida", "Corazón", "Fondo"];

export function parseNoteGroups(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const matches = [...input.matchAll(/(?:^|\s)(?:notas\s+de\s+)?(salida|coraz[oó]n|fondo)\s*:/giu)];
  const simplify = (label) => label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (matches.length !== labels.length || matches[0].index !== 0 ||
      !matches.every((match, index) => simplify(match[1]) === simplify(labels[index]))) return null;
  const sections = matches.map((match, index) => input.slice(match.index + match[0].length, matches[index + 1]?.index).trim().replace(/[;|]\s*$/, "").trim());
  return sections.every(Boolean) ? labels.map((label, index) => [label, sections[index]]) : null;
}


export function confirmedMistNoteGroups(value) {
  const groups = parseNoteGroups(value);
  if (!groups) return null;
  return groups.filter(([, notes]) => !/^(?:no (?:confirmad[oa]s?|desglosad[oa]s?))[. ]*$/iu.test(notes));
}
