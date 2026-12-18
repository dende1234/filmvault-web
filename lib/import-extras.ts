/** Extra collector fields copied onto the member's own collection_items row
 * after an import. Only these columns — never the shared barcodes catalogue,
 * and never a generated column such as media_kind. Empty cells are omitted
 * so a second import doesn't wipe notes the member already typed. */

const CONDITIONS = new Set(["Nieuw", "Gebruikt", "Beschadigd"]);

export function collectionItemExtras(input: {
  note?: string | null;
  loanedTo?: string | null;
  condition?: string | null;
  watched?: boolean;
  watchedExplicit?: boolean;
}): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  const note = input.note?.trim().slice(0, 2000);
  if (note) out.personal_note = note;
  const loaned = input.loanedTo?.trim().slice(0, 120);
  if (loaned) out.loaned_to = loaned;
  if (input.condition && CONDITIONS.has(input.condition)) out.condition = input.condition;
  if (input.watchedExplicit) out.watched = input.watched === true;
  return out;
}
