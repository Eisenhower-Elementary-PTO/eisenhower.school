-- 0052_store_images.sql — several pictures per store product.
--
-- [{id, url}], in display order; `id` is the STORE_MEDIA object key. For a
-- Printful product these are extras shown after Printful's own image_url; for an
-- on-hand product they are all of them, and image_url mirrors the first.
-- image_key (0051) is no longer read.
ALTER TABLE store_product ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]';

UPDATE store_product
   SET images_json = json_array(json_object('id', image_key, 'url', image_url))
 WHERE image_key IS NOT NULL AND image_url IS NOT NULL;
