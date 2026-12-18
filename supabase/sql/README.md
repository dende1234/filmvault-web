# SQL migrations (web)

New migrations written from the web repo. The main migration history lives in
the Android repo (`FilmVault/supabase/sql/`); copy these files there too so
both apps share one history.

Run them in the Supabase SQL editor, in this order (each file is safe to run
again):

1. `approve_pending.sql` — approve a submitted barcode/box in one transaction
2. `dashboard_stats.sql` — dashboard numbers computed in the database
3. `purchase_details.sql` — purchase price, date and shop per copy
4. `loan_reminders.sql` — reminder notification for loans older than 30 days (made when the dashboard opens)
5. `public_wishlist.sql` — share your wishlist via a link
6. `help_answers.sql` — Reel answers managed from /admin/feedback
7. `admin_log.sql` — log of admin actions
8. `admin_users.sql` — counts per member on /admin/users/<id>
9. `admin_quality.sql` — popular titles without a barcode on /admin/quality

Second round:

10. `app_errors.sql` — errors from production, shown on /admin/status
11. `rate_limits.sql` — per-member limits on heavy actions
12. `admin_move_barcode.sql` — move a barcode (and members' copies) to the right title
13. `auto_approve.sql` — auto-approve trusted contributors (after approve_pending.sql)
14. `moderation.sql` — recent posts/comments for admins, blocking members from posting
15. `email_digest.sql` — weekly e-mail summary (opt-in)
16. `push_subscriptions.sql` — push notifications per device
17. `trade_list.sql` — mark copies for sale or trade

Third round:

18. `indexes.sql` — indexes for the most used lookups (incl. title search)
19. `shelf_location.sql` — where a copy stands ("plek in de kast")
20. `smart_collections.sql` — saved filters that act as collections
21. `feature_flags.sql` — switch features on per group or percentage
22. `notification_prefs.sql` — push/e-mail choices per notification kind
23. `announcements.sql` — planned and targeted announcements
24. `rls_report.sql` — security check (RLS per table) on /admin/status
25. `protect_admin_flag.sql` — only admins can change `profiles.is_admin`

Collection onboarding and growth:

26. `owned_releases.sql` — save personal copies immediately, including without a barcode; queue catalogue review atomically
27. `collection_growth.sql` — separate collection activation and return metrics (run after growth_tracking.sql)
28. `wishlist_reservations.sql` — recipients can cross off shared wishlist gifts without an account; apply after `public_wishlist.sql`
29. `add_barcode_later.sql` — add a barcode later to a copy without one (review like a new barcode); apply after `owned_releases.sql`
30. `media_types_check.sql` — formats/editions are checked against media_types/edities instead of a fixed list (fixes error 23514 `collection_items_type_check` for admin-added types such as combos)
31. `series_seasons.sql` — series need their seasons (also in a box): box approval keeps them, admins can set them on a submission; also re-run `add_barcode_later.sql`
32. `barcode_release_meta.sql` — label, region, audio, subtitles and cut on `barcodes`, copied from an approval without blanking existing catalogue values; public read for `/uitgave` pages. Re-run after `auto_approve.sql` and `series_seasons.sql`
33. `barcode_metadata_suggestions.sql` — members suggest or correct those release fields from `/uitgave/[barcode]`; admins approve or reject on `/admin/metadata-suggestions`. Approval updates `barcodes` and never writes `media_kind`. Run after `barcode_release_meta.sql`.
34. `auto_create_profile.sql` — insert a `public.profiles` row when an `auth.users` row is created (`on conflict (id) do nothing`), and backfill accounts that never got one. A failure inside the trigger does not block sign-up. Run after `growth_tracking.sql` (newsletter columns) and `protect_admin_flag.sql`.


Apply `owned_releases.sql` and `collection_growth.sql` before deploying the collection onboarding changes.
Apply `wishlist_reservations.sql` before enabling recipient checkboxes on shared wishlists.
The app shows a not-ready message for new save paths until `owned_releases.sql` is applied.

The web app keeps working before a file has run; `/admin/status` shows which
ones are still missing.
