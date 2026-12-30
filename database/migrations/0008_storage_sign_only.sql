-- Tighten Storage access for databases that already applied 0007.
-- This changes bucket metadata and policies only; it does not remove objects.

update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
where id = 'product-images';

drop policy if exists "product-images: anyone reads" on storage.objects;
drop policy if exists "product-images: admins list" on storage.objects;
drop policy if exists "product-images: sign product photos only" on storage.objects;

create policy "product-images: sign product photos only"
  on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'products'
    and storage.allow_only_operation('storage.object.sign')
  );
