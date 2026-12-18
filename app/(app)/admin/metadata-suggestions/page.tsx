import { listMetadataSuggestions } from "@/actions/metadata-suggestions";
import { MetadataSuggestionsClient } from "@/components/admin/metadata-suggestions-client";
import { getDictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";

export const dynamic = "force-dynamic";

export default async function MetadataSuggestionsPage() {
  const [locale, items] = await Promise.all([getLocale(), listMetadataSuggestions()]);
  const dict = getDictionary(locale);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">{dict.admin_metadata_suggestions_title}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">{dict.admin_metadata_suggestions_intro}</p>
      </div>
      {items === null ? (
        <p className="text-sm text-muted-foreground">{dict.admin_metadata_suggestions_not_ready}</p>
      ) : (
        <MetadataSuggestionsClient items={items} />
      )}
    </div>
  );
}
