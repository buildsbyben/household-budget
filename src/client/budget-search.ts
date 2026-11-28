export function matchesBudgetSearch(line: { name: string; group: string; section: string }, query: string) {
  const text = `${line.name} ${line.group} ${line.section}`.normalize('NFKC').toLocaleLowerCase();
  return query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/u).every(word => text.includes(word));
}
