# Storage security

Product photos remain in the private `product-images` bucket. Visitors can ask
Supabase Storage to create a short-lived signed URL for a known object under
`products/`; the catalogue uses `createSignedUrl()` for this. The policy does
not grant bucket listing, nor direct downloads through ordinary authenticated
Storage requests. A signed URL is the intended way to retrieve an image.

Only authenticated admins can insert, update, or delete objects in this bucket.
Uploads are limited to 5 MB and JPEG, PNG, WebP, or AVIF. The admin uploader
stores random UUID filenames under `products/`.

## Manual Supabase integration checklist

Run these checks against the actual Supabase project after applying
`0008_storage_sign_only.sql`. The local SQL suite does not emulate signed
Storage HTTP requests.

1. As an anonymous visitor, call `createSignedUrl()` for a known
   `products/<uuid>.<ext>` image path; confirm it returns a signed URL.
2. Fetch that signed URL and confirm the image is returned.
3. As anonymous, attempt to list `product-images`; confirm Storage denies it.
4. As an authenticated customer, attempt to list the bucket; confirm Storage
   denies it.
5. As anonymous, request the object through the ordinary authenticated object
   download endpoint without a signed token; confirm it is denied.
6. As anonymous, attempt to upload an object; confirm it is denied.
7. As an authenticated customer, attempt to upload under `products/`; confirm
   it is denied.
8. As an authenticated admin, upload a new allowed image under
   `products/<random-uuid>.<ext>`; confirm it succeeds.
9. As an admin, update and delete product-image objects; confirm only the
   operations permitted by the existing admin policies succeed.
10. As anonymous, try to sign an object outside `products/`; confirm Storage
    denies it.

Do not treat these manual checks as passed until they have been run against the
project. The migration does not delete buckets or stored objects.
