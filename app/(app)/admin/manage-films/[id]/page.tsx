import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getBarcodeCatalogEntry } from "@/actions/admin-barcodes";
import { getEdities, getMediaTypes } from "@/actions/media-types";
import { AdminBarcodeEditClient } from "@/components/admin/admin-barcode-edit-client";
import { catalogListHref, parseCatalogQuery } from "@/lib/admin/barcode-catalog";
import { getDictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";

export const dynamic = "force-dynamic";

export default async function AdminBarcodeEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; type?: string; editie?: string; kind?: string; page?: string }>;
}) {
  const [{ id }, sp, locale] = await Promise.all([params, searchParams, getLocale()]);
  const dict = getDictionary(locale);
  const query = parseCatalogQuery(sp);
  const [entry, mediaTypes, edities] = await Promise.all([
    getBarcodeCatalogEntry(id),
    getMediaTypes().catch(() => [] as string[]),
    getEdities().catch(() => [] as string[]),
  ]);
  if (!entry) notFound();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={catalogListHref(query)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {dict.admin_manage_films_back}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight">{dict.admin_manage_films_title}</h1>
        <p className="text-sm text-muted-foreground">{dict.admin_manage_films_edit_description}</p>
      </div>
      <AdminBarcodeEditClient key={entry.id} row={entry} mediaTypes={mediaTypes} edities={edities} backHref={catalogListHref(query)} />
    </div>
  );
}
